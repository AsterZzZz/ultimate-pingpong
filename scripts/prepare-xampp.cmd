@echo off
setlocal
cd /d "%~dp0\.."
echo Building client + room server and copying dist to XAMPP htdocs...
call npm run build:all
if errorlevel 1 exit /b 1
node scripts\prepare-xampp.mjs
if errorlevel 1 exit /b 1
echo.
echo Done. Start Apache in the XAMPP Control Panel, then run scripts\start-room-server.cmd.
