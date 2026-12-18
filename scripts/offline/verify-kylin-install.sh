#!/usr/bin/env bash
# Linux filesystem tests. Stub the architecture and native dependency check
# so the installer can also run on an x86 build host without a display.
set -euo pipefail
[[ $EUID -ne 0 ]] || { echo 'Run as a non-root test user.' >&2; exit 1; }
template="$(dirname "$(readlink -f "$0")")/install-kylin.sh"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
export HOME="$work/test home"
export XDG_DATA_HOME="$work/自定义 路径"
export XDG_CONFIG_HOME="$HOME/.config"
unset DISPLAY WAYLAND_DISPLAY
mkdir -p bin "$HOME/桌面" fixture/resources/{offline,app.asar.unpacked/dsh-runtime/node_modules/@vscode/ripgrep-linux-arm64/bin,app.asar.unpacked/node_modules/better-sqlite3/prebuilds}
printf '#!/bin/sh\necho aarch64\n' >bin/uname
printf '#!/bin/sh\necho "$HOME/桌面"\n' >bin/xdg-user-dir
printf '#!/bin/sh\necho "$1" > "$HOME/opened"\n' >bin/xdg-open
printf '#!/bin/sh\nexit 0\n' >bin/ldd
printf '#!/bin/sh\nexit "${DIALOG_RC:-1}"\n' >bin/zenity
chmod +x bin/*
export PATH="$work/bin:$PATH"
cp "$(dirname "$template")/start.sh" fixture/start.sh
for name in XuanjiOffline chrome_crashpad_handler chrome-sandbox resources/{app.asar,offline/llama-server,offline/model.gguf} \
            resources/app.asar.unpacked/dsh-runtime/node_modules/@vscode/ripgrep-linux-arm64/bin/rg \
            resources/app.asar.unpacked/node_modules/better-sqlite3/prebuilds/linux-arm64.node; do
  echo fixture >"fixture/$name"
done
printf '#!/bin/sh\ntest "$1" = --version\n' >fixture/resources/offline/llama-server
cat >fixture/XuanjiOffline <<'LAUNCH'
#!/bin/bash
set -eu
[[ $TMPDIR == "$HOME/.cache/xuanji-tmp" && $TMP == "$TMPDIR" && $TEMP == "$TMPDIR" ]]
[[ $(stat -c %a "$TMPDIR") == 700 ]]
printf '%s\n' "$XDG_CONFIG_HOME" "$@" >"$HOME/launched"
LAUNCH
tar -czf fixture.tar.gz -C fixture .
digest=$(sha256sum fixture.tar.gz | cut -d' ' -f1)
scripts=$(dirname "$template")
sed -e "s/@VERSION@/1.0/g;s/@SHA256@/$digest/g" \
    -e "/^@WORKSPACE@$/r $scripts/repair-kylin-workspace.sh" \
    -e "/^@UNINSTALLER@$/r $scripts/uninstall-kylin.sh" \
    -e '/^@\(WORKSPACE\|UNINSTALLER\)@$/d' "$template" | tr -d '\r' >header
sed 's/@SIDECAR@//' header >installer.run
cat fixture.tar.gz >>installer.run
sed 's/@SIDECAR@/installer.run/;/^__XUANJI_ARCHIVE__$/d' header >locate.sh
dir="$XDG_DATA_HOME/xuanji-offline/1.0-${digest:0:12}"
link="$HOME/Xuanji-Offline"
expect_failure() {
  if "$@" >failure.log 2>&1; then echo "Unexpected success: $*" >&2; exit 1; fi
}
expect_failure bash locate.sh
bash installer.run --no-start
[[ -x $dir/start.sh && $link -ef $dir && -x $HOME/桌面/xuanji-offline.desktop ]]
[[ -L $HOME/lobsterai/project && $HOME/lobsterai/project -ef $HOME/xuanji/project ]]
[[ -x $dir/uninstall.sh && -x $HOME/桌面/xuanji-offline-uninstall.desktop ]]
grep -Fqx "Exec=\"$dir/uninstall.sh\"" "$XDG_DATA_HOME/applications/xuanji-offline-uninstall.desktop"
grep -Fqx 'Name=卸载璇玑离线版' "$HOME/桌面/xuanji-offline-uninstall.desktop"
bash -n "$dir/uninstall.sh"
grep -Fq "Exec=\"$dir/start.sh\"" "$XDG_DATA_HOME/applications/xuanji-offline.desktop"
grep -Fq "Exec=\"$dir/start.sh\" --restart" "$HOME/桌面/xuanji-offline.desktop"
"$dir/start.sh"
grep -Fxq "$XDG_CONFIG_HOME" "$HOME/launched"
grep -Fxq -- '--enable-logging=stderr' "$HOME/launched"
[[ -L $HOME/lobsterai/project && $HOME/lobsterai/project -ef $HOME/xuanji/project ]]
unlink "$HOME/lobsterai/project"
mkdir "$HOME/lobsterai/project"
echo preserve > "$HOME/lobsterai/project/keep"
"$dir/start.sh"
[[ ! -L $HOME/lobsterai/project && -s $HOME/lobsterai/project/keep ]]
mv "$HOME/lobsterai" "$HOME/saved workspace"
mkdir "$HOME/separate"
ln -s "$HOME/separate" "$HOME/lobsterai"
"$dir/start.sh"
[[ ! -e $HOME/separate/project && ! -L $HOME/separate/project ]]
echo 'PASS: missing legacy workspace linked, existing folder and symlink parent untouched'
"$dir/start.sh" --test-profile
grep -Fxq "$XDG_DATA_HOME/xuanji-offline/compat-config" "$HOME/launched"
touch "$XDG_DATA_HOME/xuanji-offline/compat-config/keep"
"$dir/start.sh" --test-profile
test -e "$XDG_DATA_HOME/xuanji-offline/compat-config/keep"
echo 'PASS: default and persistent compatibility profiles, private temporary directory'
DISPLAY=:1 bash locate.sh
[[ $(cat "$HOME/opened") == "$dir" ]]
echo 'PASS: fresh install, desktop, visible link, custom data path and folder opening'

previous="$XDG_DATA_HOME/xuanji-offline/2026.12.11-219f86e86ba2"
ln -sTf "$previous" "$link"
bash installer.run --no-start
[[ $link -ef $dir ]]
previous="$XDG_DATA_HOME/xuanji-offline/2026.12.11-4b5d714047c0"
mkdir -p "$previous" "$XDG_CONFIG_HOME/xuanji-offline"
cp /usr/bin/sleep "$previous/XuanjiOffline"
ln -sTf "$previous" "$link"
bash installer.run --no-start
[[ $link -ef $dir && -x $previous/XuanjiOffline ]]
lock="$XDG_CONFIG_HOME/xuanji-offline/SingletonLock"
"$previous/XuanjiOffline" 30 &
pid=$!
ln -s "$(uname -n)-$pid" "$lock"
rm "$HOME/launched"
DIALOG_RC=1 "$dir/start.sh" </dev/null
kill -0 "$pid"
test ! -f "$HOME/launched"
DIALOG_RC=0 "$dir/start.sh" </dev/null
wait "$pid" || [[ $? == 143 ]]
[[ -L $lock && -s $HOME/launched ]]
unlink "$lock"
ln -s "$(uname -n)-$$" "$lock"
DIALOG_RC=0 "$dir/start.sh" --restart </dev/null
unlink "$lock"
echo 'PASS: R3 and R4/R5 upgrade links and consent for the verified previous instance only'

mv "$dir" "$work/first"
mkdir "$dir"
touch "$dir/.xuanji-installed"
expect_failure bash locate.sh
bash installer.run --no-start
[[ -x $link/start.sh && -s $link/resources/app.asar ]]
echo 'PASS: a stale installation marker no longer produces a false success'

echo preserve >"$dir/extra"
rm "$dir/resources/offline/model.gguf"
expect_failure bash locate.sh
bash locate.sh --repair
[[ -s $dir/resources/offline/model.gguf ]]
grep -q preserve "$XDG_DATA_HOME"/xuanji-offline/.backup.*/original/extra
echo 'PASS: the sidecar recovers missing files and retains the original'

unlink "$link"
echo user-file >"$link"
bash locate.sh
grep -q user-file "$link"
mv "$dir" "$work/second"
mkdir "$dir"
echo unrelated >"$dir/private"
expect_failure bash locate.sh --repair
grep -q unrelated "$dir/private"
rm "$dir/private"
bash locate.sh --repair
[[ -x $dir/start.sh ]]
echo 'PASS: existing user paths protected and empty directory repaired'

echo corrupt >>installer.run
expect_failure bash locate.sh --repair
grep -q 校验失败 failure.log
[[ -x $dir/start.sh ]]
echo 'PASS: corrupt payload rejected before installation'

# Simulate the desktop button with the fake zenity above, including cancellation.
mkdir -p "$HOME/xuanji/project" "$dir/other"
echo settings > "$XDG_CONFIG_HOME/xuanji-offline/keep"
echo work > "$HOME/xuanji/project/keep"
echo custom > "$dir/other/keep"
export DISPLAY=:1
DIALOG_RC=1 "$dir/uninstall.sh"
[[ -x $dir/XuanjiOffline && -x $HOME/桌面/xuanji-offline-uninstall.desktop ]]
cp "$dir/.xuanji-files" "$work/clean"
printf 'unexpected\0' >>"$dir/.xuanji-files"
expect_failure "$dir/uninstall.sh"
[[ -x $dir/XuanjiOffline ]]
cp "$work/clean" "$dir/.xuanji-files"
echo 'PASS: cancellation and a mismatched manifest leave the installation intact'

# An unrelated file and a desktop link from a later installation must survive.
echo changed >"$HOME/桌面/xuanji-offline.desktop"
ln -s "$(uname -n)-$$" "$lock"
DIALOG_RC=0 "$dir/uninstall.sh"
unlink "$lock"
[[ ! -e $dir/XuanjiOffline && ! -e $dir/resources/offline/model.gguf && ! -e $dir/uninstall.sh ]]
[[ ! -e $XDG_DATA_HOME/applications/xuanji-offline.desktop && ! -e $HOME/桌面/xuanji-offline-uninstall.desktop ]]
[[ ! -e $XDG_DATA_HOME/applications/xuanji-offline-uninstall.desktop ]]
grep -q changed "$HOME/桌面/xuanji-offline.desktop"
grep -q custom "$dir/other/keep"
grep -q user-file "$link"
grep -q settings "$XDG_CONFIG_HOME/xuanji-offline/keep"
grep -q work "$HOME/xuanji/project/keep"
test -e "$XDG_DATA_HOME/xuanji-offline/compat-config/keep"
echo 'PASS: uninstall removes only this build, retaining custom files, profiles and new shortcuts'

unset DISPLAY
export HOME="$work/clean home" XDG_DATA_HOME="$work/clean data"
export XDG_CONFIG_HOME="$HOME/.config"
mkdir -p "$HOME/桌面"
sed 's/@SIDECAR@//' header >installer.run
cat fixture.tar.gz >>installer.run
bash installer.run --no-start
dir=$(readlink -f "$HOME/Xuanji-Offline")
cp /usr/bin/sleep "$dir/XuanjiOffline"
mkdir -p "$XDG_CONFIG_HOME/xuanji-offline"
"$dir/XuanjiOffline" 60 &
pid=$!
ln -s "$(uname -n)-$pid" "$XDG_CONFIG_HOME/xuanji-offline/SingletonLock"
DISPLAY=:1 DIALOG_RC=1 "$dir/uninstall.sh"
kill -0 "$pid"
DISPLAY=:1 DIALOG_RC=0 "$dir/uninstall.sh"
wait "$pid" || [[ $? == 143 ]]
[[ ! -e $dir && ! -L $HOME/Xuanji-Offline && ! -e $HOME/桌面/xuanji-offline.desktop ]]
[[ -d $HOME/xuanji/project && $HOME/lobsterai/project -ef $HOME/xuanji/project ]]
bash installer.run --no-start
[[ -x $HOME/Xuanji-Offline/start.sh && -x $HOME/桌面/xuanji-offline-uninstall.desktop ]]
echo 'PASS: verified running app closes after approval, clean uninstall and reinstall succeed'
