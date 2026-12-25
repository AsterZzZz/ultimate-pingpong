@echo off
setlocal
cd /d "%~dp0\.."
echo ==========================================================
echo  Ultimate Pingpong - self-hosted LAN host (XAMPP + Node)
echo ==========================================================
echo.
call npm run build:all
if errorlevel 1 exit /b 1
node scripts\prepare-xampp.mjs
if errorlevel 1 exit /b 1
echo.
echo Make sure Apache is running in the XAMPP Control Panel.
echo Keeping this window open runs the room server (Ctrl+C stops it).
echo.
if "%PORT%"=="" set PORT=8787
node dist-server\index.js
