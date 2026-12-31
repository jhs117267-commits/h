@echo off
setlocal
cd /d "F:\kima-desktop"

if not exist "dist\index.html" (
  call npm run build
  if errorlevel 1 exit /b %errorlevel%
)

if not exist "dist-electron\main.js" (
  call npm run build:electron
  if errorlevel 1 exit /b %errorlevel%
)

start "" "F:\kima-desktop\node_modules\electron\dist\electron.exe" .
endlocal
