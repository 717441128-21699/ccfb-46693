@echo off
chcp 65001 >nul
title 泥火陶艺工作站 · 调釉桌面程序
cd /d "%~dp0"
echo ============================================
echo   泥火陶艺工作站 - 正在启动...
echo   首次运行会自动构建,请稍候
echo ============================================
call npm start
if errorlevel 1 (
  echo.
  echo 启动失败。请确认已安装 Node.js(https://nodejs.org)并在本目录执行过 npm install。
  pause
)
