@echo off
cd /d "%~dp0"
set SECRET_KEY=dev-local-savepoint-key-0123456789abcdef
set PORT=3100
title Savepoint - localhost:3100
"%~dp0.venv\Scripts\python.exe" -u app.py
pause
