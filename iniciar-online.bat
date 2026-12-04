@echo off
title QuizArena - MODO ONLINE (HTTPS 4G/5G + iOS + Android)
if not exist "dist\index.html" (
  echo Compilando la aplicacion...
  call npm run build
)
if not exist "dist-server\index.js" (
  echo Compilando el servidor...
  call npm run build
)
node scripts\start-online.mjs
pause
