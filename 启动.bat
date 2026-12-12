@echo off
setlocal
title 流萤 · 萤火档案馆
cd /d "%~dp0"

echo.
echo   ==========================================
echo      流萤 · 萤火档案馆   本地服务
echo   ==========================================
echo.

rem ---- 找 Node：先看 PATH，再退回 DeepSeek Harness 自带的运行时 ----
set "NODE_EXE="
for %%i in (node.exe) do if not "%%~$PATH:i"=="" set "NODE_EXE=%%~$PATH:i"
if not defined NODE_EXE if exist "%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe" set "NODE_EXE=%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
if not defined NODE_EXE if exist "%LOCALAPPDATA%\Programs\DeepSeek Harness\resources\app.asar.unpacked\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Programs\DeepSeek Harness\resources\app.asar.unpacked\node.exe"

if not defined NODE_EXE goto NO_NODE

echo   使用 Node: %NODE_EXE%
echo.
echo   正在启动服务，浏览器稍后会自动打开...
echo   关掉这个黑窗口 = 停止服务
echo   ------------------------------------------

rem 下面这段必须是纯 ASCII 行：切换代码页后中文会解析错乱
chcp 65001 >nul
"%NODE_EXE%" server.mjs --open
chcp 936 >nul
goto END

:NO_NODE
echo   [!] 没有找到 Node.js。
echo.
echo       这个完整版带 AI 对话和本机服务，需要 Node.js 才能跑。
echo       安装地址：https://nodejs.org/zh-CN  选 LTS 版，一路下一步即可
echo.
echo       只想看静态页面？直接双击 index.html 也能看，
echo       只是 AI 模式会提示需要本机服务。
echo.

:END
echo.
echo   服务已停止，可以关掉这个窗口了。
pause
