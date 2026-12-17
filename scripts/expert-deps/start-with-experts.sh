#!/usr/bin/env bash
set -euo pipefail
base=$(dirname "$(readlink -f "$0")")
app=$(cat "$base/app-path.txt")
export PATH="$base/python/bin:$base/bin:$PATH"
export LOBSTERAI_PYTHON_ROOT="$base/python" PYTHONNOUSERSITE=1
export PLAYWRIGHT_BROWSERS_PATH="$base/browsers"
export NODE_PATH="$base/node_modules:$app/resources/SKILLs/pptx/node_modules${NODE_PATH:+:$NODE_PATH}"
exec "$app/start.sh" "$@"
