import { test } from "node:test";
import assert from "node:assert/strict";
import { CHOICES, LEAST_USED, POOL_ORDER } from "../router.js";
import { createSettingsReader } from "../settings.js";

function host(get) {
  const warnings = [];
  const asked = [];
  return {
    warnings,
    asked,
    config: { get: async (companyId) => (asked.push(companyId), get(companyId)) },
    logger: { warn: (message, meta) => warnings.push({ message, meta }) },
  };
}

test("settings: read for the company of the pool, each time a task is routed", async () => {
  let saved = { firstAccount: CHOICES[LEAST_USED] };
  const ctx = host(() => saved);
  const settings = createSettingsReader(ctx);
  assert.deepEqual(await settings("company-1"), { firstAccount: LEAST_USED });
  saved = { firstAccount: CHOICES[POOL_ORDER] };
  assert.deepEqual(await settings("company-2"), { firstAccount: POOL_ORDER }, "a changed setting works from the next task on");
  assert.deepEqual(ctx.asked, ["company-1", "company-2"]);
  assert.equal(ctx.warnings.length, 0);
});

test("settings: nothing saved yet means pool order", async () => {
  const settings = createSettingsReader(host(() => ({})));
  assert.deepEqual(await settings("company-1"), { firstAccount: POOL_ORDER });
});

test("settings: a failed read never stops a task: pool order, and one line in the log", async () => {
  const ctx = host(() => {
    throw new Error("host is away");
  });
  const settings = createSettingsReader(ctx);
  assert.deepEqual(await settings("company-1"), { firstAccount: POOL_ORDER });
  assert.equal(ctx.warnings.length, 1);
  assert.match(ctx.warnings[0].meta.error, /host is away/);
});
