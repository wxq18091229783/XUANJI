#!/usr/bin/env bash
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
set -eu
umask 077
mode=${1:---start}
case $mode in
  --start|--report|--shm|--restart|--test-profile) ;;
  *) echo '用法：bash Xuanji-Kylin-Start.sh [--report | --restart | --test-profile | --shm]' >&2; exit 2 ;;
esac
[[ $EUID -ne 0 ]] || { echo '请用安装时的普通桌面用户运行，不要使用 sudo。' >&2; exit 1; }
data="${XDG_DATA_HOME:-$HOME/.local/share}"
base="$data/xuanji-offline"
profile="${XDG_CONFIG_HOME:-$HOME/.config}/xuanji-offline"
logs="$profile/logs"
old=2026.12.11-70215718e77c
r3=2026.12.11-219f86e86ba2
report=$(mktemp "$HOME/xuanji-boot-XXXXXXXX.log")
printf '本次诊断记录保存在 %s\n' "$report"
exec > >(tee -a "$report") 2>&1

# Limit the output to startup signals. Never copy configuration, cookies or chat history.
signals='process gone|reason:|exitCode:|failed to load|failed to start loading|load watchdog|window still not loaded|window not ready|ready-to-show|first store:get IPC|renderer has not painted|deferred activation|second-instance event|initApp:|OfflineModel|uncaught exception|unhandled rejection|error:|fatal:|\[error\]|SIG(SEGV|ILL|BUS|ABRT|TRAP)|not found|out of memory|cannot open shared object|illegal instruction|segmentation fault|bus error|preload script|uncaught (type|reference|syntax)error|creating shared memory|unable to access|skipped unsafe root|permission denied'
signals+='|process exiting with code|single.instance|process.singleton|Singleton(Lock|Socket|Cookie)|Received SIG|running cleanup before exit|AppQuit|userData path updated|startup error|window-all-closed|ready URL received'
filter() {
  LC_ALL=C grep --line-buffered -aiE "$signals" |
    sed -u -E 's@https?://[^[:space:]]+@<URL>@g; s@/home/[^/[:space:]]+@~@g; s@(Bearer |[Tt]oken[=: ]+|[Kk]ey[=: ]+)[^[:space:]]+@\1<hidden>@g; s@^(.{450}).+@\1...@'
}
read_log() {
  [[ -r $1 ]] || return 0
  printf '\n--- %s ---\n' "$(basename -- "$1")"
  tail -n 3000 -- "$1" | filter | tail -n 50
}
printf '检查时间 %s，系统 %s，页面大小 %s，图形会话 %s\n' "$(date '+%F %T')" "$(uname -mr)" "$(getconf PAGESIZE)" "${XDG_SESSION_TYPE:-未知}"
grep -E '^(MemAvailable|SwapFree):' /proc/meminfo || true
for path in /tmp /dev/shm; do
  if [[ ! -d $path ]]; then printf '%s 在终端中不可见。\n' "$path"; continue; fi
  stat -Lc '%n 权限 %a' "$path"
  df -Pk "$path" | tail -n 1
  if testfile=$(mktemp "$path/.xuanji-test.XXXXXXXX" 2>/dev/null); then
    rm -- "$testfile"
    printf '%s 在当前终端可创建临时文件。\n' "$path"
  else
    printf '%s 在当前终端无法创建临时文件。\n' "$path"
  fi
done
# r2 and the in-place fix share a directory. Identify them by content.
dir=''
fixed=a30489152ce592e1ab2a632a2ea10bcee01498e84f5beb398027c576d260600c
selected=''
for candidate in "$base/$r3" "$base/$old" "$HOME/Xuanji-Offline"; do
  [[ -f $candidate/start.sh && -s $candidate/resources/app.asar ]] || continue
  if [[ $candidate == "$HOME/Xuanji-Offline" && ( $candidate -ef $base/$r3 || $candidate -ef $base/$old ) ]]; then continue; fi
  digest=$(sha256sum <"$candidate/resources/app.asar" | cut -d' ' -f1)
  case $digest in
    "$fixed") version='已含 R3 窗口修复' ;;
    7d85cd214cb9a08796071c09580eeed83f7135b1cd435ff82bbb7c1dbabbac77) version='原版或 R2，未含窗口修复' ;;
    *) version='无法确认版本' ;;
  esac
  printf '安装目录 %s，%s，SHA256 前缀 %s\n' "${candidate##*/}" "$version" "${digest:0:12}"
  if [[ -x $candidate/XuanjiOffline && ( -z $dir || ( $selected != "$fixed" && $digest == "$fixed" ) ) ]]; then
    dir=$candidate
    selected=$digest
  fi
done
if [[ -L $HOME/Xuanji-Offline ]]; then
  target=$(readlink -- "$HOME/Xuanji-Offline" || true)
  printf '主目录链接指向 %s\n' "${target##*/}"
fi
desktop=$(xdg-user-dir DESKTOP 2>/dev/null || true)
for shortcut in "$data/applications" "${desktop:-$HOME/桌面}" "$HOME/Desktop"; do
  entry="$shortcut/xuanji-offline.desktop"
  [[ -f $entry ]] || continue
  launcher=$(grep -m1 '^Exec=' "$entry" || true)
  case $launcher in
    *"/$r3/start.sh"*) build=$r3 ;;
    *"/$old/start.sh"*) build=$old ;;
    *) build=未知 ;;
  esac
  printf '%s 快捷方式指向 %s\n' "${shortcut##*/}" "$build"
done
scan_processes() {
  local item exe pid parent
  pids=()
  for item in /proc/[0-9]*/exe; do
    [[ -O ${item%/exe} ]] || continue
    exe=$(readlink -- "$item" 2>/dev/null) || continue
    [[ $exe == */XuanjiOffline || $exe == */'XuanjiOffline (deleted)' ]] || continue
    pid=${item#/proc/}
    pid=${pid%/exe}
    pids+=("$pid")
    parent=${exe%/*}
    if [[ ${1:-} != quiet ]]; then printf '运行中 PID %s，程序目录 %s\n' "$pid" "${parent##*/}"; fi
  done
}
scan_processes
printf '\n当前用户的璇玑离线版进程数（含子进程）为 %s。\n' "${#pids[@]}"
if (( ${#pids[@]} )); then printf '进程号 PID %s\n' "${pids[*]}"; fi
owner=''
if [[ -L $profile/SingletonLock ]]; then
  lock=$(readlink -- "$profile/SingletonLock" || true)
  owner=${lock##*-}
  if [[ $owner =~ ^[1-9][0-9]*$ && ${lock%-*} == "$(uname -n)" ]]; then
    if [[ -d /proc/$owner ]]; then state='存在'; else state='未找到'; fi
    printf '单实例锁记录的本机 PID %s，进程%s。\n' "$owner" "$state"
  else
    owner=''
    echo '存在单实例锁，无法确认是否属于本机。'
  fi
fi
if [[ $mode == --report || ( $mode != --restart && ${#pids[@]} -gt 0 ) ]]; then
  echo '以下是历史日志节选。'
  latest=''
  for file in "$logs"/main-*.log; do
    if [[ -f $file && ( -z $latest || $file -nt $latest ) ]]; then latest=$file; fi
  done
  if [[ -n $latest ]]; then read_log "$latest"; else echo '未找到主进程日志。'; fi
  read_log "$base/startup.log"
  read_log "$HOME/xuanji-debug.log"
  read_log "$HOME/xuanji-retry.log"
  latest=''
  for file in "$HOME"/xuanji-r3-*.log; do
    if [[ -f $file && ( -z $latest || $file -nt $latest ) ]]; then latest=$file; fi
  done
  if [[ -n $latest ]]; then read_log "$latest"; fi
fi
if [[ $mode == --report ]]; then
  echo '本次没有重新启动璇玑。分享日志前请检查是否有敏感信息。'
  exit 0
fi
[[ -n ${DISPLAY:-}${WAYLAND_DISPLAY:-} ]] || { echo '请从图形桌面打开终端。'; exit 1; }
[[ -n $dir && -x $dir/XuanjiOffline && -r $dir/start.sh && -s $dir/resources/app.asar ]] || {
  echo '未找到已安装的璇玑程序，请先运行定位工具。'; exit 1;
}
if [[ ( $mode == --restart || $mode == --test-profile ) && $selected != "$fixed" ]]; then
  echo '未找到校验通过的 R3 程序或已修复的原版，未关闭进程。'; exit 1
fi
# Only the verified local lock holder can be asked to exit. Never signal
# matching process names in bulk, force a kill or remove Chromium lock files.
owns_lock() {
  [[ -n $owner && -O /proc/$owner && -L $profile/SingletonLock ]] || return 1
  [[ $(readlink -- "$profile/SingletonLock") == "$(uname -n)-$owner" ]] || return 1
  [[ /proc/$owner/exe -ef $base/$r3/XuanjiOffline || /proc/$owner/exe -ef $base/$old/XuanjiOffline ]]
}
if [[ $mode == --restart && ${#pids[@]} -gt 0 ]] && owns_lock; then
  echo '请先保存工作。退出当前璇玑会中断运行中的任务。'
  printf '输入 y 并回车，请求璇玑主进程 %s 退出后启动 R3。其他输入取消。\n' "$owner"
  if ! read -r reply || [[ $reply != [yY] ]]; then echo '已取消，未关闭进程。'; exit 1; fi
  if owns_lock; then
    kill -TERM "$owner" || { echo '无法请求主进程退出，已停止。'; exit 1; }
  fi
  for ((i=0; i<18; i++)); do
    sleep 1
    scan_processes quiet
    if (( ${#pids[@]} == 0 )); then break; fi
  done
fi
if (( ${#pids[@]} )); then
  echo '检测到璇玑仍在运行，本次未启动。请完全退出璇玑，包括托盘进程，再运行此脚本。'
  echo '如果找不到托盘图标，请保存工作后重启电脑，登录后先运行此脚本，不要先点璇玑图标。'
  exit 1
fi
printf '\n--- 本次临时目录兼容启动，程序目录 %s ---\n' "${dir##*/}"
if [[ $mode == --shm ]]; then
  [[ -d /dev/shm && -w /dev/shm && -x /dev/shm ]] || { echo '无法使用 /dev/shm。'; exit 1; }
  tmp="/dev/shm/xuanji-$EUID"
else
  tmp="$HOME/.cache/xuanji-tmp"
fi
if [[ ! -e $tmp && ! -L $tmp ]]; then mkdir -m 700 -p -- "$tmp"; fi
[[ -d $tmp && -O $tmp && ! -L $tmp && $(stat -c %a -- "$tmp") == 700 ]] || {
  echo '专用临时目录必须由当前用户拥有，权限为 700，且不能是符号链接。已保留原路径。'; exit 1;
}
testfile=$(mktemp "$tmp/.xuanji-test.XXXXXXXX")
rm -- "$testfile"
export TMPDIR="$tmp" TMP="$tmp" TEMP="$tmp"
printf '临时目录 %s\n' "${tmp/#"$HOME"/\~}"
cd -- "$dir"
bash ./start.sh --check
if [[ $mode == --test-profile ]]; then
  XDG_CONFIG_HOME=$(mktemp -d "$HOME/.cache/xuanji-test-profile.XXXXXXXX")
  export XDG_CONFIG_HOME
  printf '本次使用独立测试配置 %s，不加载原来的设置和聊天记录。\n' "${XDG_CONFIG_HOME##*/}"
fi
bash ./start.sh --enable-logging=stderr 2>&1 | filter
status=${PIPESTATUS[0]}
printf '程序退出码 %s\n' "$status"
exit "$status"
