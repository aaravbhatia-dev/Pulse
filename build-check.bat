@echo off
cd /d "%~dp0"
echo.
echo  StudyFit - tests and production build check (takes a minute or two)
echo.
call npm test > build-check.log 2>&1
call npm run build >> build-check.log 2>&1
if errorlevel 1 (
  echo BUILD FAILED>> build-check.log
  echo  Build failed. Tell Claude: "check build-check.log".
) else (
  echo BUILD OK>> build-check.log
  echo  Build OK. Safe to deploy.
)
echo.
pause
