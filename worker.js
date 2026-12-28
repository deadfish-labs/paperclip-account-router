import { definePlugin, runWorker } from "@paperclipai/plugin-sdk";
import { createAccountMemory, createLimitRestart } from "./restart.js";
import { routeAccount, routingOptions } from "./router.js";
import { createSettingsReader } from "./settings.js";

const memory = createAccountMemory();
/** Pool order until setup has run. */
let settings = async () => routingOptions(undefined);

const plugin = definePlugin({
  async setup(ctx) {
    settings = createSettingsReader(ctx);
    const onRunFailed = createLimitRestart(ctx, { memory });
    ctx.events.on("agent.run.failed", async (event) => {
      try {
        await onRunFailed(event);
      } catch (error) {
        ctx.logger.error("Usage limit: could not continue the task", { error: String(error), issueId: event.payload?.issueId });
      }
    });
  },
  async onRouteAiConnection(request) {
    const result = routeAccount(request, memory.fullUntil, await settings(request.companyId ?? request.pool?.companyId));
    memory.selected(request, result);
    return result;
  },
});

export default plugin;
runWorker(plugin, import.meta.url);
