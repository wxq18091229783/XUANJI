#!/usr/bin/env bash
set -eu
umask 077

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

[[ $EUID -ne 0 ]] || fail '请用运行璇玑的普通桌面账号执行，无需 sudo。'
[[ ${HOME:-} == /* && $HOME != / && -d $HOME && -O $HOME ]] ||
  fail '无法确认当前用户的主目录，已停止。'
current="$HOME/xuanji/project"
legacy="$HOME/lobsterai/project"

if [[ ${1:-} == --install ]]; then
  for path in "$HOME/xuanji" "$current"; do
    if [[ ! -e $path && ! -L $path ]]; then mkdir -m 700 -- "$path"; fi
    [[ -d $path && ! -L $path && -O $path && -w $path && -x $path ]] ||
      fail "请检查工作区目录的类型和权限，已保留 $path 。"
  done
fi

# Keep a working legacy directory intact. Never replace a file, a link, or an existing folder.
if [[ -d $legacy && -r $legacy && -w $legacy && -x $legacy ]]; then
  printf '已有任务工作目录可用，已保留。\n'
  exit 0
fi
[[ ! -e $legacy && ! -L $legacy ]] ||
  fail "旧工作目录已被占用或不可访问，已保留原路径。请在璇玑中手动选择 $current 。"
[[ -d $current && -O $current && -r $current && -w $current && -x $current ]] ||
  fail "找不到可读写的璇玑工作区 $current ，请先启动璇玑并确认目录。"
parent="$HOME/lobsterai"
if [[ ! -e $parent && ! -L $parent ]]; then
  mkdir -m 700 -- "$parent"
fi
[[ -d $parent && ! -L $parent && -O $parent && -w $parent && -x $parent ]] ||
  fail "旧版目录的类型、所有者或权限不符，未写入。请在界面中选择 $current 。"
ln -sT -- "$current" "$legacy" || fail '无法创建兼容链接，请在璇玑中直接选择已有的工作区。'
[[ $legacy -ef $current ]] || fail '未能验证工作目录，请在界面中手动选择。'
printf '已修复新建任务的默认目录。\n%s → %s\n' "$legacy" "$current"
if [[ ${1:-} != --install ]]; then
  printf '请回到璇玑重新新建任务。文件仍在原工作区，无需重装。\n'
fi
