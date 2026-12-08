@echo off
cd /d "%~dp0"
echo.
echo  StudyFit - local preview
echo  -------------------------
echo  Starting the app on this computer. Demo mode works without signing in.
echo  Your browser opens in a few seconds. Close this window to stop.
echo.
start "" cmd /c "timeout /t 10 >nul & start http://localhost:3000/training"
call npm run dev
pause
