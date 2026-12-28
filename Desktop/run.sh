#!/bin/bash
# The desktop app from this folder, without a package. `node build.mjs` comes first.
exec "$(dirname "$0")/node_modules/electron/cli.js" "$(dirname "$0")" "$@"
