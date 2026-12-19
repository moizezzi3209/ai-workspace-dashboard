@echo off
cd /d "%~dp0"
start "" /min pythonw.exe sync_worker.py
