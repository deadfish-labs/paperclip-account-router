# Changelog

## Host patch, 31 December 2026, second version

- The usage page also answers "too many requests" (429) to a setup token. Paperclip then had no reading and the limit did not hold. Every refusal except "not signed in" now leads to Claude Code's own report.

## 0.9.0

- **Which account first** has a third choice, **Take turns**: each new task goes to the next account in the pool, and accounts at the pool's **Skip at** percentage are still skipped. A round-robin pool also rotates but does not look at the limits. No new permissions.

## Host patch, 31 December 2026

- `host-patch/`: Paperclip can now read the 5-hour and weekly limits of a Claude account connected with a setup token, so the pool's **Skip at** percentage holds for it too. The plugin itself is unchanged. See `host-patch/README.md`.

## 0.8.2

- The text under the plugin's name on the page with the pools now says where the choice is made: "Change which account goes first in Settings → System plugins → Account Pool."
- README: how to install a version that asks for new permissions (switch the plugin off and on), and why not to use the upgrade call for it.

## 0.8.1

- **Which account first:** each choice now reads as its name and what it means ("Pool order - ...", "Least used - ..."). The long line under the field and the empty "None" row are gone. A choice saved with 0.8.0 keeps working; save it once more and the form shows it selected.

## 0.8.0

- New setting **Which account first**, for pools that skip accounts near their usage limit: `pool-order` (the default, as before) or `least-used`. With `least-used` a new task gets the account with room that has used the least of its longest limit: for a ChatGPT subscription the week. Accounts with the same use keep pool order; accounts whose usage Paperclip cannot read come after the others. Set it under **Settings → System plugins → Account Pool**.
- The setting is read each time a task is routed. If it cannot be read, the task gets pool order.
- Round-robin pools, pinned tasks and the pool's own settings are unchanged. No new permissions.

## 0.7.0

- One name everywhere: **Account Pool**, for the plugin and for the pools. The plugin ID is now `paperclip-plugin-account-pool`. Paperclip sees it as a new plugin: install it, make the pools again, point the agents at them, then remove the old plugin.

## 0.6.0 (deadfish-labs fork)

- A task that an account's usage limit cut off goes on by itself: 75 seconds after the failed run the plugin asks Paperclip to continue it (at most 4 times an hour per task). Before, it stayed blocked until somebody pressed **Retry**. New permissions: `events.subscribe`, `agents.read`, `issues.read`, `issues.wakeup`.
- An account whose usage Paperclip cannot read (Claude with a setup token) is skipped after a run stopped at its limit, until the reset the message names, else for 30 minutes.
- `host-patch/`: a small change to Paperclip itself, so that a started task can move to the next account of its pool. Without it, the continued task waits for its own account's reset. See `host-patch/README.md`.

## 0.5.1 (deadfish-labs fork)

- **Usage aware:** a waiting task is retried when the full window resets. OpenAI marks every window as not allowed when one is full, so a task that hit the 5-hour limit waited for the weekly reset.

## 0.5.0 (deadfish-labs fork)

- **Usage aware** now always uses the first account in pool order that has room, and returns to it after its reset, instead of rotating. **Round robin** is unchanged.
- Removed the **Check account details** button and the back-link workaround: both read Paperclip's internal page state.

- Router: no longer throws when an account reports status ok without limits, or when a timestamp is invalid; those cases are handled safely. Added tests for multiple limits, mixed resets, missing limits, bad timestamps and no candidates.

- README: new **Using the plugin** section (finding the plugin, connecting AI accounts, creating and editing a pool, Check account details). Fixed the sidebar name: it is **Plugins**, not "Apps".
- README: install path in the web app is now **Settings → System plugins**. Removed the "Upgrading from Codex Subscription Router" section.

## 0.4.3

- Fixed **Check account details** on the edit-pool page ignoring accounts added with **+ Add connections** (and any reordering after that) until the pool was saved. The dialog now follows the unsaved list shown on the page.

## 0.4.2

- On the edit-pool page, the **← Plugins** back link now opens the **Paperclip Account Pool** page instead of the Plugins list. This is a workaround for a Paperclip limitation; see "Known limitations" in the README.

## 0.4.1

- Show the **Check account details** button when editing an existing pool too, listing the pool's accounts in the order shown on the page.

## 0.4.0

- The router now accepts every provider Paperclip allows in a pool (OpenAI, Anthropic, xAI, OpenRouter), with subscriptions or API keys. Previously only Codex subscriptions were used.
- Renamed the toolbar button to **Check account details**.
- Before any account is selected, the details dialog lists accounts in the same order as the picker on the page.
- Added README, MIT license, and router tests.

## 0.3.3

- Show the UI version in the details dialog title.

## 0.3.2

- On the Order step, take the order from the rows shown on screen.

## 0.3.1

- Read the live pool order so the dialog stays correct after reordering.

## 0.3.0

- Show the details button only on the "Add a connection pool" page, and list only the selected connections, in pool order.

## 0.2.0

- Added the Connection details toolbar button.

## 0.1.0

- Initial Codex subscription router.
