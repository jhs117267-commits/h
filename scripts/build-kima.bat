@echo off
setlocal
cd /d "F:\kima-desktop"

echo Running KIMA TypeScript check...
call npm run typecheck
if errorlevel 1 exit /b %errorlevel%

echo Building KIMA Desktop...
call npm run build
if errorlevel 1 exit /b %errorlevel%

echo Build completed successfully.
endlocal
