# Move a started task to the next account

Paperclip ties a task to the account it started on. When that account hits its usage limit, the task waits for the
reset, even when the next account in the pool has room. A router plugin cannot change this: Paperclip only offers it the
tied account and refuses any other answer (paperclipai/paperclip issue 18500, open).

This patch changes two files of the installed Paperclip server. When the tied account is over its limit, Paperclip asks
the router again with the other accounts of the pool, ties the task to the one it picks and starts a fresh session
there. If every account is full, the task waits for the earliest reset and keeps its account.

The change is pull request 107 of the fork `LiterallyBlah/paperclip` (MIT licence), fitted to the version in the file name.

- Apply: `host-patch/apply.sh /opt/paperclip/<version>`, then restart Paperclip. Repeat after every update.
- Undo: `cd <folder>/node_modules/@paperclipai/server/dist && patch -p1 -R < <version>.patch`, then restart.
- Drop it once Paperclip can do this itself.
