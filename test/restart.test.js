import assert from "node:assert/strict";
import { test } from "node:test";
import { createAccountMemory, createLimitRestart, DEFAULT_FULL_MS, isUsageLimitFailure, MAX_RESTARTS, namedReset } from "../restart.js";
import { routeAccount } from "../router.js";

const LIMIT = "The Codex turn failed (usageLimitExceeded). Inspect the run events for the last recorded step.";

function setup({ issue = { status: "blocked", assigneeAgentId: "a1" }, mode = "router" } = {}) {
  const woken = [];
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    agents: { get: async () => ({ id: "a1", runtimeConfig: { aiConnection: { mode } } }) },
    issues: {
      get: async () => issue,
      requestWakeup: async (id, companyId, options) => { woken.push({ id, companyId, ...options }); return { queued: true, runId: null }; },
    },
  };
  return { woken, run: createLimitRestart(ctx, { delayMs: 0 }) };
}
const failed = (payload = {}) => ({ companyId: "c1", payload: { runId: "r1", agentId: "a1", issueId: "i1", errorCode: "adapter_failed", error: LIMIT, ...payload } });

test("recognises usage limits only", () => {
  assert.ok(isUsageLimitFailure({ error: LIMIT }));
  assert.ok(isUsageLimitFailure({ error: "Your workspace is out of credits." }));
  assert.ok(isUsageLimitFailure({ error: "You've hit your weekly limit · resets Dec 4, 6am (UTC)" }));
  assert.ok(isUsageLimitFailure({ errorCode: "native_provider_usage_limit" }));
  assert.ok(!isUsageLimitFailure({ errorCode: "adapter_failed", error: "The Codex turn failed (badRequest)." }));
  assert.ok(!isUsageLimitFailure({}));
});

test("continues a task that a limit cut off, once per failed run", async () => {
  const { woken, run } = setup();
  assert.equal(await run(failed()), "requested");
  assert.deepEqual(woken.map((w) => [w.id, w.companyId, w.idempotencyKey]), [["i1", "c1", "account-router:usage-limit:r1"]]);
});

test("leaves other failures, agents without a pool, and tasks that moved on", async () => {
  for (const [options, payload] of [
    [{}, { error: "The Codex turn failed (badRequest)." }],
    [{}, { issueId: null }],
    [{ mode: "explicit" }, {}],
    [{ issue: { status: "done", assigneeAgentId: "a1" } }, {}],
    [{ issue: { status: "blocked", assigneeAgentId: "a2" } }, {}],
    [{ issue: null }, {}],
  ]) {
    const { woken, run } = setup(options);
    await run(failed(payload));
    assert.equal(woken.length, 0);
  }
});

test("stops after repeated limits on one task", async () => {
  const { woken, run } = setup();
  for (let i = 0; i < MAX_RESTARTS; i++) assert.equal(await run(failed({ runId: `r${i}` })), "requested");
  assert.equal(await run(failed({ runId: "last" })), "too_many");
  assert.equal(await run(failed({ runId: "x", issueId: "i2" })), "requested");
  assert.equal(woken.length, MAX_RESTARTS + 1);
});

test("reads the reset a message names", () => {
  const now = Date.parse("2026-12-27T06:00:00Z");
  assert.equal(namedReset("You've hit your limit · resets 3pm (UTC)", now), Date.parse("2026-12-27T15:00:00Z"));
  assert.equal(namedReset("You've hit your limit · resets 5:30am (UTC)", now), Date.parse("2026-12-28T05:30:00Z"));
  assert.equal(namedReset("limit resets at 2026-12-27T10:03:28Z", now), Date.parse("2026-12-27T10:03:28Z"));
  assert.equal(namedReset("Your workspace is out of credits.", now), undefined);
  assert.equal(namedReset("resets at 2027-06-01T00:00:00Z", now), undefined);
});

test("an account without a usage reading is skipped after a limit, until its reset", () => {
  let time = Date.parse("2026-12-27T06:00:00Z");
  const memory = createAccountMemory({ now: () => time });
  const member = (id) => ({ id, binding: { connectionId: `c-${id}`, grantId: `g-${id}` } });
  const route = (usage, extra = {}) => {
    const request = {
      pool: { mode: "usage_aware", thresholdPercent: 100 }, memberOrder: ["claude", "other"], agentId: "a1", taskKey: "i1", lastMemberId: null,
      candidates: [{ member: member("claude"), usage }, { member: member("other") }], now: new Date(time).toISOString(), ...extra,
    };
    const result = routeAccount(request, memory.fullUntil);
    memory.selected(request, result);
    return result;
  };
  assert.equal(route().memberId, "claude");
  memory.limitReached("a1", "i1", LIMIT);
  assert.equal(route().memberId, "other");
  assert.equal(route({ status: "ok", limits: [] }).memberId, "claude", "a reading decides over the memory");
  const pinned = route(undefined, { pinnedMemberId: "claude" });
  assert.deepEqual([pinned.kind, pinned.retryAt], ["exhausted", new Date(time + DEFAULT_FULL_MS).toISOString()]);
  time += DEFAULT_FULL_MS + 1;
  assert.equal(route().memberId, "claude");
});
