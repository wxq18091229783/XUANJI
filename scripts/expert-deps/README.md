# 璇玑专家离线依赖包

适配 2026.12.11 版 Windows x64 和银河麒麟 V10 ARM64。依赖包需要配合同平台的璇玑客户端使用。客户端和本地模型须另行安装。复制对应平台的一个文件即可，建议为解压和安装预留 2 GB 可用空间。安装前完全退出璇玑，包括系统托盘里的进程。

## Windows x64

1. 将 `Xuanji-Expert-Dependencies-Windows-x64.zip` 完整解压到本地短路径。
2. 离线版双击 `install.cmd`。标准版在解压目录的命令提示符运行 `install.cmd --standard`，仅安装依赖，不会增加本地模型。安装程序使用 Windows 自带的 `tar.exe`、`certutil.exe` 和 `findstr.exe`。
3. 看到检查通过和安装完成的提示后，重新打开璇玑。离线版选择「Qwen3 Agent（工具模式）」。快速问答模式不会运行脚本。

## 银河麒麟 V10 ARM64

使用普通桌面用户在文件所在目录运行以下命令，无需 sudo。

```bash
bash ./Xuanji-Expert-Dependencies-Kylin-V10-arm64.run
```

使用免安装版时，在命令末尾加上包含 `start.sh` 的程序目录。安装后从应用菜单「璇玑离线版（专家环境）」进入，选择「Qwen3 Agent（工具模式）」。只校验文件可在命令末尾加 `--check`。需要系统已有桌面环境、glibc 2.29 以上、libstdc++、GTK、NSS、X11 等浏览器依赖。若出现浏览器运行库警告，先使用 python-pptx 生成演示稿，并让管理员按提示补齐系统库。

## 可离线运行的任务

- Word、Excel、PPT 的创建、修改、读回和 OOXML 处理。包括 python-docx、openpyxl、XlsxWriter、xlrd、python-pptx、lxml、defusedxml 和 six。
- 表格数据分析与绘图。包括 pandas、NumPy、Matplotlib 和 Pillow。中文图表需选择目标电脑已有的中文字体。
- PDF 文字和表格提取、合并、表单、制作及逐页转图。包括 pypdf、pdfplumber、ReportLab 和 PDFium。旧版技能的 `pdf2image` 用法需要 Poppler，未安装时可用依赖包目录中的 `convert_pdf_to_images.py 输入.pdf 已存在的输出目录`，新版技能也会优先用 PDFium。
- 画布设计和图片处理可用 Pillow、ReportLab 和客户端字体。网页前端与计划技能主要是提示规则。内置 PPT 技能提供 PptxGenJS 和 sharp，依赖包提供完整版 Playwright 1.58.2、命令行组件和对应的 Chromium 无头浏览器。新版客户端将本地 CLI 加入工具路径，避免临时用 npx 下载。旧版请直接运行 `playwright-cli`，也可用 PPT 技能自带的 Node 模块或 python-pptx。

## 使用边界和检查方法

- 检索互联网、云端服务、外部网页和远端接口在断网时不可用。第三方技能、用户项目和模型临时编写的任意脚本可能有独立依赖。此包面向随客户端提供的 30 个专家及其 9 项关联技能。
- 不含 LibreOffice、Poppler、Pandoc、Tesseract 引擎及语言数据、qpdf、pdftk 或 Node 版 docx。扫描件 OCR 需要另配 Tesseract 和语言包。Office 转 PDF、页面缩略图和无头重算需要对应软件。公式可写入，缓存值待表格软件打开后计算。Word 生成请优先使用 python-docx。
- 运行目录默认在 Windows 的 `%APPDATA%\xuanji-offline\runtimes` 或麒麟的 `~/.config/xuanji-offline/runtimes`，标准版目录名为 `xuanji`。`expert-runtime.txt` 指向启用的版本子目录。可在该子目录重新运行 `python\python.exe -I check.py` 或 `./python/bin/python3 -I check.py`，校验 Office、PDF 和绘图。`manifest.json` 列出 Python 包文件和 SHA-256。
- 安装按当前用户生效，不改系统 PATH。为兼容旧版 Windows，安装程序在应用的 `python-win` 里添加 `Lib\site-packages\xuanji-experts.pth`，并在本机缺少该浏览器版本时补充当前用户 Playwright 缓存。已有独立安装的软件包优先级可能影响旧客户端。麒麟新增一个应用菜单入口，保留现有入口。
- 如需停用，退出客户端，移走 `expert-runtime.txt`。Windows 同时移走上述 `xuanji-experts.pth` 和本包创建的 `python-win\Scripts\playwright-cli.cmd`，麒麟改用原有应用入口。不要删除整个用户目录、旧 Python 或共享浏览器缓存。
