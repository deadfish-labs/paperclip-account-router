export default {
  id: "tailuu.paperclip-account-router",
  apiVersion: 1,
  version: "0.5.1",
  displayName: "Paperclip Account Router",
  description: "Start each new task on the first AI account in the pool that has room, or rotate through the pool.",
  author: "TaiLuu",
  categories: ["connector"],
  capabilities: ["ai.connections.route"],
  entrypoints: { worker: "worker.js" },
  aiConnectionRouter: {
    name: "Paperclip Account Pool",
    description: "Use the first account that has room, in your order, or rotate accounts per task.",
  },
};
