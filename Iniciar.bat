@echo off
cd /d "%~dp0"
if not exist node_modules call npm install || goto :error
call npm start || goto :error
exit /b 0
:error
echo No se pudo iniciar Impulso. Comprueba que Node.js este instalado.
pause
