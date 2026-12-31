# Account Pool

A [Paperclip](https://paperclip.ing) plugin that starts each new task on the first AI account in a pool that has room, on the least used one, or on each account in turn.

Create an **Account Pool**, add the AI accounts you have connected to Paperclip, put them in the order you want, and point your agents at the pool. In usage-aware mode each new task gets the first account that has room, or, if you choose so, the least used one. In round-robin mode it gets the next account in the pool.

## Features

- **Round robin:** each new task uses the next account in pool order.
- **Usage aware:** the first account in pool order that has room. Accounts at or above the pool's usage threshold, or that the provider reports as out of quota, are skipped until their reset. When every account is full, the task waits until the earliest reset. Set the threshold to 100 to use each account up to its limit.
- **Which account first** (usage-aware pools, a setting of the plugin): in pool order, as above, the least used account first, or the accounts in turn. See [Choose which account goes first](#choose-which-account-goes-first).
- **A limit in the middle of a task:** the plugin asks Paperclip to continue the task, which otherwise stays blocked until somebody presses **Retry**. To let it go on with the next account instead of waiting for its own, install the [host patch](host-patch/README.md).
- **Task pinning:** a task keeps the account it started with. Paperclip handles the pinning; the router respects it.

## Supported providers

The router accepts any account that Paperclip allows in a connection pool. Before calling the router, Paperclip removes accounts that cannot run on the task's agent, so the router only chooses among accounts that will work.

| Provider | Account types | Runs on |
| --- | --- | --- |
| OpenAI | ChatGPT subscription, API key | Codex |
| Anthropic | Claude subscription, API key | Claude (ACP) |
| xAI | Grok subscription, API key | Grok (ACP) |
| OpenRouter | API key | OpenCode |

Google and GitHub Copilot accounts are listed in the pool picker, but Paperclip does not currently map them to a pool harness, so they are skipped when a task is routed.

## Requirements

- A Paperclip instance with AI connection routers (version `2026.1214.0` or later).
- Node.js `24.11` or later.
- An instance admin (board user) to install the plugin and turn on the experimental setting.
- The plugin folder on the same machine as the Paperclip server. Paperclip loads local plugins straight from that folder.

## Installation

### 1. Download the plugin

```sh
git clone https://github.com/deadfish-labs/paperclip-plugin-account-pool.git
cd paperclip-plugin-account-pool
npm install
```

Keep this folder in place after installing. Paperclip reads the plugin from it.

### 2. Install the plugin in Paperclip

**From the web app:** open **Settings → System plugins**, choose to install a local plugin, and enter the absolute path of the folder from step 1.

**From the terminal:** sign in to the Paperclip CLI as an instance admin, then install from the local path:

```sh
npx paperclipai auth login --api-base <your Paperclip URL>
npx paperclipai plugin install /absolute/path/to/paperclip-plugin-account-pool --local
npx paperclipai plugin list
```

The plugin should appear as **Account Pool** with status `ready`.

### 3. Turn on AI connection routers

Connection pools are an experimental Paperclip feature and are off by default. An instance admin can turn them on in any of these ways.

**Paperclip CLI**

```sh
npx paperclipai instance settings:experimental:update --payload-json '{"enableAiConnectionRouters":true}'
npx paperclipai instance settings:experimental
```

The second command should show `"enableAiConnectionRouters": true`.

**Browser DevTools (F12) → Console**

Sign in to Paperclip as an instance admin, open DevTools with F12, select the **Console** tab, and run:

```js
await fetch("/api/instance/settings/experimental", {
  method: "PATCH",
  credentials: "include",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ enableAiConnectionRouters: true }),
}).then((res) => res.json());
```

The response should include `enableAiConnectionRouters: true`. Reload the page afterwards.

**Web app:** if your Paperclip build shows **AI connection routers** under **Instance settings → Experimental**, you can switch it on there instead.

### 4. Reload the browser

After installing or upgrading the plugin, reload any open Paperclip tabs (Ctrl+Shift+R).

## Using the plugin

The menu and button names below are the ones Paperclip `2026.1214.0` shows. Other Paperclip versions may word them differently.

### Find the plugin

In the left sidebar, under **Company**, click **Plugins**. Find **Account Pool** on that page and open it. This page lists your pools and has the **Add a connection pool** button.

If **Account Pool** is missing, check that the plugin is installed and that AI connection routers are turned on (installation steps 2 and 3).

### Connect your AI accounts

A pool can only use AI accounts that are already connected to Paperclip.

1. Click **Plugins** in the left sidebar.
2. Choose the provider (for example **OpenAI**, **Anthropic** or **Grok**) and connect the account, with a subscription sign-in or an API key.
3. Repeat for every account you want in a pool. Several accounts from the same provider are fine.

While you edit a pool, the **+ Add connections** picker also has a **Connect a new account** link that opens **Plugins** in a new tab.

Accounts on the same plan often get the same display name, such as two `ChatGPT subscription · Personal` entries. Give each connection its own name when you connect it.

### Create a pool

1. On the **Account Pool** page, click **Add a connection pool**.
2. Select the accounts to include.
3. Click **Continue**. On the **Order** step, use the up and down arrows to put the accounts in the order you want them used.
4. Optional: turn on **Skip connections near their usage limit** (usage-aware mode) and set the **Skip at** percentage: new tasks then use the first account that has room. 100 uses each account up to its limit. Leave it off for plain round robin.
5. Click **Create pool**.
6. In each agent's settings, choose the pool as its AI connection.

### Edit a pool

1. On the **Account Pool** page, open the pool with its settings button.
2. To add accounts, click **+ Add connections**, select the accounts, then click **Done**.
3. To change the order, use the up and down arrows in the list.
4. Click **Save changes**. Added accounts and a new order are not saved until you do.

### Choose which account goes first

This is for pools with **Skip connections near their usage limit** turned on. Round-robin pools are not touched by it.

1. Open **Settings → System plugins → Account Pool**.
2. Under **Settings**, set **Which account first**:
   - **Pool order** (the default): the first account in the pool's order that has room. The first account does most of the work, the last one is the reserve.
   - **Least used**: the account with room that has used the least of its longest limit. For a ChatGPT subscription that is the week, not the five hours. The accounts then fill up evenly, and none is left with unused weekly allowance while the others are out.
   - **Take turns**: each new task goes to the next account in the pool's order that has room. A started task stays on its account. Each pool keeps its own turn.
3. Click **Save Configuration**. It works from the next task on. A task that has started keeps its account.

The page with the pools (**Plugins → Account Pool**) names this place in the text under the plugin's name.

With **Least used**:

- An account at or above the pool's **Skip at** percentage is still skipped, whatever its weekly use.
- Accounts with the same use are taken in pool order.
- An account whose usage Paperclip cannot read (a Claude account connected with a setup token and without the [host patch](host-patch/README.md), for example) comes after the others, in pool order. Counted as unused, it would get every task.
- The setting is one per company and holds for all its usage-aware pools.

Both ways use the same total allowance. Pool order fills the accounts one after another, so their limits also reset one after another. Least used fills them together.

## Installing with an AI assistant

> **Note:** You can ask an AI coding agent with terminal access to do the setup for you. It needs to run commands as a Paperclip instance admin. Example prompt:
>
> ```text
> Install the Paperclip plugin from https://github.com/deadfish-labs/paperclip-plugin-account-pool on this machine:
> 1. Clone it to a permanent folder and run `npm install` there.
> 2. Install it as a local plugin with `npx paperclipai plugin install <absolute path> --local`,
>    then confirm with `npx paperclipai plugin list` that "Account Pool" is ready.
> 3. Enable AI connection routers with
>    `npx paperclipai instance settings:experimental:update --payload-json '{"enableAiConnectionRouters":true}'`
>    and confirm with `npx paperclipai instance settings:experimental`.
> If a command fails because I am not signed in, ask me to run
> `npx paperclipai auth login --api-base <my Paperclip URL>` first. Do not change any other settings.
> ```
>
> Review the commands it runs. Installing a plugin and changing instance settings require instance admin rights.

## Development

```sh
npm install
npm test
```

| File | Purpose |
| --- | --- |
| `manifest.js` | Plugin manifest: ID, capabilities and router name. |
| `worker.js` | Plugin worker; forwards routing requests to the router. |
| `router.js` | Routing logic (round robin, usage aware, least used first). |
| `settings.js` | Reads the plugin's settings when a task is routed. |
| `restart.js` | Continues a task that an account limit cut off. |
| `test/` | Tests (`node --test`). |

After changing the code, reinstall or upgrade the plugin in Paperclip and reload the browser tab.

## License

[MIT](LICENSE)

## After changing the plugin's files

Switch the plugin off and on once (**Settings → System plugins**), or restart Paperclip. Paperclip also restarts the plugin by itself when a file changes, but then stops sending it events, and a task cut off by a limit would stay blocked.

A version that asks for new permissions: put the new files in the folder, then switch the plugin off and on once (**Settings → System plugins**, or `POST /api/plugins/paperclip-plugin-account-pool/disable` and then `.../enable`). Paperclip reads the new permissions when the plugin starts. Pools and settings stay as they are.

**Do not use the upgrade call for such a version.** Paperclip refuses it, and it has stopped the plugin's worker by then without starting it again: the plugin still shows as ready, but no task gets an account until it is switched off and on.
