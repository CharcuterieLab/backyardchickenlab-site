@echo off
REM One-time setup: sends this folder to github.com/CharcuterieLab/backyardchickenlab-site
REM Create that empty GitHub repo first. Do not run this before you are ready to publish.
cd /d "%~dp0"
git init
git branch -M main
git add .
git commit -m "Launch BackyardChickenLab.com"
git remote remove origin 2>nul
git remote add origin https://github.com/CharcuterieLab/backyardchickenlab-site.git
git push -u origin main
echo.
echo If you see "main -> main" above, it worked. Refresh the GitHub page to check.
pause
