@echo off
title Bujhchi Grading API
cd /d "%~dp0"

echo.
echo  ============================================
echo   Bujhchi Grading API - Auto Launcher
echo  ============================================
echo.

:: Get the local WiFi IP address (first non-loopback IPv4)
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /r "IPv4.*192\.168\.16\."') do (
    set "LOCAL_IP=%%a"
    goto :found_ip
)
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /r "IPv4.*192\."') do (
    set "LOCAL_IP=%%a"
    goto :found_ip
)
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /r "IPv4.*10\."') do (
    set "LOCAL_IP=%%a"
    goto :found_ip
)
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /r "IPv4.*172\."') do (
    set "LOCAL_IP=%%a"
    goto :found_ip
)
echo  WARNING: Could not auto-detect local IP. Using localhost.
set "LOCAL_IP= 127.0.0.1"

:found_ip
:: Trim leading space
set "LOCAL_IP=%LOCAL_IP: =%"

echo  Your local IP: %LOCAL_IP%
echo  API will be reachable at: http://%LOCAL_IP%:8787
echo.

:: Update EXPO_PUBLIC_GRADING_API_URL in .env
:: Remove old entry if exists, then append new one
set "ENVFILE=%~dp0.env"
set "TMPFILE=%~dp0.env.tmp"

:: Rewrite .env without the EXPO_PUBLIC_GRADING_API_URL line
findstr /v "EXPO_PUBLIC_GRADING_API_URL" "%ENVFILE%" > "%TMPFILE%"
echo EXPO_PUBLIC_GRADING_API_URL=http://%LOCAL_IP%:8787>> "%TMPFILE%"
move /y "%TMPFILE%" "%ENVFILE%" >nul

echo  .env updated with your local IP.
echo.

:: Add firewall rule silently (requires admin - will fail gracefully if not admin)
netsh advfirewall firewall show rule name="Bujhchi API" >nul 2>&1
if errorlevel 1 (
    netsh advfirewall firewall add rule name="Bujhchi API" dir=in action=allow protocol=TCP localport=8787 >nul 2>&1
    if not errorlevel 1 echo  Firewall rule added for port 8787.
)

echo  Starting API server...
echo  Press Ctrl+C to stop.
echo.
echo  ============================================
echo.

npm run dev:api

pause
