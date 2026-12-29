@echo off
setlocal
cd /d "%~dp0"
if not exist ".research-env\Scripts\python.exe" (
  echo Run SETUP_RESEARCH.bat first.
  pause
  exit /b 1
)
echo Local research mode. Hardware disabled.
echo Open http://127.0.0.1:8767 once startup is complete. Press Ctrl+C to stop.
".research-env\Scripts\python.exe" deploy\local.py %*
if errorlevel 1 pause
