@echo off
cd /d "%~dp0"
set "PATH=%PATH%;C:\Program Files\Git\cmd;%LOCALAPPDATA%\Programs\Git\cmd"
for /d %%D in ("%LOCALAPPDATA%\GitHubDesktop\app-*") do if exist "%%D\resources\app\git\cmd\git.exe" set "PATH=%PATH%;%%D\resources\app\git\cmd"
where git >nul 2>nul || (echo Git still not found. & pause & exit /b 1)
if not exist .git git init
git config user.name >nul 2>nul || git config user.name "Aarav Bhatia"
git config user.email >nul 2>nul || git config user.email "aaravbhatia-dev@users.noreply.github.com"
git add .
git commit -m "StudyFit backup"
git branch -M main
git remote get-url origin >nul 2>nul || git remote add origin https://github.com/aaravbhatia-dev/Pulse.git
echo.
echo Local save done. Now pushing...
git push -u origin main
echo.
echo Finished.
pause
