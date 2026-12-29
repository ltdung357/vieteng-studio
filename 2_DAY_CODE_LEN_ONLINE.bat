@echo off
title 2. DAY CODE VIETENG STUDIO LEN ONLINE (GITHUB / RENDER)
color 0E
echo ========================================================
echo   [2] DANG DAY CODE VIETENG STUDIO LEN GITHUB / RENDER
echo ========================================================
echo.

cd /d "%~dp0"

if not exist ".git" (
  echo [!] Thu muc nay chua duoc noi voi kho GitHub.
  echo     Hay mo file HUONG_DAN_DEPLOY_VIETENG.md va lam Buoc 1 truoc!
  echo.
  pause
  exit /b 1
)

echo [*] Dang dong goi tat ca thay doi code local...
"C:\Program Files\Git\cmd\git.exe" add .
"C:\Program Files\Git\cmd\git.exe" commit -m "Cap nhat VietEng Studio WebApp len online"

echo.
echo [*] Dang day code len GitHub (main)...
"C:\Program Files\Git\cmd\git.exe" push -u origin main

echo.
echo ========================================================
echo   [OK] DA DAY CODE LEN GITHUB THANH CONG!
echo   Render.com se tu dong cap nhat web online trong 1-2 phut.
echo ========================================================
pause
