@echo off
cd /d "%~dp0"
call "%~dp0venv\Scripts\activate.bat"

echo Building the production frontend...
pushd "%~dp0frontend_app"
call npm run build
if errorlevel 1 goto :build_failed
popd

curl.exe -fsS --max-time 2 http://127.0.0.1:8001/health >nul 2>&1
if errorlevel 1 start "InsectID Backend" /D "%~dp0backend_app" cmd.exe /k python -m uvicorn main:app --host 127.0.0.1 --port 8001

echo Waiting for the backend...
for /L %%i in (1,1,90) do (
    curl.exe -fsS --max-time 2 http://127.0.0.1:8001/health >nul 2>&1 && goto :backend_ready
    timeout /t 1 /nobreak >nul
)
goto :backend_failed

:backend_ready
echo Backend is ready.
set "TUNNEL_PASS="
for /f "usebackq tokens=*" %%i in (`curl.exe -s --max-time 5 https://loca.lt/mytunnelpassword 2^>nul`) do set "TUNNEL_PASS=%%i"
echo Starting LocalTunnel on port 8001...
echo Requested subdomain (may not be available): https://insectid-ai.loca.lt
echo Use the exact "your url is:" address printed below on other devices.
if defined TUNNEL_PASS echo LocalTunnel visitor password: %TUNNEL_PASS%
echo If asked, enter the visitor password above on the other device.
echo Press Ctrl+C here to stop the tunnel.
npx --yes localtunnel --port 8001 --subdomain insectid-ai
pause
exit /b

:build_failed
echo Frontend build failed. Fix the build errors and try again.
pause
exit /b 1

:backend_failed
echo Backend did not become ready. Check the InsectID Backend window for its startup error.
pause
exit /b 1
