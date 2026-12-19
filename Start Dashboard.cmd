@echo off
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 goto trylauncher
python server.py
goto finished
:trylauncher
where py >nul 2>nul
if errorlevel 1 goto missing
py -3 server.py
goto finished
:missing
echo Python 3 is required to run this dashboard.
:finished
pause
