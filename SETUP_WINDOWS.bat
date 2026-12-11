@echo off
cd /d "%~dp0"
where python >nul 2>&1 || (echo Python not found & pause & exit /b 1)
where npm >nul 2>&1 || (echo Node.js and npm not found & pause & exit /b 1)
if not exist .venv\Scripts\python.exe python -m venv .venv
if errorlevel 1 goto failed
.venv\Scripts\python.exe -m pip install -r requirements.txt
if errorlevel 1 goto failed
if not exist .env .venv\Scripts\python.exe -c "from pathlib import Path; import secrets; Path('.env').write_text(Path('.env.example').read_text().replace('APP_SECRET_KEY=','APP_SECRET_KEY='+secrets.token_hex(32),1))"
if errorlevel 1 goto failed
cd agrivoice-ui
call npm ci
if errorlevel 1 goto failed
call npm run build
if errorlevel 1 goto failed
cd ..
echo Setup complete. Run START_WINDOWS.bat.
pause
exit /b 0
:failed
echo Setup failed. Read the error above and check START_HERE.md.
pause
exit /b 1
