#!/usr/bin/env bash
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
set -euo pipefail
umask 077
version='@VERSION@'
expected='@SHA256@'
fail() {
  printf '璇玑离线版安装失败\n%s\n' "$1" >&2
  if [[ -n ${DISPLAY:-} ]] && command -v zenity >/dev/null; then zenity --error --text="$1" || true; fi
  exit 1
}
mode=${1:-install}
case "$mode" in
  install|--no-start|--check|--extract) ;;
  *) fail '支持 --check 校验、--no-start 仅安装、--extract 仅解压。' ;;
esac
if [[ $mode == install || $mode == --no-start ]]; then
  case $(uname -m) in aarch64|arm64) ;; *) fail '本包用于 ARM64 麒麟桌面系统。请确认 uname -m 输出为 aarch64。' ;; esac
  [[ $EUID -ne 0 ]] || fail '请使用普通桌面用户运行，无需 sudo。'
fi
archive_line=$(awk '/^__XUANJI_ARCHIVE__$/ { print NR + 1; exit }' "$0")
[[ -n $archive_line ]] || fail '安装文件不完整，请重新复制。'
payload() { tail -n "+$archive_line" -- "$0"; }
printf '正在校验璇玑离线版 %s…\n' "$version"
actual=$(payload | sha256sum)
[[ ${actual%% *} == "$expected" ]] || fail '校验失败，请重新复制完整的安装文件。'
if [[ $mode == --check ]]; then printf '校验通过。\n'; exit 0; fi
data=${XDG_DATA_HOME:-$HOME/.local/share}
base="$data/xuanji-offline"
if [[ $mode == --extract ]]; then base=$PWD; fi
mkdir -p -- "$base"
space=$(df -Pk -- "$base" | awk 'END {print $4}')
(( space >= 2600000 )) || fail '安装位置空间不足，请至少预留 3 GB。'
tmp=$(mktemp -d "$base/.xuanji.XXXXXXXX")
trap 'if [[ -n ${tmp:-} && $tmp == "$base"/.xuanji.* ]]; then rm -rf -- "$tmp"; fi' EXIT
printf '正在解压程序和本地模型…\n'
payload | tar -xzf - --no-same-owner -C "$tmp" || fail '解压失败，请检查可用空间。'
[[ -s $tmp/resources/app.asar && -s $tmp/resources/offline/model.gguf ]] || fail '安装文件缺失。'
chmod 755 "$tmp"/{XuanjiOffline,chrome_crashpad_handler,chrome-sandbox,start.sh,resources/offline/llama-server,resources/app.asar.unpacked/dsh-runtime/node_modules/@vscode/ripgrep-linux-arm64/bin/rg}
if [[ $mode == --extract ]]; then
  dest="$base/Xuanji-$version-arm64"
  [[ ! -e $dest ]] || fail "目录已存在，未覆盖 $dest"
  mv -T -- "$tmp" "$dest"; tmp=''
  printf '已解压到 %s，可运行其中的 start.sh。\n' "$dest"
  exit 0
fi
"$tmp/start.sh" --check || fail '系统依赖检查未通过，请查看终端中的缺失库或版本提示。'
appdir="$base/$version-${expected:0:12}"
if [[ -e $appdir ]]; then
  [[ -f $appdir/.xuanji-installed && ! -L $appdir ]] || fail "安装目录冲突，已保留 $appdir"
else
  touch "$tmp/.xuanji-installed"
  mv -T -- "$tmp" "$appdir"; tmp=''
fi
mkdir -p "$data/applications"
entry="$data/applications/xuanji-offline.desktop"
launcher=$(printf '%s' "$appdir/start.sh" | sed 's/[\\"`$]/\\&/g;s/%/%%/g')
cat >"$entry" <<DESKTOP
[Desktop Entry]
Type=Application
Name=璇玑离线版
Name[en]=Xuanji Offline
Exec="$launcher"
Icon=$appdir/resources/app-icon/512x512.png
Terminal=false
Categories=Office;Utility;
DESKTOP
chmod 755 "$entry"
desktop=$(xdg-user-dir DESKTOP 2>/dev/null || true)
if [[ -z $desktop ]]; then desktop=$HOME/桌面; [[ -d $desktop ]] || desktop=$HOME/Desktop; fi
if [[ -d $desktop && $desktop != "$HOME" ]]; then
  cp -- "$entry" "$desktop/xuanji-offline.desktop" || true
  chmod 755 "$desktop/xuanji-offline.desktop" || true
  if command -v gio >/dev/null; then gio set "$desktop/xuanji-offline.desktop" metadata::trusted true 2>/dev/null || true; fi
fi
printf '璇玑离线版安装完成。程序位于 %s\n' "$appdir"
if [[ $mode == install && -n ${DISPLAY:-}${WAYLAND_DISPLAY:-} ]]; then
  nohup "$appdir/start.sh" </dev/null >"$base/startup.log" 2>&1 &
fi
exit 0
__XUANJI_ARCHIVE__
