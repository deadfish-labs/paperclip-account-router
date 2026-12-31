import { routingOptions } from "./router.js";

/**
 * Reads the plugin's settings for the company of a pool, each time a task is routed, so a changed setting
 * works from the next task on.
 *
 * A failed read must never stop a task: it then gets pool order, which is what the plugin did before it had settings.
 *
 * @param {{ config: { get(companyId?: string): Promise<Record<string, unknown>> }, logger: { warn(message: string, meta?: object): void } }} ctx
 * @returns {(companyId?: string) => Promise<{ firstAccount: "pool-order" | "least-used" | "take-turns" }>}
 */
export function createSettingsReader(ctx) {
  return async function settings(companyId) {
    try {
      return routingOptions(await ctx.config.get(companyId));
    } catch (error) {
      ctx.logger.warn("Could not read the plugin's settings; using pool order", { error: String(error) });
      return routingOptions(undefined);
    }
  };
}
