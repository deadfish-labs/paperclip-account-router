#!/bin/sh
# Two changes, see README.md: a started task moves to the next account in its pool when its own account hits the usage
# limit, and a task with a merged pull request can be finished with a GitHub token connection.
# Paperclip has no setting or plugin hook for either yet (paperclipai/paperclip issues 18500, 13748, 17302).
# Usage: apply.sh <paperclip install folder>     e.g. apply.sh /opt/paperclip/2026.1221.0
# Run it after every Paperclip update, before the restart. Safe to run twice.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
root=${1:?give the Paperclip install folder}
server=$root/node_modules/@paperclipai/server
version=$(sed -n 's/^  "version": "\(.*\)".*/\1/p' "$server/package.json")
file=$here/$version.patch
[ -f "$file" ] || { echo "No patch for Paperclip $version: check if issues 18500, 13748 and 17302 are solved there, else make $version.patch" >&2; exit 1; }
cd "$server/dist"
if patch -p1 -R --dry-run -s -f < "$file" >/dev/null 2>&1; then echo "Already patched ($version)"; exit 0; fi
patch -p1 --dry-run -s -f < "$file" >/dev/null || { echo "The patch does not fit $version: nothing changed" >&2; exit 1; }
patch -p1 -s < "$file"
echo "Patched $version. Restart Paperclip."
