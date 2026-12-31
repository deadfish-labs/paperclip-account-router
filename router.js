/**
 * Picks the next account in a Account Pool.
 *
 * Before calling the router, Paperclip drops pool members that cannot run on
 * the task's agent (wrong harness, model or provider), so every candidate here
 * is usable. The router therefore works with any provider Paperclip allows in a
 * pool: OpenAI (Codex), Anthropic (Claude), xAI (Grok) and OpenRouter
 * (OpenCode), with a subscription or an API key.
 *
 * - round_robin: rotate through the pool order, starting after the last pick.
 * - usage_aware: always the first account in pool order that has room. An account
 *   whose reported usage is at or above the pool threshold, or that the provider
 *   reports as out of quota, is skipped, and is used again after its reset.
 *   Accounts with no usage data are treated as available.
 *   With `firstAccount: "least-used"` the accounts are tried from the least used one up,
 *   in place of pool order (see leastUsedFirst).
 *
 * In both modes, an account that just failed with a usage limit is skipped until its reset (see restart.js), unless
 * Paperclip has a usage reading for it: the reading then decides. Claude accounts connected with a setup token have none.
 *
 * @param {import("@paperclipai/plugin-sdk").AiConnectionRouterRequest} request
 * @param {(member: { binding: object }) => number | undefined} [fullUntil] Learned reset time of an account, in ms.
 * @param {{ firstAccount?: "pool-order" | "least-used" | "take-turns" }} [options] The plugin's settings (see routingOptions).
 * @returns {import("@paperclipai/plugin-sdk").AiConnectionRouterResult}
 */
export function routeAccount(request, fullUntil = () => undefined, options = {}) {
  const { pool, memberOrder, lastMemberId, pinnedMemberId } = request;
  const candidates = new Map(request.candidates.map((candidate) => [candidate.member.id, candidate]));
  const turns = pool.mode !== "usage_aware" || options.firstAccount === TAKE_TURNS;
  const nextIndex = turns ? memberOrder.indexOf(lastMemberId) + 1 : 0;
  const poolOrder = [...memberOrder.slice(nextIndex), ...memberOrder.slice(0, nextIndex)];
  const orderedIds = pinnedMemberId
    ? [pinnedMemberId]
    : pool.mode === "usage_aware" && options.firstAccount === LEAST_USED ? leastUsedFirst(poolOrder, candidates) : poolOrder;
  const skipped = {};
  const retryTimes = [];
  const parsedNow = Date.parse(request.now);
  const now = Number.isFinite(parsedNow) ? parsedNow : Date.now();

  for (const id of orderedIds) {
    const candidate = candidates.get(id);
    if (!candidate) continue;

    const limits = pool.mode === "usage_aware" && candidate.usage?.status === "ok" && Array.isArray(candidate.usage.limits)
      ? candidate.usage.limits.filter((limit) => limit.scope === null)
      : [];
    const fullLimits = limits.filter((limit) => limit.limitReached === true ||
      (typeof limit.usedPercent === "number" && limit.usedPercent >= pool.thresholdPercent));
    // OpenAI reports `allowed: false` for the whole account, so it appears on every window, also on one with room.
    // It blocks the account, but only the full windows say when the account is usable again.
    const blockingLimits = fullLimits.length ? fullLimits : limits.filter((limit) => limit.allowed === false);

    if (!blockingLimits.length) {
      const until = pool.mode === "usage_aware" && candidate.usage?.status === "ok" ? undefined : fullUntil(candidate.member);
      if (!(until > now)) return { kind: "selected", memberId: id, skipped };
      skipped[id] = "A run on this account just stopped at its usage limit.";
      retryTimes.push(until);
      continue;
    }

    skipped[id] = "Account usage reached the pool threshold or the provider limit.";
    const resets = blockingLimits.map((limit) => Date.parse(limit.resetsAt ?? ""));
    // The account is usable again only once every blocking limit has reset, so use the latest reset.
    // If any reset time is missing, invalid or already past, retry in a minute instead.
    retryTimes.push(resets.every((reset) => Number.isFinite(reset) && reset > now) ? Math.max(...resets) : now + 60_000);
  }

  return retryTimes.length
    ? { kind: "exhausted", retryAt: new Date(Math.min(...retryTimes)).toISOString(), skipped }
    : { kind: "unavailable", skipped };
}

export const POOL_ORDER = "pool-order";
export const LEAST_USED = "least-used";
export const TAKE_TURNS = "take-turns";

/**
 * The three choices as the settings form shows and saves them. Paperclip draws a choice as its saved value, so the
 * value is the whole line a person reads: the name, then what it means. manifest.js offers exactly these three.
 */
export const CHOICES = {
  [POOL_ORDER]: "Pool order - the first account in the pool's order that has room",
  [LEAST_USED]: "Least used - the account with room that has used the least of its weekly limit",
  [TAKE_TURNS]: "Take turns - the next account in the pool's order that has room, one task after another",
};

/**
 * The plugin's settings as the router uses them. Anything it does not know means pool order, so a missing,
 * old or broken setting never changes which account a task gets.
 *
 * A choice is on when the saved value is its line, or begins with its name, so a reworded explanation does not
 * switch it off. "least-used" is what version 0.8.0 saved.
 *
 * @param {unknown} config What `ctx.config.get()` returned.
 * @returns {{ firstAccount: "pool-order" | "least-used" | "take-turns" }}
 */
export function routingOptions(config) {
  const saved = typeof config?.firstAccount === "string" ? config.firstAccount : "";
  if (/^take turns\b/i.test(saved)) return { firstAccount: TAKE_TURNS };
  return { firstAccount: saved === LEAST_USED || /^least used\b/i.test(saved) ? LEAST_USED : POOL_ORDER };
}

/**
 * How much of its longest limit an account has used, in percent: for a ChatGPT subscription that is the week, not
 * the five hours. The longest limit is the one a pool can run dry on for days, so that is the one to even out.
 * Undefined when Paperclip has no usage reading for the account.
 */
function longestLimitUse(candidate) {
  if (candidate?.usage?.status !== "ok" || !Array.isArray(candidate.usage.limits)) return undefined;
  const longest = candidate.usage.limits
    .filter((limit) => limit.scope === null && typeof limit.usedPercent === "number")
    .map((limit) => ({ used: limit.usedPercent, seconds: limit.windowDurationSeconds ?? -1, reset: Date.parse(limit.resetsAt ?? "") || -1 }))
    // No duration given: the limit that resets last is the longest one still running.
    .sort((a, b) => b.seconds - a.seconds || b.reset - a.reset)[0];
  return longest?.used;
}

/**
 * Pool order, re-sorted so that the least used account comes first. Equal use keeps pool order. Accounts without
 * a usage reading come after the others, in pool order: counted as unused, such an account would take every task.
 */
function leastUsedFirst(orderedIds, candidates) {
  const use = new Map(orderedIds.map((id) => [id, longestLimitUse(candidates.get(id))]));
  const known = orderedIds.filter((id) => use.get(id) !== undefined);
  const unknown = orderedIds.filter((id) => use.get(id) === undefined);
  // Array.prototype.sort is stable, so accounts with the same use stay in pool order.
  return [...known.sort((a, b) => use.get(a) - use.get(b)), ...unknown];
}
