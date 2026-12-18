#!/usr/bin/env bash
# The installer prepends the exact installation path, build, desktop and manifest digest.
set -euo pipefail
umask 077
title='卸载璇玑离线版'
notify() {
  printf '%s\n' "$1"
  if [[ -n ${DISPLAY:-}${WAYLAND_DISPLAY:-} ]]; then
    if command -v zenity >/dev/null; then
      zenity --info --no-markup --title="$title" --text="$1" || true
    elif command -v kdialog >/dev/null; then
      kdialog --title "$title" --msgbox "$1" || true
    elif command -v xmessage >/dev/null; then
      xmessage -center "$1" || true
    fi
  fi
}
fail() { notify "$1"; exit 1; }
confirm() {
  local text='确定卸载璇玑离线版吗？程序将关闭并移除本版本的应用、本地模型和快捷方式。聊天记录、设置和工作区文件会保留。请先保存进行中的任务。'
  if [[ -n ${DISPLAY:-}${WAYLAND_DISPLAY:-} ]]; then
    if command -v zenity >/dev/null; then
      zenity --question --no-markup --title="$title" --text="$text" --default-cancel --ok-label='卸载' --cancel-label='取消'
      return
    elif command -v kdialog >/dev/null; then
      kdialog --title "$title" --yesno "$text" --defaultno
      return
    elif command -v xmessage >/dev/null; then
      xmessage -center -buttons '卸载:0,取消:1' -default '取消' "$text"
      return
    fi
  fi
  printf '%s [y/N] ' "$text"
  read -r answer && [[ $answer == [yY] ]]
}

[[ $EUID -ne 0 && $EUID == "$installed_uid" ]] || fail '请使用安装璇玑的普通桌面账号卸载。'
self=$(readlink -f -- "$0")
[[ $install_root == /*/xuanji-offline/"$installed_build" && $self == "$install_root/uninstall.sh" &&
   -d $install_root && -O $install_root && ! -L $install_root && -O $self ]] || fail '安装路径不匹配，未执行卸载。'
cd -- "$install_root"
base=${install_root%/*}
exec 9< "$base"
flock -n 9 || fail '正在安装或卸载璇玑，请稍后重试。'
verify() {
  [[ -f .xuanji-installed && ! -L .xuanji-installed && -O .xuanji-installed &&
     -f .xuanji-files && ! -L .xuanji-files && -O .xuanji-files &&
     $(sha256sum -- .xuanji-files) == "$manifest_hash  .xuanji-files" ]] ||
    fail '安装标记或文件清单校验失败，请用原安装包重新安装后再卸载。'
}
verify
confirm || exit 0

# Signal only this installation's verified Electron primary process. Other builds and
# applications, including processes named in a stale lock, are never terminated.
for cfg in "$installed_config" "$base/compat-config"; do
  lock="$cfg/xuanji-offline/SingletonLock"
  target=$(readlink -- "$lock" 2>/dev/null || true)
  pid=${target##*-}
  if [[ $pid =~ ^[1-9][0-9]*$ && $target == "$(uname -n)-$pid" && -O /proc/$pid &&
        /proc/$pid/exe -ef ./XuanjiOffline && $(readlink -- "$lock") == "$target" ]]; then
    kill -TERM "$pid" 2>/dev/null || true
  fi
done
in_use() {
  local exe
  for exe in /proc/[0-9]*/exe; do
    [[ -O ${exe%/exe} ]] || continue
    if [[ $exe -ef ./XuanjiOffline || $exe -ef ./resources/offline/llama-server ]]; then return 0; fi
  done
  return 1
}
for ((i=0; i<15; i++)); do
  if ! in_use; then break; fi
  sleep 1
done
if in_use; then fail '璇玑尚未退出。请从系统托盘退出后再卸载，未强制结束进程。'; fi
verify

# Only intersect the clean package inventory with entries physically under this
# installation. A replaced symlink is unlinked without walking its destination.
remove_payload() (
  export LC_ALL=C
  find -P . -xdev -mindepth 1 ! -type d -printf '%P\0' | sort -z |
    comm -z -12 .xuanji-files - | xargs -0 -r rm -f --
  find -P . -xdev -mindepth 1 -type d -printf '%P\0' | sort -z |
    comm -z -12 .xuanji-files - | sort -zr | xargs -0 -r rmdir --ignore-fail-on-non-empty --
)
remove_payload
for folder in "$installed_menu" "$installed_desktop"; do
  [[ -n $folder ]] || continue
  for file in xuanji-offline.desktop xuanji-offline-uninstall.desktop; do
    shortcut="$folder/$file"
    if [[ -f $shortcut && ! -L $shortcut && -O $shortcut ]] &&
        grep -Fxq "X-Xuanji-Install=$install_root" "$shortcut"; then
      rm -- "$shortcut"
    fi
  done
done
if [[ -L $installed_link && $installed_link -ef . ]]; then unlink -- "$installed_link"; fi
rm -- .xuanji-installed .xuanji-files uninstall.sh
cd -- "$base"
rmdir --ignore-fail-on-non-empty -- "$install_root"
notify '璇玑离线版已卸载。聊天记录、设置和项目文件已保留。'
