@echo off
rem Booth launcher: starts the local server (real models, no internet) and opens the showcase.
rem Wait ~30 s after start before using "Your turn" (models warm up). Press F11 in the browser for full screen.
cd /d "%~dp0.."
".venv\Scripts\python.exe" showcase\server.py 8765 --open
