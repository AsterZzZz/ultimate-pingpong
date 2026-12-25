@echo off
setlocal
cd /d "%~dp0\.."
if "%PORT%"=="" set PORT=8787
if not exist "dist-server\index.js" (
  echo Building Ultimate Pingpong room server...
  call npm run build:server
  if errorlevel 1 exit /b 1
)
echo Starting Ultimate Pingpong room server on port %PORT%...
echo   WebSocket: ws://^<this-pc-lan-ip^>:%PORT%/ws
echo   Health:    http://^<this-pc-lan-ip^>:%PORT%/health
echo Press Ctrl+C to stop.
node dist-server\index.js
