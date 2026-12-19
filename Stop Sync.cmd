@echo off
cd /d "%~dp0"
if not exist data mkdir data
echo stop>data\stop-sync
echo Local snapshot sync will stop within a few seconds.
pause
