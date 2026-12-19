@echo off
rem Trae los ultimos cambios del repo y abre la app.
cd /d "%~dp0"
git pull
call npm install --no-audit --no-fund
start "" http://localhost:5173
call npm run dev
