export default {
  id: "paperclip-plugin-account-pool",
  apiVersion: 1,
  version: "0.7.0",
  displayName: "Account Pool",
  description: "Start each new task on the first AI account in the pool that has room, or rotate through the pool. Continues a task that an account limit cut off.",
  author: "deadfish-labs",
  categories: ["connector"],
  capabilities: ["ai.connections.route", "events.subscribe", "agents.read", "issues.read", "issues.wakeup"],
  entrypoints: { worker: "worker.js" },
  aiConnectionRouter: {
    name: "Account Pool",
    description: "Use the first account that has room, in your order, or rotate accounts per task.",
  },
};
