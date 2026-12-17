#!/usr/bin/env bash
set -eu
cd "$(dirname "$(readlink -f "$0")")"
if [[ ${1:-} == --check ]]; then
  export LC_ALL=C
  for binary in ./XuanjiOffline ./resources/offline/llama-server ./resources/app.asar.unpacked/node_modules/better-sqlite3/prebuilds/linux-arm64.node; do
    libs=$(ldd "$binary" 2>&1) || { echo "$libs" >&2; exit 1; }
    if grep -q 'not found' <<< "$libs"; then echo "$libs" >&2; exit 1; fi
  done
  ./resources/offline/llama-server --version
  exit 0
fi
# Use Chromium's unprivileged user namespace sandbox. No setuid helper is installed.
exec ./XuanjiOffline --disable-setuid-sandbox --disable-gpu --disable-background-networking "$@"
