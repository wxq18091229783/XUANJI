#!/usr/bin/env bash
set -euo pipefail
umask 077
payload() { tail -n "+$line" -- "$0"; }
line=$(awk '/^__EXPERT_ARCHIVE__$/ { print NR + 1; exit }' "$0")
expected='@SHA256@'
printf '正在校验专家依赖包…\n'
actual=$(payload | sha256sum)
[[ ${actual%% *} == "$expected" ]] || { echo '校验失败，请重新复制完整的文件。' >&2; exit 1; }
if [[ ${1:-} == --check ]]; then echo '校验通过。'; exit 0; fi
if [[ $(uname -m) != aarch64 || $EUID == 0 ]]; then echo '请以 ARM64 桌面普通用户身份安装。' >&2; exit 1; fi
base="${XDG_CONFIG_HOME:-$HOME/.config}/xuanji-offline/runtimes"
dir="$base/@VERSION@"
mkdir -p -- "$dir"
if [[ ! -e $dir/activated ]]; then
  payload | tar -xzf - --no-same-owner -C "$dir"
fi
"$dir/python/bin/python3" -I "$dir/activate.py" "$@"
echo '安装完成。使用“璇玑离线版（专家环境）”启动，选择 Agent 工具模式。'
exit 0
__EXPERT_ARCHIVE__
