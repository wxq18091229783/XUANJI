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

## 验证

运行 `npm.cmd run dsh:upgrade-check`、`npm.cmd run dsh:runtime:verify`、`npm.cmd run dsh:e2e` 及 `src/main/libs/offlineConfig.test.ts`。用新用户目录检查启动、免登录和一轮本地问答。Linux 下先用 `bash 安装包.run --check` 及 `--extract` 验证交付文件，再在目标桌面上安装，检查系统库、沙箱、快捷方式和问答。模拟器可测试 ARM64 组件，图形桌面仍需在实际目标环境验收。
