"""Activate only a verified version. Preserve existing app and system packages."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
RUNTIMES = ROOT.parent
WIN = os.name == 'nt'


def write_atomic(file, text):
    file.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=file.parent, mode='w', encoding='utf-8', delete=False) as out:
        out.write(text)
    os.replace(out.name, file)


def link_or_copy(source, dest):
    try:
        os.link(source, dest)
    except OSError:
        shutil.copy2(source, dest)


def enable_legacy_windows(browser):
    # Released 2026.12.11 builds put the profile's embedded Python first and
    # use Playwright's default cache. Leave all pre-existing packages intact.
    legacy = RUNTIMES / 'python-win'
    if not legacy.exists():
        legacy.mkdir()
        for file in (ROOT / 'python').iterdir():
            if file.is_file():
                shutil.copy2(file, legacy)
        for name in ('Scripts', 'tools', 'Lib/site-packages/pip'):
            shutil.copytree(ROOT / 'python' / name, legacy / name)
    if not (legacy / 'python311.dll').exists():
        raise RuntimeError('Expected the application Python 3.11 runtime in ' + str(legacy))
    cache = Path(os.environ['LOCALAPPDATA']) / 'ms-playwright' / browser.name
    if not cache.exists():
        shutil.copytree(browser, cache, copy_function=link_or_copy)
    elif not (cache / 'chrome-headless-shell-win64/chrome-headless-shell.exe').exists():
        print('Warning: incomplete pre-existing browser cache, left unchanged:', cache)
    path_file = legacy / 'Lib/site-packages/xuanji-experts.pth'
    # Embedded Python's ._pth omits the script folder, so the stock PPTX,
    # OOXML and PDF scripts cannot import their own neighbours. Only add it
    # for bundled skill scripts, never for -c, stdin or unrelated projects.
    lines = [f'../../../{ROOT.name}/python/Lib/site-packages']
    if (legacy / 'python311._pth').exists():
        lines.append("import os, sys; p=os.path.abspath(sys.argv[0] or '.'); "
                     "sys.path.append(os.path.dirname(p)) if p.endswith('.py') and "
                     "'/skills/' in p.replace(chr(92),'/').lower() and os.path.isfile(p) else None")
    write_atomic(path_file, '\n'.join(lines) + '\n')
    cli = legacy / 'Scripts/playwright-cli.cmd'
    if not cli.exists() or cli.read_bytes().startswith(b'@rem Xuanji expert CLI'):
        write_atomic(cli, '@rem Xuanji expert CLI\n@echo off\n'
                     f'node "%~dp0..\\..\\{ROOT.name}\\bin\\playwright-cli.cjs" %*\n')


def install_linux_launcher():
    data = Path(os.environ.get('XDG_DATA_HOME') or Path.home() / '.local/share')
    if len(sys.argv) == 2:
        app = Path(sys.argv[1]).resolve()
    else:
        launches = list((data / 'xuanji-offline').glob('*/start.sh'))
        if not launches:
            raise RuntimeError('请先安装璇玑离线版，或将包含 start.sh 的程序目录作为安装参数。')
        app = max(launches, key=lambda p: p.parent.stat().st_mtime).parent
    if not (app / 'start.sh').is_file() or not (app / 'XuanjiOffline').is_file():
        raise RuntimeError('未找到璇玑离线版程序目录')
    write_atomic(ROOT / 'app-path.txt', str(app))
    launcher = str(ROOT / 'start-with-experts.sh')
    for char in ('\\', '"', '`', '$'):
        launcher = launcher.replace(char, '\\' + char)
    write_atomic(data / 'applications/xuanji-experts.desktop',
                 '[Desktop Entry]\nType=Application\nName=璇玑离线版（专家环境）\n'
                 f'Exec="{launcher.replace("%", "%%")}"\nIcon={app}/resources/app-icon/512x512.png\n'
                 'Terminal=false\nCategories=Office;Utility;\n')


def activate():
    manifest = json.loads((ROOT / 'manifest.json').read_text())
    browser = ROOT / 'browsers' / manifest['browser']
    shell = browser / ('chrome-headless-shell-win64/chrome-headless-shell.exe' if WIN else 'chrome-linux/headless_shell')
    subprocess.run([sys.executable, '-I', ROOT / 'check.py'], check=True)
    try:
        subprocess.run([shell, '--version'], timeout=20, check=True)
    except (OSError, subprocess.SubprocessError) as error:
        print('Warning: check the system libraries required for headless Chromium:', error)
    if WIN:
        enable_legacy_windows(browser)
    else:
        install_linux_launcher()
    write_atomic(ROOT / 'activated', 'ok\n')
    write_atomic(RUNTIMES / 'expert-runtime.txt', ROOT.name + '\n')


if __name__ == '__main__':
    activate()
