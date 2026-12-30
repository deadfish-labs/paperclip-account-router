import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
// A Claude setup token may run Claude Code but not read the usage page (403). Claude Code itself reports how full the
// 5-hour and weekly limits are with every answer. So this asks the unmodified Claude Code program for a one-word
// answer and reads its report. It costs a few thousand mostly cached tokens; a reading is kept for 5 minutes.
const FRESH_MS = 5 * 60_000;
const TIMEOUT_MS = 12_000; // the router waits 15 seconds for all accounts
const WINDOWS = {
    five_hour: { label: "5 hour limit", windowDurationSeconds: 18000 },
    seven_day: { label: "Weekly limit", windowDurationSeconds: 604800 },
};
const readings = new Map();
const pending = new Map();
function claudeBinary() {
    return createRequire(import.meta.url).resolve(`@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/claude`);
}
export function parseClaudeCodeUsage(output) {
    let windows = null;
    for (const line of output.split("\n")) {
        if (!line.includes('"rate_limit_event"'))
            continue;
        try {
            const event = JSON.parse(line);
            if (event.type === "rate_limit_event" && event.rate_limit_info?.unifiedWindows)
                windows = event.rate_limit_info.unifiedWindows;
        }
        catch { /* a cut line */ }
    }
    const found = [];
    for (const [id, about] of Object.entries(WINDOWS)) {
        const window = windows?.[id];
        if (typeof window?.utilization !== "number" || !Number.isFinite(window.utilization) || window.utilization < 0)
            continue;
        found.push({ id, ...about, usedPercent: Math.round(window.utilization * 1000) / 10, unit: "percent",
            resetsAt: typeof window.resetsAt === "number" ? new Date(window.resetsAt * 1000).toISOString() : null,
            limitReached: window.status === "rejected" || window.utilization >= 1 });
    }
    // Half a report is no report: the missing limit could be the full one.
    return found.length === Object.keys(WINDOWS).length ? found : null;
}
async function ask(token, binary) {
    const home = await mkdtemp(path.join(os.tmpdir(), "claude-usage-"));
    try {
        return await new Promise((resolve) => {
            const child = spawn(binary, ["-p", "Say ok.", "--model", "haiku", "--output-format", "stream-json", "--verbose", "--max-turns", "1",
                "--system-prompt", "Answer with one word.", "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence"], {
                cwd: home, stdio: ["ignore", "pipe", "ignore"], timeout: TIMEOUT_MS, killSignal: "SIGKILL",
                // Only what it needs: the server's own environment holds keys.
                env: { PATH: process.env.PATH, HOME: home, CLAUDE_CONFIG_DIR: home, CLAUDE_CODE_OAUTH_TOKEN: token },
            });
            let output = "";
            child.stdout.setEncoding("utf8");
            child.stdout.on("data", (chunk) => { if (output.length < 1_000_000)
                output += chunk; });
            child.on("error", () => resolve(null));
            child.on("close", () => resolve(parseClaudeCodeUsage(output)));
        });
    }
    finally {
        await rm(home, { recursive: true, force: true }).catch(() => undefined);
    }
}
/** The limits of a Claude account, or null when Claude Code gave no report and the last one is no longer valid. */
export async function claudeCodeUsage(token, { binary, now = Date.now } = {}) {
    const key = createHash("sha256").update(token).digest("hex");
    const last = readings.get(key);
    if (last && now() - last.at < FRESH_MS)
        return last.limits;
    if (!pending.has(key)) {
        pending.set(key, ask(token, binary ?? claudeBinary()).catch(() => null).then((limits) => {
            if (limits)
                readings.set(key, { at: now(), limits });
            return limits;
        }).finally(() => pending.delete(key)));
    }
    return pending.get(key);
}
