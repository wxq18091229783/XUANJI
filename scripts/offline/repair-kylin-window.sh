#!/usr/bin/env bash
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
# Generated for the original 2026.12.11 Kylin payload and its r2 installer.
set -euo pipefail
umask 077
fail() { printf '%s\n' "$*" >&2; exit 1; }
[[ $EUID -ne 0 ]] || fail '请使用安装时的普通桌面用户，不要用 sudo。'
mode=${1:---apply}
case $mode in
  --apply|--no-start|--restore) ;;
  *) fail '用法：bash Xuanji-Kylin-Window-Fix.sh [--restore | --no-start]' ;;
esac
dir="${XDG_DATA_HOME:-$HOME/.local/share}/xuanji-offline/2026.12.11-70215718e77c"
cd -- "$dir" || fail '找不到原版璇玑安装目录。未改动任何文件。'
file=resources/app.asar
backup=resources/app.asar.before-window-fix
original='@ORIGINAL@'
fixed='@FIXED@'
[[ -f $file && -O $file && ! -L $file && -x ./XuanjiOffline && -r ./start.sh ]] ||
  fail '原程序不完整或文件所有者不匹配。未改动任何文件。'
hash() { sha256sum -- "$1" | cut -d' ' -f1; }
check_closed() {
  local item exe
  for item in /proc/[0-9]*/exe; do
    [[ -O ${item%/exe} ]] || continue
    exe=$(readlink -- "$item" 2>/dev/null) || continue
    if [[ $exe == */XuanjiOffline || $exe == */'XuanjiOffline (deleted)' ]]; then
      fail '璇玑仍在运行。请从托盘退出后再执行此脚本。若无托盘图标，请保存工作并重启电脑，先运行此脚本。'
    fi
  done
}
check_closed
exec 9< "$dir"
flock -n 9 || fail '另一个修复程序正在运行。'
echo '正在核对本机离线版程序…'
current=$(hash "$file")
if [[ $mode == --restore ]]; then
  [[ $current != "$original" ]] || { echo '已是原版本。'; exit 0; }
  [[ $current == "$fixed" && -f $backup && ! -L $backup && $(hash "$backup") == "$original" ]] ||
    fail '程序版本或备份校验不匹配。未恢复。'
  check_closed
  mv -Tf -- "$backup" "$file"
  echo '已恢复原版程序。'
  exit 0
fi
if [[ $current == "$original" ]]; then
  if [[ -e $backup || -L $backup ]]; then
    [[ -f $backup && ! -L $backup && $(hash "$backup") == "$original" ]] ||
      fail '备份路径已被其他文件占用。未覆盖。'
  fi
  temp=$(mktemp resources/.window-fix.XXXXXXXX)
  trap 'rm -f -- "$temp"' EXIT
  cp --reflink=auto -- "$file" "$temp"
  # Only edit the temporary copy. Verify the entire file before the atomic rename.
  write_bytes() { printf '%s' "$2" | dd of="$temp" bs=1 seek="$1" conv=notrunc status=none; }
  @WRITES@
  [[ $(hash "$temp") == "$fixed" ]] || fail '修复校验失败。已保留原版。'
  chmod --reference="$file" "$temp"
  check_closed
  [[ -e $backup ]] || ln -- "$file" "$backup"
  [[ $(hash "$backup") == "$original" ]] || fail '备份校验失败。已停止替换。'
  mv -Tf -- "$temp" "$file"
  trap - EXIT
  echo '已更新璇玑的窗口启动参数，原程序已备份。'
elif [[ $current == "$fixed" ]]; then
  echo '本机已应用窗口修复。'
else
  fail '文件与适用的 2026.12.11 离线版不匹配。已停止，未覆盖程序。'
fi
exec 9<&-
if [[ $mode == --no-start || -z ${DISPLAY:-}${WAYLAND_DISPLAY:-} ]]; then
  echo '请从桌面图标启动璇玑。'
  exit 0
fi
log=$(mktemp "$HOME/xuanji-r3-XXXXXXXX.log")
printf '正在启动。此次日志路径为 %s\n' "$log"
nohup bash ./start.sh --enable-logging=stderr </dev/null >"$log" 2>&1 &
pid=$!
for ((i=0; i<35; i++)); do
  if grep -qiE 'render process gone|FATAL:|window not ready after|failed to start loading the packaged renderer' "$log"; then
    fail '检测到界面启动错误。请查看上方的新日志。'
  fi
  if grep -Fq 'first store:get IPC received from renderer' "$log"; then
    echo '界面进程已响应。请确认窗口显示正常，以后可直接使用桌面图标。'
    exit 0
  fi
  kill -0 "$pid" 2>/dev/null || fail '启动进程已退出。请查看上方的新日志。'
  sleep 1
done
echo '暂未收到界面响应，请查看窗口和上方的新日志。'
