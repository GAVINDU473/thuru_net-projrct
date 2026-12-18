@echo off
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (echo Run SETUP_WINDOWS.bat first. & pause & exit /b 1)
if not exist .env (echo Create .env using SETUP_WINDOWS.bat. & pause & exit /b 1)
start "ThurNet Backend" cmd /k ".venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000"
cd frontend
start "ThurNet Frontend" cmd /k "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort"
echo Open http://localhost:5173 after both servers have started.
pause
