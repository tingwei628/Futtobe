@echo off
setlocal
cd /d "%~dp0"
where.exe node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22.19 or newer from https://nodejs.org/ and try again.
  pause
  exit /b 1
)
node scripts/solo.js --open
if errorlevel 1 pause
