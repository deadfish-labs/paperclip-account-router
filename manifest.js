export default {
  id: "paperclip-plugin-account-pool",
  apiVersion: 1,
  version: "0.9.0",
  displayName: "Account Pool",
  description: "Start each new task on the first AI account in the pool that has room, on the least used one, or rotate through the pool. Continues a task that an account limit cut off.",
  author: "deadfish-labs",
  categories: ["connector"],
  capabilities: ["ai.connections.route", "events.subscribe", "agents.read", "issues.read", "issues.wakeup"],
  entrypoints: { worker: "worker.js" },
  aiConnectionRouter: {
    name: "Account Pool",
    // Paperclip shows this under the plugin's name on the page with the pools, so it also says where the choice is made.
    description:
      "Use the first account that has room, in your order or the least used one first, or let the accounts take turns. Change which account goes first in Settings → System plugins → Account Pool.",
  },
  // Paperclip draws this as the plugin's settings form. It shows a choice as its saved value, so each value is the
  // line a person reads (the same three lines as CHOICES in router.js; a test holds them together). "required" takes
  // away the form's empty "None" row.
  instanceConfigSchema: {
    type: "object",
    required: ["firstAccount"],
    properties: {
      firstAccount: {
        type: "string",
        title: "Which account first",
        enum: [
          "Pool order - the first account in the pool's order that has room",
          "Least used - the account with room that has used the least of its weekly limit",
          "Take turns - the next account in the pool's order that has room, one task after another",
        ],
        default: "Pool order - the first account in the pool's order that has room",
      },
    },
  },
};
