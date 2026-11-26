@echo off
rem Starts n8n on this computer. Keep this window open while you use it.
rem When it says "Editor is now accessible", open dashboard\index.html in your browser.
cd /d "%~dp0"
set N8N_DIAGNOSTICS_ENABLED=false
set N8N_VERSION_NOTIFICATIONS_ENABLED=false
call npx n8n start
pause
