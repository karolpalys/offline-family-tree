@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Starting Family Tree Studio (http://127.0.0.1:8765)...
python studio.py
if errorlevel 1 py -3 studio.py
pause
