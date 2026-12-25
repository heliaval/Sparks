#!/bin/sh
command -v node >/dev/null || { echo "Node.js was not found. Install it from nodejs.org, then start again."; exit 1; }
exec node "$(dirname "$0")/start.mjs" "$@"
