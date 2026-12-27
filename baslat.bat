@echo off
chcp 65001 >nul
cd /d "%~dp0"
title PREMIUM R.E
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js tapılmadı. https://nodejs.org ünvanından LTS versiyanı quraşdırın.
  pause
  exit /b 1
)
if not exist node_modules call npm install --omit=dev
echo Sayt:  http://localhost:3000
echo Admin: http://localhost:3000/admin
echo Saytı dayandırmaq üçün bu pəncərəni bağlayın.
start "" http://localhost:3000
node server.js
pause
