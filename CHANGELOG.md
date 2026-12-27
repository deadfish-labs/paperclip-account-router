# Changelog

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

- Renamed the plugin to **Paperclip Account Router** and the pool type to **Paperclip Account Pool**. The plugin ID is now `tailuu.paperclip-account-router`.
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
