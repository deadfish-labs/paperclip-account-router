/**
 * Picks the next account in a Paperclip Account Pool.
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
 *
 * In both modes, an account that just failed with a usage limit is skipped until its reset (see restart.js), unless
 * Paperclip has a usage reading for it: the reading then decides. Claude accounts connected with a setup token have none.
 *
 * @param {import("@paperclipai/plugin-sdk").AiConnectionRouterRequest} request
 * @param {(member: { binding: object }) => number | undefined} [fullUntil] Learned reset time of an account, in ms.
 * @returns {import("@paperclipai/plugin-sdk").AiConnectionRouterResult}
 */
export function routeAccount(request, fullUntil = () => undefined) {
  const { pool, memberOrder, lastMemberId, pinnedMemberId } = request;
  const candidates = new Map(request.candidates.map((candidate) => [candidate.member.id, candidate]));
  const nextIndex = pool.mode === "usage_aware" ? 0 : memberOrder.indexOf(lastMemberId) + 1;
  const orderedIds = pinnedMemberId
    ? [pinnedMemberId]
    : [...memberOrder.slice(nextIndex), ...memberOrder.slice(0, nextIndex)];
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
