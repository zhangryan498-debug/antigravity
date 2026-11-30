@echo off
setlocal
cd /d "%~dp0"
node -e "const [major, minor] = process.versions.node.split('.').map(Number); process.exit(major > 22 || (major === 22 && minor >= 5) ? 0 : 1)"
if errorlevel 1 (
  echo Install Node.js 22.5.0 or later.
  goto failed
)
if not exist "server\.env" copy "server\.env.example" "server\.env" >nul || goto failed
call npm.cmd --prefix server ci --ignore-scripts --no-audit || goto failed
call npm.cmd --prefix app ci --ignore-scripts --no-audit || goto failed
call npm.cmd --prefix server run build || goto failed
set "HOST=127.0.0.1"
set "PORT=4180"
start "BusinessHub API" /D "%~dp0server" cmd.exe /k node --env-file=.env dist/index.js
echo Open http://127.0.0.1:4173 once Vite is ready.
echo Close the BusinessHub API window to stop the backend.
call npm.cmd --prefix app run dev -- --host 127.0.0.1 --port 4173 --strictPort || goto failed
exit /b 0

:failed
pause
exit /b 1
