# 重建专家依赖包

`build.py` 在构建机用 Python 3.11 或 3.12 和 pip 解析本地 wheel，安装端不运行 pip。先按 `scripts/AGENTS.md` 准备项目、`resources/python-win` 和 PPTX 技能的锁定依赖。为避免污染客户端，不要在上述目录中安装额外的 Python 库。

## 构建输入

将下列文件放在 `release/expert-work/`。当前工作区已留存通过校验的输入。`build.py` 校验浏览器、ARM64 Python、zlib 和每个 wheel 的 SHA-256。Windows 解释器来自项目 `setup:python-runtime` 准备的 CPython 3.11.9。两个平台均从项目 `node_modules` 获取 minimist，从 `SKILLs/pptx/node_modules` 获取 Playwright 1.58.2 和 playwright-core。

| 本地文件 | 来源 |
|---|---|
| `chrome-win-cached.zip` | `https://cdn.playwright.dev/builds/cft/145.0.7632.6/win64/chrome-headless-shell-win64.zip` |
| `chrome-arm.zip` | `https://cdn.playwright.dev/dbazure/download/playwright/builds/chromium/1208/chromium-headless-shell-linux-arm64.zip` |
| `python-arm-cached.tar.gz` | `https://github.com/astral-sh/python-build-standalone/releases/download/20261215/cpython-3.11.18%2B20261215-aarch64-unknown-linux-gnu-install_only_stripped.tar.gz` |
| `libz.so.1` 和 `zlib-LICENSE` | Ubuntu focal-updates 的 `zlib1g_1.2.11.dfsg-2ubuntu1.5_arm64.deb`，SHA-256 为 `2c5f4ba1539a6126f0f04a07bcf2dd920c9505eb4afc7aefcec6f27d0a397578`。解出 `lib/aarch64-linux-gnu/libz.so.1.2.11` 和 `usr/share/doc/zlib1g/copyright`，分别按左列改名。 |

在有网络的构建机从仓库根目录执行以下 PowerShell 命令补齐 `wheels/`。项目清单 `requirements.txt` 记录直接依赖，`wheels.lock.json` 锁定双平台全部版本与文件校验值。构建脚本仅向 pip 提供校验通过的安装文件。

```powershell
$dir = 'release/expert-work'
New-Item -ItemType Directory -Force "$dir/wheels" | Out-Null
$lock = Get-Content scripts/expert-deps/wheels.lock.json -Raw | ConvertFrom-Json -AsHashtable
$lock.Keys | ForEach-Object { ($_ -split '-')[0..1] -join '==' } | Sort-Object -Unique | Set-Content -Encoding ascii "$dir/versions.txt"
python -m pip download --no-deps --only-binary=:all: --python-version 311 --implementation cp --abi cp311 --platform win_amd64 -r "$dir/versions.txt" -d "$dir/wheels"
python -m pip download --no-deps --only-binary=:all: --python-version 311 --implementation cp --abi cp311 --platform manylinux2014_aarch64 --platform manylinux_2_28_aarch64 --platform manylinux_2_27_aarch64 --platform manylinux_2_24_aarch64 --platform manylinux_2_17_aarch64 -r "$dir/versions.txt" -d "$dir/wheels"
```

## 打包与验收

```powershell
node scripts/expert-deps/audit.cjs
python -B scripts/expert-deps/build.py
```

可在最后一条命令末尾指定 `win32-x64` 或 `linux-arm64`。输出目录为 `release/expert-deps`。构建不修改应用安装包。Linux 保留解释器符号链接和可执行权限。浏览器版本必须匹配 PPTX 技能，Playwright 的命令行启动等待时间仅在归档副本中延至 30 秒。

在干净的测试用户目录按 `README.md` 安装，校验 `SHA256SUMS.txt`。用已安装的 Python 运行 `-I check.py`，检查带中文路径的文件读写。启动 `playwright-cli open about:blank` 和 `playwright-cli snapshot`，对本地 HTML 使用 PPTX 技能的 `html2pptx.js` 生成演示稿，用 python-pptx 读回标题。麒麟可先用 `bash 文件.run --check` 核对归档，再在 ARM64 桌面确认应用菜单、系统库及无头浏览器。
