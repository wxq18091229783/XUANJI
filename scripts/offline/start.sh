#!/usr/bin/env bash
set -eu
umask 077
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
base="${XDG_DATA_HOME:-$HOME/.local/share}/xuanji-offline"
fail() {
  printf '%s\n' "$1" >&2
  if [[ ! -t 2 && -n ${DISPLAY:-}${WAYLAND_DISPLAY:-} ]] && command -v zenity >/dev/null; then
    zenity --error --no-markup --text="$1" || true
  fi
  exit 1
}
[[ $EUID -ne 0 ]] || fail '请使用安装时的桌面用户启动璇玑，无需 sudo。'
private_dir() {
  if [[ ! -e $1 && ! -L $1 ]]; then mkdir -pm 700 -- "$1"; fi
  [[ -d $1 && -O $1 && ! -L $1 && -w $1 && -x $1 && $(stat -c %a -- "$1") == 700 ]] ||
    fail "无法使用专用目录 $1，请检查所有者及权限。"
}
tmp="$HOME/.cache/xuanji-tmp"
private_dir "$tmp"
testfile=$(mktemp "$tmp/.xuanji-test.XXXXXXXX") || fail '无法创建临时文件。'
rm -- "$testfile"
export TMPDIR="$tmp" TMP="$tmp" TEMP="$tmp"

restart=0
case ${1:-} in
  --restart) restart=1; shift ;;
  --test-profile)
    # Reuse this profile on subsequent compatibility launches.
    private_dir "$base/compat-config"
    export XDG_CONFIG_HOME="$base/compat-config"
    shift ;;
esac
lock="${XDG_CONFIG_HOME:-$HOME/.config}/xuanji-offline/SingletonLock"
host=$(uname -n)
target=$(readlink -- "$lock" 2>/dev/null || true)
owner=${target##*-}
owns_lock() {
  [[ $owner =~ ^[1-9][0-9]*$ && -O /proc/$owner && -L $lock ]] || return 1
  [[ $(readlink -- "$lock") == "$host-$owner" ]] || return 1
  [[ /proc/$owner/exe -ef ./XuanjiOffline ||
     /proc/$owner/exe -ef $base/2026.12.11-70215718e77c/XuanjiOffline ||
     /proc/$owner/exe -ef $base/2026.12.11-219f86e86ba2/XuanjiOffline ||
     /proc/$owner/exe -ef $base/2026.12.11-4b5d714047c0/XuanjiOffline ]]
}
confirm_restart() {
  local message='璇玑已在运行。退出会中断正在执行的任务。请先保存工作，确认退出并重新启动吗？'
  if [[ -t 0 ]]; then
    printf '%s [y/N] ' "$message"
    read -r reply && [[ $reply == [yY] ]]
  elif command -v zenity >/dev/null; then
    zenity --question --no-markup --default-cancel --text="$message"
  elif command -v kdialog >/dev/null; then
    kdialog --yesno "$message" --defaultno
  else
    fail '请先从托盘退出已运行的璇玑，再启动新版。'
  fi
}
# A normal second click should focus the running copy. Request a graceful
# shutdown only for a verified previous build or an explicit restart.
if owns_lock && [[ $restart == 1 || ! /proc/$owner/exe -ef ./XuanjiOffline ]]; then
  confirm_restart || exit 0
  if owns_lock; then
    kill -TERM "$owner" || fail '无法请求璇玑退出，请先从托盘退出。'
    for ((i=0; i<18; i++)); do
      [[ -e /proc/$owner/exe ]] || break
      sleep 1
    done
    [[ ! -e /proc/$owner/exe ]] || fail '璇玑仍在运行，请先退出后重试。'
  fi
fi
# The 2026.12.11 offline build creates ~/xuanji/project but can still
# request ~/lobsterai/project for a new task. Never redirect an existing path.
ensure_workspace() {
  local legacy="$HOME/lobsterai" current="$HOME/xuanji"
  [[ ! -e $legacy/project && ! -L $legacy/project ]] || return 0
  local path
  for path in "$current" "$current/project" "$legacy"; do
    if [[ ! -e $path && ! -L $path ]]; then mkdir -m 700 -- "$path" || return 1; fi
    [[ -d $path && ! -L $path && -O $path && -w $path && -x $path ]] || return 1
  done
  ln -sT -- "$current/project" "$legacy/project" || [[ $legacy/project -ef $current/project ]]
}
if [[ ! -t 2 && ! -L $lock ]]; then
  mkdir -p -- "$base"
  if [[ ! -L $base/startup.log ]]; then exec >"$base/startup.log" 2>&1; fi
fi
ensure_workspace || echo '[Kylin] Could not link the legacy task directory. Existing paths were preserved.' >&2
# Use Chromium's unprivileged user namespace sandbox. No setuid helper is installed.
exec ./XuanjiOffline --disable-setuid-sandbox --disable-gpu --disable-background-networking --enable-logging=stderr "$@"
