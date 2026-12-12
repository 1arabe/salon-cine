@echo off
title Salon Cine - serveur (laisse cette fenetre ouverte)
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nest pas installe sur cet ordinateur.
  echo Installe la version LTS depuis https://nodejs.org puis relance ce fichier.
  start "" https://nodejs.org
  pause
  exit /b
)
if not exist node_modules (
  echo Premiere utilisation : installation en cours, patiente...
  call npm install
)
echo.
echo Salon Cine demarre. NE FERME PAS cette fenetre pendant que vous regardez.
start "" cmd /c "timeout /t 2 >nul & start http://localhost:3000"
node server.js
pause
