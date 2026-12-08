@echo off
cd /d "%~dp0"
echo.
echo  StudyFit - check, then deploy to production (studyfit-podar on Vercel)
echo  ----------------------------------------------------------------------
echo  Step 1: tests and a production build. Step 2: upload to Vercel.
echo  The first time, Vercel asks you to log in and pick the project: choose studyfit-podar.
echo.
call npm test > build-check.log 2>&1
call npm run build >> build-check.log 2>&1
if errorlevel 1 (
  echo BUILD FAILED>> build-check.log
  echo  Build failed, so nothing was deployed. Tell Claude: "check build-check.log".
  pause
  exit /b 1
)
echo  Build OK. Deploying...
call npx --yes vercel@latest deploy --prod
echo.
echo  Done. If it printed a URL ending in .vercel.app, StudyFit is live.
pause
