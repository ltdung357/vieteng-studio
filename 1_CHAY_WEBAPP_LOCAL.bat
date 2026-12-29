@echo off
title 1. CHAY VIETENG STUDIO LOCAL (MAY TINH & WIFI)
color 0B
cd /d "%~dp0"
powershell -ExecutionPolicy Bypass -File "%~dp0start_webapp.ps1"
pause
