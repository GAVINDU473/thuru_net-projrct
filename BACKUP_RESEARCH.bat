@echo off
cd /d "%~dp0"
".research-env\Scripts\python.exe" deploy\backup.py
pause
