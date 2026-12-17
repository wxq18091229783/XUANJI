@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
set "PROFILE_NAME=xuanji-offline"
if /i "%~1"=="--standard" set "PROFILE_NAME=xuanji"
set "DIR=%APPDATA%\%PROFILE_NAME%\runtimes\@VERSION@"
set "ARCHIVE=%~dp0runtime.tar.gz"
echo 请完全退出璇玑。正在校验专家依赖包...
certutil.exe -hashfile "%ARCHIVE%" SHA256 | findstr.exe /i /c:"@SHA256@" >nul
if errorlevel 1 goto error
if not exist "%DIR%" mkdir "%DIR%"
if errorlevel 1 goto error
if exist "%DIR%\activated" goto check
tar.exe -xzf "%ARCHIVE%" -C "%DIR%"
if errorlevel 1 goto error
:check
set "PYTHONUTF8=1"
set "PYTHONNOUSERSITE=1"
set "PYTHONPATH="
set "PYTHONHOME="
"%DIR%\python\python.exe" -I "%DIR%\activate.py"
if errorlevel 1 goto error
echo 安装完成，请重新打开璇玑并选择 Agent 工具模式。
if not defined XUANJI_NONINTERACTIVE pause
exit /b 0
:error
echo 安装失败。请确认已完整解压，安装目录可写且具有足够空间，并检查上方提示。
if not defined XUANJI_NONINTERACTIVE pause
exit /b 1
