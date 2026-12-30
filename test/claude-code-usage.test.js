import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { claudeCodeUsage, parseClaudeCodeUsage } from "../host-patch/claude-code-usage.js";
import { routeAccount } from "../router.js";

const report = (five, seven, status = "allowed") => JSON.stringify({ type: "rate_limit_event", rate_limit_info: { status, unifiedWindows: {
  five_hour: { utilization: five, resetsAt: 1798674600, status }, seven_day: { utilization: seven, resetsAt: 1798711200, status: "allowed_warning" } } } });

async function program(body) {
  const file = path.join(await mkdtemp(path.join(os.tmpdir(), "fake-claude-")), "claude");
  await writeFile(file, `#!/bin/sh\n${body}\n`);
  await chmod(file, 0o755);
  return file;
}

test("both limits are read from Claude Code's report", () => {
  const limits = parseClaudeCodeUsage(`{"type":"system"}\n${report(0.01, 0.84)}\n{"type":"result"}\n`);
  assert.deepEqual(limits.map((l) => [l.id, l.usedPercent, l.resetsAt, l.limitReached]), [
    ["five_hour", 1, "2026-12-30T23:50:00.000Z", false], ["seven_day", 84, "2026-12-31T10:00:00.000Z", false]]);
});

test("a refused window counts as full, and half a report counts as none", () => {
  assert.equal(parseClaudeCodeUsage(report(1, 0.5, "rejected"))[0].limitReached, true);
  assert.equal(parseClaudeCodeUsage(JSON.stringify({ type: "rate_limit_event", rate_limit_info: { unifiedWindows: { five_hour: { utilization: 0.1 } } } })), null);
  assert.equal(parseClaudeCodeUsage("no report\n{\"rate_limit_event\" cut"), null);
});

test("one question for many callers, kept for 5 minutes; the token travels only in the environment", async () => {
  const log = path.join(await mkdtemp(path.join(os.tmpdir(), "fake-log-")), "log");
  const binary = await program(`echo "$CLAUDE_CODE_OAUTH_TOKEN|$SECRET_OF_THE_SERVER|$*" >> ${log}\ncat <<'X'\n${report(0.2, 0.3)}\nX`);
  process.env.SECRET_OF_THE_SERVER = "leak";
  let time = 0;
  const ask = () => claudeCodeUsage("token-a", { binary, now: () => time });
  const [first, second] = await Promise.all([ask(), ask()]);
  assert.equal(first[1].usedPercent, 30);
  assert.equal(second, first);
  time = 4 * 60_000; await ask();
  assert.equal((await readFile(log, "utf8")).trim().split("\n").length, 1);
  time = 6 * 60_000; await ask();
  const lines = (await readFile(log, "utf8")).trim().split("\n");
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith("token-a||"));
  assert.ok(!lines[0].split("|")[2].includes("token-a"));
});

test("no report or no program gives null", async () => {
  assert.equal(await claudeCodeUsage("token-b", { binary: await program("exit 1") }), null);
  assert.equal(await claudeCodeUsage("token-c", { binary: "/nowhere/claude" }), null);
});

test("the router skips an account at the threshold and one that could not be read", () => {
  const member = { id: "claude", binding: { mode: "shared", grantId: "g", connectionId: "c", provider: "anthropic" } };
  const route = (limits) => routeAccount({ now: "2026-12-30T20:00:00.000Z", pool: { mode: "usage_aware", thresholdPercent: 90, members: [member] },
    memberOrder: ["claude"], lastMemberId: null, candidates: [{ member, usage: { status: "ok", limits: limits.map((l) => ({ scope: null, ...l })) } }] }).kind;
  assert.equal(route(parseClaudeCodeUsage(report(0.1, 0.89))), "selected");
  assert.equal(route(parseClaudeCodeUsage(report(0.1, 0.9))), "exhausted");
  assert.equal(route(parseClaudeCodeUsage(report(0.91, 0.1))), "exhausted");
  assert.equal(route([{ usedPercent: null, limitReached: null, allowed: false, resetsAt: "2026-12-30T20:05:00.000Z" }]), "exhausted");
});
