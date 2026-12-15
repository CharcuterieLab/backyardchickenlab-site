@echo off
REM Everyday publish: commits all changes and pushes; Netlify rebuilds the site.
cd /d "%~dp0"
if exist .git\index.lock del .git\index.lock
call npm run build || goto :fail
call npm run check || goto :fail
git add .
git commit -m "Site update %date%"
git push
pause
exit /b
:fail
echo Build or check failed. Nothing was pushed.
pause
