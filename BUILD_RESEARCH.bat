@echo off
setlocal
cd /d "%~dp0frontend"
set "VITE_API_BASE_URL=same-origin"
call npm ci --no-audit --no-fund
if errorlevel 1 goto fail
call npm run build
if errorlevel 1 goto fail
echo Production UI built. Run SETUP_RESEARCH.bat next.
exit /b 0
:fail
echo UI build failed.
pause
exit /b 1
