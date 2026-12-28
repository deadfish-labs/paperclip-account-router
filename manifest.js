export default {
  id: "paperclip-plugin-account-pool",
  apiVersion: 1,
  version: "0.8.0",
  displayName: "Account Pool",
  description: "Start each new task on the first AI account in the pool that has room, on the least used one, or rotate through the pool. Continues a task that an account limit cut off.",
  author: "deadfish-labs",
  categories: ["connector"],
  capabilities: ["ai.connections.route", "events.subscribe", "agents.read", "issues.read", "issues.wakeup"],
  entrypoints: { worker: "worker.js" },
  aiConnectionRouter: {
    name: "Account Pool",
    description: "Use the first account that has room, in your order or the least used one first, or rotate accounts per task.",
  },
  // Paperclip draws this as the plugin's settings form and shows the two values as they are written here.
  instanceConfigSchema: {
    type: "object",
    properties: {
      firstAccount: {
        type: "string",
        title: "Which account first",
        description:
          "For pools that skip accounts near their usage limit. pool-order: the first account in the pool's order that has room. least-used: the account with room that has used the least of its longest limit (for a ChatGPT subscription: the week). Accounts whose usage Paperclip cannot read come after the others.",
        enum: ["pool-order", "least-used"],
        default: "pool-order",
      },
    },
  },
};
