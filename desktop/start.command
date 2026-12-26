#!/bin/bash
# You have allowed this app to open; the same yes covers the parts in its own folder.
here="$(cd "$(dirname "$0")" && pwd)"
xattr -dr com.apple.quarantine "$here/files" 2>/dev/null
"$here/files/runtime/node" --no-warnings "$here/files/desktop/start.mjs" || read -r -p "Press Enter to close."
