/**
 * Starts a task again after its run was cut off by an account's usage limit.
 *
 * Paperclip leaves such a task on "blocked" until somebody presses Retry. This asks Paperclip to continue the task.
 * The router then picks an account with room (for a task that already ran, this needs the host patch in host-patch/),
 * or, when every account is full, the task waits for the earliest reset.
 */

/** Paperclip keeps a usage reading for 60 seconds. Sooner, the full account can still look free. */
export const RESTART_DELAY_MS = 75_000;
/** Restarts of one task within the window. After that it stays blocked for a person. */
export const MAX_RESTARTS = 4;
export const RESTART_WINDOW_MS = 60 * 60_000;

const LIMIT_CODES = new Set(["native_provider_usage_limit", "provider_quota"]);
const LIMIT_TEXT = /usageLimitExceeded|usage limit|out of credits|hit your (?:\S+ )?limit|quota exceeded|exceeded your .*quota/i;

/** An account without a usage reading counts as full for this long after a limit, when the message names no reset. */
export const DEFAULT_FULL_MS = 30 * 60_000;
const MAX_FULL_MS = 8 * 24 * 60 * 60_000;

const accountKey = (member) => `${member.binding?.connectionId}:${member.binding?.grantId}`;

/** The reset a limit message names ("resets 3pm (UTC)", "resets at 2026-12-27T10:03:28Z"), in ms, or undefined. */
export function namedReset(text, now) {
  const iso = /reset\w*\D{0,12}(\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d))/i.exec(text ?? "");
  let time = iso ? Date.parse(iso[1]) : NaN;
  const clock = iso ? null : /resets (?:at )?(\d{1,2})(?::(\d\d))?\s*(am|pm) \(UTC\)/i.exec(text ?? "");
  if (clock) {
    const day = new Date(now);
    const hour = (Number(clock[1]) % 12) + (clock[3].toLowerCase() === "pm" ? 12 : 0);
    time = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour, Number(clock[2] ?? 0));
    if (time <= now) time += 24 * 60 * 60_000;
  }
  return time > now && time - now <= MAX_FULL_MS ? time : undefined;
}

/** Remembers which account each task runs on, and which accounts stopped at their limit. Kept in memory only. */
export function createAccountMemory({ now = Date.now } = {}) {
  const chosen = new Map();
  const full = new Map();
  const taskId = (agentId, taskKey) => `${agentId}:${taskKey}`;
  return {
    selected(request, result) {
      if (result.kind !== "selected") return;
      const member = request.candidates.find((candidate) => candidate.member.id === result.memberId)?.member;
      if (!member) return;
      if (chosen.size > 5000) chosen.clear();
      chosen.set(taskId(request.agentId, request.taskKey), accountKey(member));
    },
    limitReached(agentId, taskKey, message) {
      const account = chosen.get(taskId(agentId, taskKey));
      if (account) full.set(account, namedReset(message, now()) ?? now() + DEFAULT_FULL_MS);
    },
    fullUntil: (member) => full.get(accountKey(member)),
  };
}

/** @param {{ errorCode?: string | null, error?: string | null }} run */
export function isUsageLimitFailure(run) {
  return LIMIT_CODES.has(run.errorCode ?? "") || LIMIT_TEXT.test(run.error ?? "");
}

/**
 * @param {import("@paperclipai/plugin-sdk").PluginContext} ctx
 * @param {{ delayMs?: number, now?: () => number, memory?: ReturnType<typeof createAccountMemory> }} [options]
 */
export function createLimitRestart(ctx, { delayMs = RESTART_DELAY_MS, now = Date.now, memory } = {}) {
  /** Restart times per task. A server restart clears them, which only allows a few more tries. */
  const restarts = new Map();

  return async function onRunFailed(event) {
    const run = event.payload ?? {};
    const { companyId } = event;
    if (!run.issueId || !run.runId || !isUsageLimitFailure(run)) return "ignored";
    memory?.limitReached(run.agentId, run.issueId, run.error);

    const agent = await ctx.agents.get(run.agentId, companyId);
    if (agent?.runtimeConfig?.aiConnection?.mode !== "router") return "no_pool";

    const recent = (restarts.get(run.issueId) ?? []).filter((time) => now() - time < RESTART_WINDOW_MS);
    if (recent.length >= MAX_RESTARTS) {
      ctx.logger.warn("Usage limit: task left blocked after repeated restarts", { issueId: run.issueId });
      return "too_many";
    }
    restarts.set(run.issueId, [...recent, now()]);

    await new Promise((resolve) => setTimeout(resolve, delayMs));

    const issue = await ctx.issues.get(run.issueId, companyId);
    if (!issue || issue.assigneeAgentId !== run.agentId || ["backlog", "done", "cancelled"].includes(issue.status)) return "task_changed";
    const result = await ctx.issues.requestWakeup(run.issueId, companyId, {
      reason: "account_usage_limit",
      contextSource: "account-router.usage-limit",
      idempotencyKey: `account-router:usage-limit:${run.runId}`,
    });
    ctx.logger.info("Usage limit: asked Paperclip to continue the task", { issueId: run.issueId, failedRunId: run.runId, ...result });
    return "requested";
  };
}
