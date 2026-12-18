# 璇玑离线发行版

离线开关在编译时确定。常规构建不设置 `XUANJI_OFFLINE`。本地配置和对话写到独立的 `xuanji-offline` 用户目录。启动时应用为本地推理服务生成临时鉴权密钥并重新分配回环端口。快速问答会移除 DSH 的工具和自动生成的环境信息，Agent 模式保留完整请求。

## 构建输入

所有大文件都在 Git 忽略的 `release` 目录下。准备好这些文件后，目标机无需下载模型或开发工具。

- `release/offline-assets/{win32-x64,linux-arm64}` 各放一份 `model.gguf`、对应架构的 `llama-server` 及依赖、模型许可证 `Qwen-LICENSE`、推理引擎许可证 `llama-LICENSE` 和第三方许可证。Windows 文件名带 `.exe`，并随附 CPU 后端及运行库 DLL。
- 2026.12.11 离线包使用 Qwen3-1.7B-GGUF 的 Q8_0 权重，输入 SHA-256 为 `061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a`。用 llama.cpp b6500 的 `llama-quantize --allow-requantize <输入> model.gguf Q4_K_M 3` 再量化。本次交付的模型 SHA-256 为 `54c0f1203a724e9f33e76916beab3bdfaffef56cf7b42a93b1bc21319fc0bf97`。
- Windows 使用 `llama-b6500-bin-win-cpu-x64.zip`，SHA-256 为 `73e00267e852e666a6fce2c3fb7a2603dd1934a37259f3f45c2c1b6983fa605a`。Linux 用 `llama_cpp_python-0.3.16` 源码包中的 `vendor/llama.cpp` 交叉编译 `llama-server`，源码包的 SHA-256 为 `34ed0f9bd9431af045bb63d9324ae620ad0536653740e9bb163a2e1fcb973be6`。使用 Ubuntu 20.04 的 aarch64-linux-gnu 工具链，目标为 `armv8-a`，禁用 `GGML_NATIVE`、`GGML_OPENMP`、`LLAMA_CURL` 和 `BUILD_SHARED_LIBS`，静态链接 libgcc 和 libstdc++。
- `release/kylin-work/linux.zip` 使用 Electron 43.5.0 Linux ARM64 发行包。`release/kylin-work/linux-arm64.node` 是与项目 `better-sqlite3` 匹配的 Linux ARM64 glibc 模块，本次使用 Node 24.15.0 头文件和 N-API 10 编译。
- `stage-kylin.cjs` 从项目、Windows DSH 运行时和 PPTX 技能的锁文件选择 ARM64 包。将选中的 `@img`、`@koromix`、`@deepseek-ai`、`@vscode`、`node-addon-require-builtin` 和 `node-pty` 压缩包按各自 `resolved` 的原始文件名放入 `release/kylin-work`。脚本校验锁文件摘要和 ELF 机器类型。

## 在 Windows 上构建

先按 `scripts/AGENTS.md` 准备 Windows x64 运行时和打包依赖。各步成功后再继续。不要打开 Web 安装器开关。

```powershell
$env:XUANJI_OFFLINE = '1'
npm.cmd run verify:installer-patches
npm.cmd run build
npm.cmd run compile:electron
npx.cmd electron-builder --win nsis --x64 --config scripts/electron-builder-offline.cjs --publish never
node scripts/offline/stage-kylin.cjs
node scripts/offline/pack-kylin.cjs
```

Windows 的 NSIS 安装包和展开目录位于 `release/offline/windows`。麒麟脚本复用该展开目录中的 JS、DSH 和技能，替换平台相关的库后在 `release/offline` 生成带内嵌 SHA-256 校验的 `.run`。对外分发时将最终的 `.exe` 和 `.run` 放到一起，使用 `Get-FileHash` 生成完整文件的 SHA-256。修改程序后重新执行两端的打包和校验，避免混入旧版 `win-unpacked`。

## 麒麟安装目录和修复

### 2026.12.11 R5 登录版（银河麒麟 V10 ARM64）

登录版使用 Windows 常规版的经纬登录窗口。选择“本地使用”无需账号、平台地址或网络，沿用 R5 的本地设置、对话和工作区。需要经纬账号时，在“平台设置”保存 HTTPS 服务地址，图谱问答 MCP 地址可留空。登录后按平台和账号隔离数据，两种方式均加载内置本地模型。点击侧栏底部的账号或“本地工作区”可以返回登录页。Windows 离线版仍直接进入工作区。

登录版需要新编译的程序。按上文准备构建输入，在项目根目录依次执行以下命令。只交付麒麟包时，Windows 构建只需生成展开目录。

```powershell
$env:XUANJI_OFFLINE = '1'
npm.cmd run verify:installer-patches
npm.cmd run build
npm.cmd run compile:electron
npx.cmd electron-builder --win --dir --x64 --config scripts/electron-builder-offline.cjs --publish never
node scripts/offline/stage-kylin.cjs
node scripts/offline/pack-kylin.cjs --r5-login
```

在 `release/offline/kylin-r5-login/` 取得完整安装器和 SHA-256。退出旧版后，以普通桌面用户执行 `bash Xuanji-Offline-Kylin-V10-arm64-2026.12.11-r5-login.run`。安装器会更新原 R4/R5 快捷方式及已知主目录链接，保留旧版程序目录。单实例锁仍在 `~/.config/xuanji-offline/`，经纬地址保存在其下的 `jingwei/platform.json`，账号数据在 `jingwei/accounts/` 下。使用独立配置时遵循启动器的 `XDG_CONFIG_HOME`。

### 2026.12.11 R5 原版完整包（无登录页）

执行 `node scripts/offline/pack-kylin.cjs --r5`，在 `release/offline/kylin-r5/` 生成自包含的 `.run` 安装包及整包 SHA-256。构建时校验 R4 压缩数据的固定摘要，复用其 ARM64 程序、模型和启动脚本，将工作区修复及卸载程序嵌入安装器。旧 R4 可直接运行 R5 安装包补齐入口，版本目录不变。

目标机只需复制 `Xuanji-Offline-Kylin-V10-arm64-2026.12.11-r5.run`，以普通桌面用户执行 `bash Xuanji-Offline-Kylin-V10-arm64-2026.12.11-r5.run`。安装时会建立 `~/xuanji/project`，仅在旧路径缺失且父目录安全时建立 `~/lobsterai/project` 兼容链接。已有目录、文件及链接均保留。

双击桌面或应用菜单的“卸载璇玑离线版”，确认后移除本次安装的程序、内置模型和快捷方式。也可执行 `bash "$HOME/Xuanji-Offline/uninstall.sh"`。使用安装包内的文件清单限定移除范围，保留工作区及其兼容链接、聊天记录、设置、其他版本和额外文件。若程序仍在运行，仅对核实为本次安装且持有单实例锁的主进程请求退出。若无法正常退出，请先从托盘退出再卸载。

### 2026.12.11 R4 完整包

使用 `node scripts/offline/pack-kylin.cjs --r4` 从已验证的 R3 完整包生成独立安装器和整包 SHA-256，输出到 `release/offline/kylin-r4/`。构建脚本先核对 R3 整包摘要，只更新启动脚本和安装器，保留已测试的主程序、模型和 ARM64 运行库。目标机仅需复制 R4 的 `.run` 文件。用普通用户执行 `bash Xuanji-Offline-Kylin-V10-arm64-2026.12.11-r4.run`。

R4 默认沿用现有用户配置，使用当前用户的 `~/.cache/xuanji-tmp`。旧版本创建的已知主目录链接会更新到新版本。任务默认目录仍使用 `~/xuanji/project`，仅当旧路径缺失且父目录安全可写时创建 `~/lobsterai/project` 兼容链接。原有文件夹、链接和用户配置保留。

普通双击会尝试唤起当前实例。若需重启，保存工作后执行 `bash ~/Xuanji-Offline/start.sh --restart`，核对进程并经用户确认后请求退出。使用 `bash ~/Xuanji-Offline/start.sh --test-profile` 可单独启动，配置保存在 `${XDG_DATA_HOME:-$HOME/.local/share}/xuanji-offline/compat-config`，再次使用该选项会复用。此前独立诊断脚本创建的临时配置不会自动导入。

安装包会在 `${XDG_DATA_HOME:-$HOME/.local/share}/xuanji-offline/` 下创建版本目录，检查落盘的启动脚本、主程序、模型和原生模块，再在用户主目录创建可见的 `Xuanji-Offline` 链接。若该名称已被其他文件占用，保留原文件并输出实际路径。解压模式 `--extract` 仍只写入当前目录。

执行 `bash Xuanji-Find-Kylin.sh` 可定位同版本程序并打开目录。缺失时，把脚本和对应的原版安装包放在同一目录，退出璇玑后运行 `bash Xuanji-Find-Kylin.sh --repair`。修复前会核对压缩包摘要，备份已标记的程序目录。修复后从 `~/Xuanji-Offline/start.sh` 启动。脚本不会改动聊天记录或配置。

只更新安装器时运行 `node scripts/offline/pack-kylin.cjs --reuse-payload`。它读取已发布的同版本安装包，校验并沿用原压缩数据，在 `release/offline/kylin-repair/` 输出修订包和匹配原包的定位脚本。对程序或模型有修改时请重新构建完整包。

## 麒麟空白窗口排查

原版和 r2 安装包的程序目录均为 `2026.12.11-70215718e77c`。如果日志在创建共享内存时出现 `Render process gone` 和退出码 133，退出璇玑（含托盘），以安装时的普通用户执行 `bash Xuanji-Kylin-Window-Fix.sh`。脚本只支持这两个包，自动校验并备份 `resources/app.asar`，成功后启动并将本次日志写入 `~/xuanji-r3-*.log`。退出后可用 `bash Xuanji-Kylin-Window-Fix.sh --restore` 恢复。全新安装可直接用 r3，无需额外修复。

原版的 Linux 启动脚本使用用户命名空间沙箱。主进程在 zygote 启动后追加 `no-sandbox` 会导致渲染进程创建共享内存失败。离线版现在保留 Linux 的沙箱与默认共享内存策略。交付原版的增量修复时，保留原始暂存目录与 `stage.txt`，运行 `node scripts/offline/build-kylin-window-fix.cjs` 生成修复脚本。生成器对完整归档进行版本校验，同步更新入口文件及受影响分块的 SHA-256，仅适用于这次发布。后续版本按正常流程从源码打包。

### 收集诊断信息

将 `diagnose-kylin.sh` 以 LF 换行另存为 `Xuanji-Kylin-Start.sh`，单独复制到目标机。在脚本所在目录执行 `bash Xuanji-Kylin-Start.sh`。脚本优先选择已校验的 R3 完整版，其次是已应用窗口修复的原版。默认遇到残留进程会显示 PID 并停止。

若启动日志只有用户数据路径和 `Process exiting with code: 0`，可以执行 `bash Xuanji-Kylin-Start.sh --report` 核对程序版本、快捷方式、进程和单实例锁。保存工作后使用 `--restart`。只有核对本机锁、进程所有者和安装目录内的可执行文件，并收到用户输入的 `y` 后，脚本才会向占用锁的主进程发送 SIGTERM。若进程仍在运行，则停止，不强制退出，不移除锁。

所有进程退出后，可用 `--test-profile` 单次设置独立的 `XDG_CONFIG_HOME`，排查原用户配置目录的问题。测试配置保存在 `~/.cache/xuanji-test-profile.*`，测试窗口不会加载原有聊天记录。下次从桌面启动仍使用原配置。

脚本检查临时目录和依赖，使用 `~/.cache/xuanji-tmp` 启动一次，过滤后的本次输出写到新建的 `~/xuanji-boot-*.log`。分享前请检查敏感信息。加 `--report` 仅摘取历史日志并检查环境，加 `--shm` 则使用 `/dev/shm` 内的用户专用临时目录启动。安装器自动启动时写的 `startup.log` 可能只记录了旧实例收到的激活请求。

## 验证

在 Linux 下以普通用户运行 `bash scripts/offline/verify-kylin-install.sh`。该脚本使用临时主目录和模拟的 ARM64 依赖检查，覆盖重复安装、残缺目录恢复、桌面入口、目录定位、文件冲突和校验失败。

运行 `npm.cmd run dsh:upgrade-check`、`npm.cmd run dsh:runtime:verify`、`npm.cmd run dsh:e2e` 及 `src/main/libs/offlineConfig.test.ts`。用新用户目录检查启动、免登录和一轮本地问答。Linux 下先用 `bash 安装包.run --check` 及 `--extract` 验证交付文件，再在目标桌面上安装，检查系统库、沙箱、快捷方式和问答。模拟器可测试 ARM64 组件，图形桌面仍需在实际目标环境验收。
