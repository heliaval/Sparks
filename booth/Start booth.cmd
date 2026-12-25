@echo off
title sparks. booth
where node >nul 2>nul || (echo Node.js was not found. Install it from nodejs.org, then start again.& pause & exit /b 1)
node "%~dp0start.mjs" %* || pause
