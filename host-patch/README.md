# Changes to the installed Paperclip server

## Move a started task to the next account

Paperclip ties a task to the account it started on. When that account hits its usage limit, the task waits for the
reset, even when the next account in the pool has room. A router plugin cannot change this: Paperclip only offers it the
tied account and refuses any other answer (paperclipai/paperclip issue 18500, open).

This part changes two files of the installed Paperclip server. When the tied account is over its limit, Paperclip asks
the router again with the other accounts of the pool, ties the task to the one it picks and starts a fresh session
there. If every account is full, the task waits for the earliest reset and keeps its account.

The change is pull request 107 of the fork `LiterallyBlah/paperclip` (MIT licence), fitted to the version in the file name.

## Second change in the same patch: finish a task with a merged pull request

With a GitHub connection made from a personal access token, Paperclip refuses to finish a task whose pull request is
merged ("have not been verified as merged"). Its check looks only for an OAuth login, which such a connection does not
have (paperclipai/paperclip issues 13748 and 17302, open). The patch lets the check in
`services/github-operation-credentials.js` use the token of the run's own connection. An open pull request is still
refused.

## Third change: the limits of a Claude account with a setup token

Claude's usage page refuses a setup token (403, or 429 after a few tries), so Paperclip shows no usage for such an account and the pool cannot
skip it near its limit (paperclipai/paperclip issue 18911). Claude Code itself reports both limits with every answer.
When the usage page refuses, `services/claude-code-usage.js` asks the unmodified Claude Code program that comes with
Paperclip for one word and reads that report. It needs a few thousand tokens, mostly cached; a reading is kept for 5
minutes and is taken only when a task is routed or somebody opens the usage. If no reading comes back, the account is
skipped for 5 minutes instead of counting as free. The percentage is checked when a run starts, so a long run can go
past it.

## Apply and undo

- Apply: `host-patch/apply.sh /opt/paperclip/<version>`, then restart Paperclip. Repeat after every update.
- Undo: `cd <folder>/node_modules/@paperclipai/server/dist && patch -p1 -R < <version>.patch && rm services/claude-code-usage.js`, then restart.
- A newer version of this patch: undo the old one with its own file first, then apply the new one.
- Drop it once Paperclip can do this itself.
