export default {
  id: "tailuu.paperclip-account-router",
  apiVersion: 1,
  version: "0.6.0",
  displayName: "Paperclip Account Router",
  description: "Start each new task on the first AI account in the pool that has room, or rotate through the pool. Continues a task that an account limit cut off.",
  author: "TaiLuu",
  categories: ["connector"],
  capabilities: ["ai.connections.route", "events.subscribe", "agents.read", "issues.read", "issues.wakeup"],
  entrypoints: { worker: "worker.js" },
  aiConnectionRouter: {
    name: "Paperclip Account Pool",
    description: "Use the first account that has room, in your order, or rotate accounts per task.",
  },
};
