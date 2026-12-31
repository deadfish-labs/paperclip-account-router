import { test } from "node:test";
import assert from "node:assert/strict";
import manifest from "../manifest.js";
import { CHOICES, LEAST_USED, POOL_ORDER, TAKE_TURNS, routeAccount, routingOptions } from "../router.js";

const NOW = "2026-01-01T00:00:00.000Z";

function member(id, provider, method) {
  return { id, binding: { mode: "shared", provider, method, connectionId: `conn-${id}`, grantId: `grant-${id}` } };
}

function request({ members, mode = "round_robin", lastMemberId = null, pinnedMemberId = null, usage = {} }) {
  return {
    pool: { mode, thresholdPercent: 90 },
    memberOrder: members.map((m) => m.id),
    lastMemberId,
    pinnedMemberId,
    now: NOW,
    candidates: members.map((m) => ({ member: m, usage: usage[m.id] })),
  };
}

const mixed = [
  member("a", "openai", "subscription"),
  member("b", "anthropic", "subscription"),
  member("c", "xai", "api_key"),
  member("d", "openrouter", "api_key"),
];

test("rotates across every provider in pool order", () => {
  const picks = [];
  let last = null;
  for (let i = 0; i < 5; i += 1) {
    const result = routeAccount(request({ members: mixed, lastMemberId: last }));
    assert.equal(result.kind, "selected");
    picks.push(result.memberId);
    last = result.memberId;
  }
  assert.deepEqual(picks, ["a", "b", "c", "d", "a"]);
});

test("keeps a pinned member", () => {
  const result = routeAccount(request({ members: mixed, lastMemberId: "a", pinnedMemberId: "c" }));
  assert.deepEqual(result, { kind: "selected", memberId: "c", skipped: {} });
});

test("usage_aware skips accounts over the threshold", () => {
  const over = { status: "ok", limits: [{ scope: null, usedPercent: 95, resetsAt: "2026-01-01T05:00:00.000Z" }] };
  const result = routeAccount(request({ members: mixed, mode: "usage_aware", lastMemberId: "a", usage: { a: over, b: over } }));
  assert.equal(result.kind, "selected");
  assert.equal(result.memberId, "c");
  assert.ok(result.skipped.b);
});

test("usage_aware stays on the first account while it has room", () => {
  for (const lastMemberId of [null, "a", "b", "d"]) {
    assert.equal(routeAccount(request({ members: mixed, mode: "usage_aware", lastMemberId })).memberId, "a");
  }
});

test("usage_aware goes 1, 2, 3 as accounts fill up and back to 1 after its reset", () => {
  const full = { status: "ok", limits: [{ scope: null, usedPercent: 100, resetsAt: "2026-01-01T05:00:00.000Z" }] };
  const room = { status: "ok", limits: [{ scope: null, usedPercent: 10, resetsAt: "2026-01-01T05:00:00.000Z" }] };
  const pick = (usage, lastMemberId) => routeAccount(request({ members: mixed, mode: "usage_aware", lastMemberId, usage })).memberId;
  assert.equal(pick({ a: room, b: room, c: room }, null), "a");
  assert.equal(pick({ a: full, b: room, c: room }, "a"), "b");
  assert.equal(pick({ a: full, b: full, c: room }, "b"), "c");
  assert.equal(pick({ a: room, b: full, c: room }, "c"), "a");
});

test("usage_aware treats accounts without usage data as available", () => {
  const result = routeAccount(request({ members: mixed, mode: "usage_aware", usage: { a: { status: "unsupported" } } }));
  assert.equal(result.memberId, "a");
});

test("reports exhausted with the earliest reset when every account is over its limit", () => {
  const usage = Object.fromEntries(mixed.map((m, i) => [m.id, {
    status: "ok",
    limits: [{ scope: null, limitReached: true, resetsAt: `2026-01-01T0${i + 1}:00:00.000Z` }],
  }]));
  const result = routeAccount(request({ members: mixed, mode: "usage_aware", usage }));
  assert.equal(result.kind, "exhausted");
  assert.equal(result.retryAt, "2026-01-01T01:00:00.000Z");
});

test("reports unavailable when no candidate is usable", () => {
  const req = request({ members: mixed });
  req.candidates = [];
  assert.deepEqual(routeAccount(req), { kind: "unavailable", skipped: {} });
});

const limit = (resetsAt, extra = {}) => ({ scope: null, allowed: false, resetsAt, ...extra });
const blocked = (...limits) => ({ status: "ok", limits });
const two = [member("a", "openai", "subscription"), member("b", "anthropic", "subscription")];

test("retries only after every blocking limit of an account has reset", () => {
  const r = routeAccount(request({ members: [two[0]], mode: "usage_aware", usage: {
    a: blocked(limit("2026-01-01T01:00:00.000Z"), limit("2026-01-01T03:00:00.000Z")) } }));
  assert.equal(r.kind, "exhausted");
  assert.equal(r.retryAt, "2026-01-01T03:00:00.000Z");
});

test("retries at the earliest account across accounts", () => {
  const r = routeAccount(request({ members: two, mode: "usage_aware", usage: {
    a: blocked(limit("2026-01-01T03:00:00.000Z")), b: blocked(limit("2026-01-01T01:00:00.000Z")) } }));
  assert.equal(r.retryAt, "2026-01-01T01:00:00.000Z");
});

test("mixed valid and missing reset falls back to one minute", () => {
  const r = routeAccount(request({ members: [two[0]], mode: "usage_aware", usage: {
    a: blocked(limit("2026-01-01T03:00:00.000Z"), limit(null)) } }));
  assert.equal(r.retryAt, "2026-01-01T00:01:00.000Z");
});

test("status ok with missing or null limits is treated as available", () => {
  for (const limits of [undefined, null]) {
    const r = routeAccount(request({ members: [two[0]], mode: "usage_aware", usage: { a: { status: "ok", limits } } }));
    assert.equal(r.kind, "selected");
  }
});

test("invalid timestamps do not throw", () => {
  const r = routeAccount(request({ members: [two[0]], mode: "usage_aware", usage: { a: blocked(limit("garbage")) } }));
  assert.equal(r.kind, "exhausted");
  assert.ok(!Number.isNaN(Date.parse(r.retryAt)));
  const q = { ...request({ members: [two[0]], mode: "usage_aware", usage: { a: blocked(limit("garbage")) } }), now: "bad" };
  assert.doesNotThrow(() => routeAccount(q));
});

test("no candidate returns unavailable", () => {
  const q = { ...request({ members: two }), candidates: [] };
  assert.equal(routeAccount(q).kind, "unavailable");
});

test("usage aware: the retry time comes from the full window, not from every window OpenAI marks as not allowed", () => {
  // Real ChatGPT reading at a 5-hour limit: `allowed` is false on both windows, only the 5-hour window is full.
  const members = [member("a", "openai", "subscription")];
  const usage = {
    a: {
      status: "ok",
      limits: [
        { scope: null, allowed: false, limitReached: true, usedPercent: 100, resetsAt: "2026-01-01T04:00:00.000Z" },
        { scope: null, allowed: false, limitReached: false, usedPercent: 16, resetsAt: "2026-01-08T00:00:00.000Z" },
      ],
    },
  };
  const result = routeAccount(request({ members, mode: "usage_aware", usage }));
  assert.equal(result.kind, "exhausted");
  assert.equal(result.retryAt, "2026-01-01T04:00:00.000Z");
});

test("usage aware: an account that is not allowed is skipped even when no window is full", () => {
  const members = [member("a", "openai", "subscription"), member("b", "anthropic", "subscription")];
  const usage = { a: { status: "ok", limits: [{ scope: null, allowed: false, limitReached: false, usedPercent: 16, resetsAt: null }] } };
  assert.equal(routeAccount(request({ members, mode: "usage_aware", usage })).memberId, "b");
});

// ---------------------------------------------------------------------------
// Which account first: pool order (the default) or the least used one
// ---------------------------------------------------------------------------

const FIVE_HOURS = 5 * 3600;
const WEEK = 7 * 24 * 3600;
const four = [member("a", "openai", "subscription"), member("b", "openai", "subscription"), member("c", "openai", "subscription"), member("d", "openai", "subscription")];

/** A ChatGPT account as Paperclip reports it: a five-hour limit and a weekly one. */
function chatgpt(fiveHours, week) {
  return {
    status: "ok",
    limits: [
      { scope: null, usedPercent: fiveHours, windowDurationSeconds: FIVE_HOURS, resetsAt: "2026-01-01T05:00:00.000Z" },
      { scope: null, usedPercent: week, windowDurationSeconds: WEEK, resetsAt: "2026-01-07T00:00:00.000Z" },
      { scope: null, usedPercent: null, windowDurationSeconds: null, resetsAt: null },
    ],
  };
}

const leastUsed = (input) => routeAccount(request({ members: four, mode: "usage_aware", ...input }), undefined, { firstAccount: LEAST_USED });

test("least used: the account that has used the least of its week gets the task, not the first in pool order", () => {
  const usage = { a: chatgpt(10, 32), b: chatgpt(10, 32), c: chatgpt(10, 31), d: chatgpt(10, 18) };
  assert.deepEqual(leastUsed({ usage }), { kind: "selected", memberId: "d", skipped: {} });
  assert.equal(routeAccount(request({ members: four, mode: "usage_aware", usage })).memberId, "a", "without the setting: pool order");
  assert.equal(routeAccount(request({ members: four, mode: "usage_aware", usage }), undefined, { firstAccount: POOL_ORDER }).memberId, "a");
});

test("least used: the week counts, not the five hours", () => {
  const usage = { a: chatgpt(5, 60), b: chatgpt(80, 20), c: chatgpt(0, 61), d: chatgpt(0, 62) };
  assert.equal(leastUsed({ usage }).memberId, "b");
});

test("least used: an account near a limit is still skipped, and the next least used one is taken", () => {
  const usage = { a: chatgpt(10, 40), b: chatgpt(10, 30), c: chatgpt(10, 20), d: chatgpt(95, 5) };
  const result = leastUsed({ usage });
  assert.equal(result.memberId, "c");
  assert.deepEqual(Object.keys(result.skipped), ["d"]);
});

test("least used: accounts with the same use keep pool order", () => {
  const usage = { a: chatgpt(10, 40), b: chatgpt(10, 25), c: chatgpt(10, 25), d: chatgpt(10, 25) };
  assert.equal(leastUsed({ usage }).memberId, "b");
});

test("least used: an account without a usage reading comes after the others, and is used when they are full", () => {
  const usage = { b: chatgpt(10, 50), c: chatgpt(10, 40), d: chatgpt(10, 70) };
  assert.equal(leastUsed({ usage }).memberId, "c", "a has no reading: it is not counted as unused");
  const full = { b: chatgpt(100, 50), c: chatgpt(100, 40), d: chatgpt(100, 70) };
  assert.equal(leastUsed({ usage: full }).memberId, "a");
  assert.equal(leastUsed({ usage: { a: { status: "unavailable", limits: [] }, ...usage } }).memberId, "c", "a failed reading is no reading");
});

test("least used: without durations the limit that resets last is taken as the longest", () => {
  const limits = (short, long) => ({
    status: "ok",
    limits: [
      { scope: null, usedPercent: long, resetsAt: "2026-01-07T00:00:00.000Z" },
      { scope: null, usedPercent: short, resetsAt: "2026-01-01T05:00:00.000Z" },
    ],
  });
  const usage = { a: limits(1, 50), b: limits(60, 10), c: limits(2, 51), d: limits(3, 52) };
  assert.equal(leastUsed({ usage }).memberId, "b");
});

test("least used: a limit for one model does not count, only the account-wide ones", () => {
  const withModelLimit = { status: "ok", limits: [{ scope: "some-model", usedPercent: 1, windowDurationSeconds: WEEK * 4, resetsAt: "2026-01-28T00:00:00.000Z" }, ...chatgpt(10, 80).limits] };
  const usage = { a: withModelLimit, b: chatgpt(10, 30), c: chatgpt(10, 31), d: chatgpt(10, 32) };
  assert.equal(leastUsed({ usage }).memberId, "b");
});

test("least used: a pinned task keeps its account", () => {
  const usage = { a: chatgpt(10, 80), b: chatgpt(10, 10), c: chatgpt(10, 10), d: chatgpt(10, 10) };
  assert.deepEqual(leastUsed({ usage, pinnedMemberId: "a" }), { kind: "selected", memberId: "a", skipped: {} });
});

test("least used: every account full = the task waits for the earliest reset, as in pool order", () => {
  const usage = Object.fromEntries(four.map((m) => [m.id, chatgpt(100, 30)]));
  const result = leastUsed({ usage });
  assert.equal(result.kind, "exhausted");
  assert.equal(result.retryAt, "2026-01-01T05:00:00.000Z");
  assert.deepEqual(Object.keys(result.skipped).sort(), ["a", "b", "c", "d"]);
});

test("least used: round robin pools are not touched by the setting", () => {
  const usage = { a: chatgpt(10, 80), b: chatgpt(10, 10), c: chatgpt(10, 10), d: chatgpt(10, 10) };
  const result = routeAccount(request({ members: four, lastMemberId: "b", usage }), undefined, { firstAccount: LEAST_USED });
  assert.equal(result.memberId, "c");
});

test("least used: an account that just stopped at its limit is skipped until its reset", () => {
  // a and b are full by their readings; c and d have none, and a run on c just stopped at its limit.
  const usage = { a: chatgpt(100, 40), b: chatgpt(100, 30) };
  const fullUntil = (m) => (m.id === "c" ? Date.parse("2026-01-01T03:00:00.000Z") : undefined);
  const result = routeAccount(request({ members: four, mode: "usage_aware", usage }), fullUntil, { firstAccount: LEAST_USED });
  assert.equal(result.memberId, "d");
  assert.deepEqual(Object.keys(result.skipped).sort(), ["a", "b", "c"]);
});

test("settings: the form's two lines are the two choices, pool order first and the default", () => {
  const field = manifest.instanceConfigSchema.properties.firstAccount;
  assert.deepEqual(field.enum, [CHOICES[POOL_ORDER], CHOICES[LEAST_USED], CHOICES[TAKE_TURNS]]);
  assert.equal(field.default, CHOICES[POOL_ORDER]);
  assert.deepEqual(manifest.instanceConfigSchema.required, ["firstAccount"], "required: the form then has no empty row");
  assert.equal(field.description, undefined, "each line explains itself");
});

test("settings: least used is on for its line, for a line that begins with its name, and for what 0.8.0 saved", () => {
  for (const saved of [CHOICES[LEAST_USED], "Least used", "Least used - worded differently one day", "least-used"]) {
    assert.deepEqual(routingOptions({ firstAccount: saved }), { firstAccount: LEAST_USED }, saved);
  }
});

test("settings: anything else is pool order", () => {
  for (const config of [undefined, null, {}, { firstAccount: CHOICES[POOL_ORDER] }, { firstAccount: "pool-order" }, { firstAccount: "Least" }, { firstAccount: "Least usedly" }, { firstAccount: 1 }, "least-used"]) {
    assert.deepEqual(routingOptions(config), { firstAccount: POOL_ORDER }, JSON.stringify(config));
  }
});

test("least used: a real reading of four ChatGPT accounts (28 December 2026)", () => {
  // As Paperclip 2026.1221.0 hands it to the router: five hours, the week, and a spend control without a percentage.
  const reading = (fiveHours, week, allowed = true) => ({
    status: "ok",
    limits: [
      { id: "codex.primary_window", scope: null, windowDurationSeconds: 18000, usedPercent: fiveHours, limitReached: fiveHours >= 100, allowed, resetsAt: "2026-01-01T03:00:00.000Z" },
      { id: "codex.secondary_window", scope: null, windowDurationSeconds: 604800, usedPercent: week, limitReached: false, allowed, resetsAt: "2026-01-07T00:00:00.000Z" },
      { id: "spend_control", scope: null, windowDurationSeconds: null, usedPercent: null, limitReached: false, allowed: null, resetsAt: null },
    ],
  });
  const usage = { a: reading(4, 32), b: reading(100, 32, false), c: reading(100, 31, false), d: reading(45, 21) };
  assert.equal(routeAccount(request({ members: four, mode: "usage_aware", usage })).memberId, "a", "pool order: the first with room");
  const result = leastUsed({ usage });
  assert.equal(result.memberId, "d", "least used: 21 % of its week");
  assert.deepEqual(result.skipped, {});
});

test("the text on the page with the pools says where the choice is made, in plain words", () => {
  const text = manifest.aiConnectionRouter.description;
  assert.match(text, /Change which account goes first in Settings → System plugins → Account Pool\.$/);
  assert.ok(text.length <= 500, "Paperclip takes at most 500 characters");
  assert.ok(!/https?:|<a |\]\(/.test(text), "plain text, no link");
});

const inTurn = (input) => routeAccount(request({ members: mixed, mode: "usage_aware", ...input }), undefined, { firstAccount: TAKE_TURNS });
const used = (percent) => ({ status: "ok", limits: [{ scope: null, usedPercent: percent, limitReached: percent >= 100, resetsAt: "2099-01-01T00:00:00.000Z" }] });

test("take turns: each new task gets the next account, whatever the others have used", () => {
  const ids = mixed.map((m) => m.id);
  const usage = Object.fromEntries(ids.map((id, i) => [id, used(80 - i * 10)]));
  let last = null;
  const picked = [];
  for (let i = 0; i < ids.length + 2; i++) picked.push(last = inTurn({ usage, lastMemberId: last }).memberId);
  assert.deepEqual(picked, [...ids, ids[0], ids[1]]);
});

test("take turns: an account at the limit is skipped, and a started task keeps its account", () => {
  const [a, b, c] = mixed.map((m) => m.id);
  assert.equal(inTurn({ usage: { [b]: used(100) }, lastMemberId: a }).memberId, c);
  assert.equal(inTurn({ usage: Object.fromEntries(mixed.map((m) => [m.id, used(100)])), lastMemberId: a }).kind, "exhausted");
  assert.equal(inTurn({ lastMemberId: a, pinnedMemberId: a }).memberId, a);
});

test("settings: take turns is on for its line and for a line that begins with its name", () => {
  for (const saved of [CHOICES[TAKE_TURNS], "Take turns", "take-turns".replace("-", " ")]) assert.deepEqual(routingOptions({ firstAccount: saved }), { firstAccount: TAKE_TURNS }, saved);
  assert.deepEqual(routingOptions({ firstAccount: "Take turnsly" }), { firstAccount: POOL_ORDER });
});
