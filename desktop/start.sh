#!/bin/sh
here="$(cd "$(dirname "$0")" && pwd)"
exec "$here/files/runtime/node" --no-warnings "$here/files/desktop/start.mjs"
