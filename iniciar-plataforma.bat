@echo off
title QuizArena - Plataforma de Juegos por Equipos
echo ============================================
echo   Iniciando QuizArena...
echo ============================================
if not exist "dist\index.html" (
  echo Compilando la aplicacion por primera vez...
  call npm run build
)
node dist-server/index.js
pause
