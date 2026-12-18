#!/usr/bin/env bash
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
set -euo pipefail
umask 077
version='@VERSION@'
expected='@SHA256@'
sidecar='@SIDECAR@'
fail() {
  printf '璇玑离线版\n%s\n' "$1" >&2
  if [[ -n ${DISPLAY:-}${WAYLAND_DISPLAY:-} ]] && command -v zenity >/dev/null; then zenity --error --no-markup --text="$1" || true; fi
  exit 1
}
data=${XDG_DATA_HOME:-$HOME/.local/share}
base="$data/xuanji-offline"
build="$version-${expected:0:12}"
appdir="$base/$build"
visible="$HOME/Xuanji-Offline"
archive=$(readlink -f -- "$0")
default_mode=install
if [[ -n $sidecar ]]; then
  archive="$(dirname -- "$archive")/$sidecar"
  default_mode=--locate
fi
mode=${1:-$default_mode}
case "$mode" in
  install|--no-start|--check|--extract|--locate|--repair) ;;
  *) fail '支持 --locate 定位、--repair 修复、--check 校验、--no-start 仅安装、--extract 仅解压。' ;;
esac
if [[ $mode != --check && $mode != --extract ]]; then
  [[ $EUID -ne 0 ]] || fail '请使用普通桌面用户运行，无需 sudo。'
fi
executables=(XuanjiOffline chrome_crashpad_handler chrome-sandbox start.sh resources/offline/llama-server
  resources/app.asar.unpacked/dsh-runtime/node_modules/@vscode/ripgrep-linux-arm64/bin/rg)
required=("${executables[@]}" resources/app.asar resources/offline/model.gguf
  resources/app.asar.unpacked/node_modules/better-sqlite3/prebuilds/linux-arm64.node)
complete() {
  local dir=$1 rel
  for rel in "${required[@]}"; do
    [[ -f $dir/$rel && -s $dir/$rel && -r $dir/$rel ]] || return 1
  done
  for rel in "${executables[@]}"; do
    [[ -x $dir/$rel ]] || return 1
  done
}
show_location() {
  printf '实际程序目录：%s\n启动文件：%s/start.sh\n' "$appdir" "$appdir"
  # Only advance links created by known predecessors. A removed
  # old version can leave a dangling link that still needs to be updated.
  if [[ $mode != --locate && -L $visible ]] && grep -Fq -- '--restart)' "$appdir/start.sh"; then
    case "$(readlink -- "$visible")" in
      "$base/2026.12.11-70215718e77c"|"$base/2026.12.11-219f86e86ba2"|"$base/2026.12.11-4b5d714047c0")
        ln -sTf -- "$appdir" "$visible" || printf '请使用上方的实际程序目录。\n' >&2 ;;
    esac
  fi
  # Never replace a user's existing file, directory or unrelated symlink.
  if [[ $visible -ef $appdir ]] || ln -sT -- "$appdir" "$visible" 2>/dev/null; then
    printf '主目录入口：%s\n' "$visible"
  else
    printf '未创建主目录入口，已保留原有路径 %s。\n' "$visible" >&2
  fi
}
if [[ $mode == --locate ]]; then
  for candidate in "$appdir" "$HOME/.local/share/xuanji-offline/$build" "$visible" \
                   "$(dirname -- "$archive")/Xuanji-$version-arm64" "$PWD/Xuanji-$version-arm64"; do
    if complete "$candidate"; then
      appdir=$(readlink -f -- "$candidate")
      show_location
      if [[ -n ${DISPLAY:-}${WAYLAND_DISPLAY:-} ]]; then
        if command -v xdg-open >/dev/null && xdg-open "$appdir" 2>/dev/null; then exit 0; fi
        if command -v gio >/dev/null && gio open "$appdir" 2>/dev/null; then exit 0; fi
        if command -v zenity >/dev/null; then zenity --info --no-markup --text="程序目录：$appdir" || true; fi
      fi
      exit 0
    fi
  done
  fail "当前用户未找到完整的璇玑离线版。检查目录：$appdir 。请将定位脚本与原安装包放在一起，退出璇玑后执行 bash \"$0\" --repair"
fi
if [[ $mode == install || $mode == --no-start || $mode == --repair ]]; then
  case $(uname -m) in aarch64|arm64) ;; *) fail '本包用于 ARM64 麒麟桌面系统。请确认 uname -m 输出为 aarch64。' ;; esac
fi
[[ -f $archive && -r $archive ]] || fail "请将原安装包放在脚本旁边：$archive"
archive_line=$(awk '/^__XUANJI_ARCHIVE__$/ { print NR + 1; exit }' "$archive")
[[ -n $archive_line ]] || fail '安装文件不完整，请重新复制。'
payload() { tail -n "+$archive_line" -- "$archive"; }
printf '正在校验璇玑离线版 %s…\n' "$version"
actual=$(payload | sha256sum)
[[ ${actual%% *} == "$expected" ]] || fail '校验失败，请重新复制完整的安装文件。'
if [[ $mode == --check ]]; then printf '校验通过。\n'; exit 0; fi
if [[ $mode == --extract ]]; then base=$PWD; fi
mkdir -p -- "$base"
space=$(df -Pk -- "$base" | awk 'END {print $4}')
(( space >= 2600000 )) || fail '安装位置空间不足，请至少预留 3 GB。'
tmp=$(mktemp -d "$base/.xuanji.XXXXXXXX")
backup=''
state=''
cleanup() {
  if [[ -n $backup && -d $backup/original && ! -e $appdir && ! -L $appdir ]]; then
    mv -T -- "$backup/original" "$appdir" || printf '请检查备份目录 %s/original\n' "$backup" >&2
  fi
  if [[ -n ${tmp:-} && $tmp == "$base"/.xuanji.* ]]; then rm -rf -- "$tmp"; fi
  if [[ -n ${state:-} && $state == "$base"/.setup.* ]]; then rm -rf -- "$state"; fi
}
trap cleanup EXIT
printf '正在解压程序和本地模型…\n'
payload | tar -xzf - --no-same-owner -C "$tmp" || fail '解压失败，请检查可用空间。'
for rel in "${executables[@]}"; do chmod 755 "$tmp/$rel" || fail "无法设置执行权限：$rel"; done
complete "$tmp" || fail '解压后的程序文件不完整，或所在分区不允许执行。'
if [[ $mode == --extract ]]; then
  dest="$base/Xuanji-$version-arm64"
  [[ ! -e $dest && ! -L $dest ]] || fail "目录已存在，未覆盖 $dest"
  mv -T -- "$tmp" "$dest"; tmp=''
  printf '已解压到 %s，可运行其中的 start.sh。\n' "$dest"
  exit 0
fi
"$tmp/start.sh" --check || fail '系统依赖检查未通过，请查看终端中的缺失库或版本提示。'
exec 9< "$base"
flock -n 9 || fail '正在安装或卸载璇玑，请稍后重试。'
state=$(mktemp -d "$base/.setup.XXXXXXXX")
# Record the package, not the destination. Reinstalling over R4 must not claim user files.
(cd "$tmp" && find -P . -mindepth 1 -printf '%P\0' | LC_ALL=C sort -z) >"$state/files"
touch "$tmp/.xuanji-installed"
if [[ -e $appdir || -L $appdir ]]; then
  [[ -d $appdir && ! -L $appdir ]] || fail "安装目录冲突，已保留 $appdir"
  if [[ ! -f $appdir/.xuanji-installed || -L $appdir/.xuanji-installed ]]; then
    [[ $mode == --repair && -r $appdir && -z $(ls -A -- "$appdir") ]] || fail "安装目录冲突，已保留 $appdir"
  fi
  # The marker establishes ownership, not completeness. Keep broken versions
  # for recovery outside the */start.sh search used by the expert launcher.
  if ! complete "$appdir" || [[ $mode == --repair ]]; then
    backup=$(mktemp -d "$base/.backup.XXXXXXXX")
    mv -T -- "$appdir" "$backup/original" || fail '无法备份原程序目录，请退出璇玑再重试。'
    printf '原程序已保留在 %s/original\n' "$backup"
  fi
fi
if [[ ! -e $appdir ]]; then
  mv -T -- "$tmp" "$appdir" || fail '无法写入程序目录，请检查目录权限。'
  tmp=''
fi
complete "$appdir" || fail "无法在最终安装目录确认程序文件：$appdir"
if ! bash -s -- --install <<'XUANJI_WORKSPACE'
@WORKSPACE@
XUANJI_WORKSPACE
then
  printf '已保留现有路径。请在新建任务时选择可用的工作目录。\n' >&2
fi
mkdir -p "$data/applications"
desktop=$(xdg-user-dir DESKTOP 2>/dev/null || true)
if [[ -z $desktop ]]; then desktop=$HOME/桌面; [[ -d $desktop ]] || desktop=$HOME/Desktop; fi
if [[ ! -d $desktop || $desktop -ef $HOME ]]; then desktop=''; fi
root=$(readlink -f -- "$appdir")
menu=$(readlink -f -- "$data/applications")
if [[ -n $desktop ]]; then desktop=$(readlink -f -- "$desktop"); fi
if [[ -e $appdir/uninstall.sh || -L $appdir/uninstall.sh || -e $appdir/.xuanji-files || -L $appdir/.xuanji-files ]]; then
  [[ -f $appdir/uninstall.sh && ! -L $appdir/uninstall.sh && ! -L $appdir/.xuanji-files ]] &&
    grep -Fxq '# Xuanji offline uninstaller' "$appdir/uninstall.sh" ||
    fail '卸载程序路径被其他文件占用，已保留现有文件。'
fi
{
  printf '#!/usr/bin/env bash\n# Xuanji offline uninstaller\n'
  printf 'install_root=%q\ninstalled_build=%q\ninstalled_uid=%q\n' "$root" "$build" "$EUID"
  printf 'installed_menu=%q\ninstalled_desktop=%q\ninstalled_link=%q\n' "$menu" "$desktop" "$visible"
  printf 'installed_config=%q\n' "${XDG_CONFIG_HOME:-$HOME/.config}"
  printf 'manifest_hash=%q\n' "$(sha256sum <"$state/files" | cut -d' ' -f1)"
  cat <<'XUANJI_UNINSTALL'
@UNINSTALLER@
XUANJI_UNINSTALL
} >"$state/uninstall.sh"
chmod 700 "$state/uninstall.sh"
mv -Tf -- "$state/files" "$appdir/.xuanji-files"
mv -Tf -- "$state/uninstall.sh" "$appdir/uninstall.sh"
entry="$state/xuanji-offline.desktop"
launcher=$(printf '%s' "$appdir/start.sh" | sed 's/[\\"`$]/\\&/g;s/%/%%/g')
cat >"$entry" <<DESKTOP
[Desktop Entry]
Type=Application
Name=璇玑离线版
Name[en]=Xuanji Offline
X-Xuanji-Install=$root
Exec="$launcher"
Icon=$appdir/resources/app-icon/512x512.png
Terminal=false
Categories=Office;Utility;
DESKTOP
if grep -Fq -- '--restart)' "$appdir/start.sh"; then
  cat >>"$entry" <<DESKTOP
Actions=Restart;Compatibility;

[Desktop Action Restart]
Name=重新启动璇玑
Name[en]=Restart Xuanji
Exec="$launcher" --restart

[Desktop Action Compatibility]
Name=使用独立配置启动
Name[en]=Launch with separate settings
Exec="$launcher" --test-profile
DESKTOP
fi
terminal=true
if command -v zenity >/dev/null || command -v kdialog >/dev/null || command -v xmessage >/dev/null; then terminal=false; fi
cat >"$state/xuanji-offline-uninstall.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=卸载璇玑离线版
Name[en]=Uninstall Xuanji Offline
Comment=移除桌面程序和本地模型，保留聊天记录、设置及项目文件
X-Xuanji-Install=$root
Exec="${launcher%/start.sh}/uninstall.sh"
Icon=edit-delete
Terminal=$terminal
Categories=Utility;
DESKTOP
install_shortcut() {
  local file=$1 dest=$2
  if [[ -L $dest || -e $dest ]] && ! {
    [[ -f $dest && ! -L $dest && -O $dest ]] &&
      { grep -Fq 'X-Xuanji-Install=' "$dest" ||
        { [[ $file == xuanji-offline.desktop ]] && grep -Fxq 'Name=璇玑离线版' "$dest"; }; }
  }; then
    printf '快捷方式路径已被占用，保留 %s\n' "$dest" >&2
    return 0
  fi
  install -m 755 -T -- "$state/$file" "$dest"
}
for file in xuanji-offline.desktop xuanji-offline-uninstall.desktop; do
  install_shortcut "$file" "$menu/$file"
  if [[ -n $desktop ]]; then
    install_shortcut "$file" "$desktop/$file"
    if [[ ! -L $desktop/$file ]] && cmp -s "$state/$file" "$desktop/$file" && command -v gio >/dev/null; then
      gio set "$desktop/$file" metadata::trusted true 2>/dev/null || true
    fi
  fi
done
exec 9<&-
printf '璇玑离线版安装完成。\n'
printf '可通过应用菜单或桌面的“卸载璇玑离线版”移除程序。\n'
show_location
if [[ $mode == install && -n ${DISPLAY:-}${WAYLAND_DISPLAY:-} ]]; then
  nohup "$appdir/start.sh" </dev/null >"$base/startup.log" 2>&1 &
fi
exit 0
__XUANJI_ARCHIVE__
