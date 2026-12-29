@echo off
setlocal
cd /d "%~dp0"
if not exist "frontend\dist\index.html" (
  echo Build the UI first with BUILD_RESEARCH.bat or extract the prebuilt release ZIP.
  goto fail
)
if not exist ".research-env\Scripts\python.exe" (
  py -3.12 -m venv .research-env
  if errorlevel 1 goto fail
)
set "PY=.research-env\Scripts\python.exe"
"%PY%" -m pip install --only-binary=:all: -r deploy\requirements.txt
if errorlevel 1 goto fail
"%PY%" -m pip check
if errorlevel 1 goto fail
"%PY%" deploy\local.py --smoke
if errorlevel 1 goto fail
echo Ready. Open START_RESEARCH.bat to begin.
pause
exit /b 0
:fail
echo Setup failed. Check the message above and Python 3.12 x64 with the py launcher.
pause
exit /b 1
