"""Build the two expert add-ons from audited binary wheels and pinned runtimes."""
import hashlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile
import zipfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CACHE = ROOT / 'release/expert-work'
OUT = ROOT / 'release/expert-deps'
WIN = 'win32-x64'
ARM = 'linux-arm64'
SHELL = 'chromium_headless_shell-1208'
ASSETS = {
    WIN: ('chrome-win-cached.zip', '839500db9e1b0865961ce8b05134ba3d3d71b82be5dec236d6c87ecd93e082cd'),
    ARM: ('chrome-arm.zip', '6bdb4349429ec33e7c0267e0eaa039c2131fa0b3b2997dec0ec96b0d40f579fd'),
    'zlib': ('libz.so.1', 'f7421fde8036391750dc2b1dd7299a0a3305a93cb95846fcc381590f565215c1'),
    'copyright': ('zlib-LICENSE', 'd77204eee882807240f6351c4f5ae2a4bcdb5b773ff77d10647b9b66b826b2fb'),
    'cpython': ('python-arm-cached.tar.gz', 'd7724ebe89a9e37ebd1e973f618c691dc434dd588994b41847215689a2e3bba0'),
}


def digest(file):
    with file.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def checked(file, expected):
    if digest(file) != expected:
        raise ValueError(f'Incorrect SHA-256 for {file}')
    return file


def asset(name):
    file, expected = ASSETS[name]
    return checked(CACHE / file, expected)


def write_bytes(archive, path, content, mode=0o644):
    item = tarfile.TarInfo(path)
    item.mode, item.size = mode, len(content)
    archive.addfile(item, io.BytesIO(content))


def add_interpreter(archive, target):
    if target == ARM:
        archive.add(asset('zlib'), 'python/lib/libz.so.1')
        archive.add(asset('copyright'), 'python/zlib-LICENSE')
        with tarfile.open(asset('cpython')) as source:
            for entry in source:
                archive.addfile(entry, source.extractfile(entry) if entry.isfile() else None)
        return
    python = ROOT / 'resources/python-win'
    checked(python / 'python311.dll', '0817a2a657a24c0d5fbb60df56960f42fc66b3039d522ec952dab83e2d869364')
    # Do not copy a developer's site-packages or the isolated ._pth that
    # prevents the bundled skill scripts from importing their sibling files.
    for file in sorted(python.iterdir()):
        if file.suffix.lower() in {'.dll', '.exe', '.pyd', '.zip', '.txt', '.cat'} and file.is_file():
            archive.add(file, 'python/' + file.name)
    for name in ['Lib/site-packages/pip/__main__.py', 'Lib/site-packages/pip/__init__.py', 'tools/pip.pyz',
                 'Scripts/pip', 'Scripts/pip3', 'Scripts/pip.cmd', 'Scripts/pip3.cmd']:
        archive.add(python / name, 'python/' + name)


def add_browser(archive, target):
    with zipfile.ZipFile(asset(target)) as source:
        for info in source.infolist():
            if info.is_dir():
                continue
            name = 'browsers/' + SHELL + '/' + info.filename
            mode = 0o755 if (info.external_attr >> 16) & 0o111 or name.endswith('/headless_shell') else 0o644
            with source.open(info) as stream:
                entry = tarfile.TarInfo(name)
                entry.mode, entry.size = mode, info.file_size
                archive.addfile(entry, stream)
    write_bytes(archive, 'browsers/' + SHELL + '/INSTALLATION_COMPLETE', b'')
    for name in ['index.js', 'package.json', 'LICENSE']:
        archive.add(ROOT / 'node_modules/minimist' / name, 'node_modules/minimist/' + name)
    # electron-builder excludes Playwright's lib/mcp/test, which the CLI imports even for headless use.
    for package in ['playwright', 'playwright-core']:
        module = ROOT / 'SKILLs/pptx/node_modules' / package
        if json.loads((module / 'package.json').read_text())['version'] != '1.58.2':
            raise ValueError('Update the pinned Playwright browser and CLI together')
        prefix = 'node_modules/' + package
        # The first CLI start on a freshly unpacked desktop can exceed 5s.
        # Adjust only the socket wait in this copy, never replay a user command.
        cli = 'lib/mcp/terminal/cli.js'
        if package == 'playwright':
            content = (module / cli).read_bytes()
            retry = b'const maxRetries = 50;'
            if content.count(retry) != 1:
                raise ValueError('Review the Playwright 1.58.2 startup timeout')
            archive.add(module, prefix, filter=lambda item: None if item.name == prefix + '/' + cli else item)
            write_bytes(archive, prefix + '/' + cli, content.replace(
                retry, b'const maxRetries = 300; // Xuanji: wait up to 30s for first launch'))
        else:
            archive.add(module, prefix)
    for name in ['playwright-cli', 'playwright-cli.cmd', 'playwright-cli.cjs']:
        if target == ARM and name.endswith('.cmd'):
            continue
        text = (HERE / name).read_text(encoding='utf-8')
        write_bytes(archive, 'bin/' + name, text.encode(), 0o755)


def install_wheels(target, stage):
    wheels = json.loads((HERE / 'wheels.lock.json').read_text())
    platform = 'win_amd64' if target == WIN else 'aarch64'
    selected = {name: sha for name, sha in wheels.items() if name.endswith('-any.whl') or platform in name}
    local = stage / 'wheels'
    local.mkdir()
    for name, sha in selected.items():
        file = checked(CACHE / 'wheels' / name, sha)
        (local / name).hardlink_to(file)
    dest = stage / 'site-packages'
    platforms = ['win_amd64'] if target == WIN else ['manylinux2014_aarch64', 'manylinux_2_28_aarch64']
    cmd = [sys.executable, '-m', 'pip', '--isolated', 'install', '--disable-pip-version-check',
           '--no-index', '--no-cache-dir', '--no-compile', '--only-binary=:all:', '--python-version', '3.11',
           '--implementation', 'cp', '--abi', 'cp311', '--find-links', str(local), '--target', str(dest)]
    for tag in platforms:
        cmd.extend(['--platform', tag])
    subprocess.run([*cmd, '-q', '-r', str(HERE / 'requirements.txt')], check=True)
    if len(list(dest.glob('*.dist-info'))) != len(selected):
        raise ValueError('Wheel lock and installed libraries differ')
    return dest, selected


def build(target):
    print('Building', target, flush=True)
    with tempfile.TemporaryDirectory(dir=CACHE) as work:
        stage = Path(work)
        site, wheels = install_wheels(target, stage)
        manifest = {'target': target, 'python': '3.11.9' if target == WIN else '3.11.18',
                    'browser': SHELL, 'browserSha256': ASSETS[target][1], 'wheels': wheels}
        payload = stage / 'runtime.tar.gz'
        with tarfile.open(payload, 'w:gz', compresslevel=2) as archive:
            add_interpreter(archive, target)
            rel = 'python/Lib/site-packages' if target == WIN else 'python/lib/python3.11/site-packages'
            for child in sorted(site.iterdir()):
                if child.name not in {'bin', 'Scripts', 'share'}:
                    archive.add(child, rel + '/' + child.name)
            add_browser(archive, target)
            for name in ['activate.py', 'check.py', 'start-with-experts.sh']:
                if target == WIN and name.endswith('.sh'):
                    continue
                write_bytes(archive, name, (HERE / name).read_text(encoding='utf-8').encode(), 0o755)
            write_bytes(archive, 'manifest.json', json.dumps(manifest, indent=2).encode())
            archive.add(ROOT / 'SKILLs/pdf/scripts/convert_pdf_to_images.py', 'convert_pdf_to_images.py')
        sha = digest(payload)
        installer = (HERE / ('install.cmd' if target == WIN else 'install.sh')).read_text(encoding='utf-8')
        installer = installer.replace('@SHA256@', sha).replace('@VERSION@', target + '-' + sha[:16])
        if target == WIN:
            output = OUT / 'Xuanji-Expert-Dependencies-Windows-x64.zip'
            with zipfile.ZipFile(output, 'w') as bundle:
                bundle.writestr('install.cmd', installer.replace('\n', '\r\n').encode())
                bundle.write(payload, 'runtime.tar.gz')
                bundle.write(HERE / 'README.md', 'README.txt')
        else:
            output = OUT / 'Xuanji-Expert-Dependencies-Kylin-V10-arm64.run'
            with output.open('wb') as out, payload.open('rb') as stream:
                out.write(installer.rstrip().encode() + b'\n')
                for block in iter(lambda: stream.read(1024 * 1024), b''):
                    out.write(block)
        print(output, digest(output), flush=True)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for target in sys.argv[1:] or [WIN, ARM]:
        if target not in (WIN, ARM):
            raise ValueError(target)
        build(target)
    sums = [f'{digest(file)}  {file.name}\n' for file in sorted(OUT.glob('Xuanji-Expert-Dependencies-*'))
            if file.suffix in {'.zip', '.run'}]
    (OUT / 'SHA256SUMS.txt').write_text(''.join(sums), encoding='ascii')
