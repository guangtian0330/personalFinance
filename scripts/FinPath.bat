@echo off
setlocal
pushd "%~dp0.." || exit /b 1
node scripts/launch.mjs
if errorlevel 1 (
  echo FinPath could not start. Check Node.js, pnpm build and the local port.
  pause
  popd
  exit /b 1
)
popd
