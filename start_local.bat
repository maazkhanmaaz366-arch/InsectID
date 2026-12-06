@echo off
cd /d "%~dp0"
call "%~dp0venv\Scripts\activate.bat"

start "InsectID Backend" /D "%~dp0backend_app" cmd.exe /k python -m uvicorn main:app --reload --host 127.0.0.1 --port 8001
echo Waiting for the backend to finish startup...
for /L %%i in (1,1,90) do (
    curl.exe -fsS --max-time 2 http://127.0.0.1:8001/health >nul 2>&1 && goto :backend_ready
    timeout /t 1 /nobreak >nul
)
echo Backend did not become ready. Check the InsectID Backend window for its startup error.
pause
exit /b 1

:backend_ready
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :5173 ^| findstr LISTENING') do taskkill /F /PID %%a >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :5174 ^| findstr LISTENING') do taskkill /F /PID %%a >nul 2>&1
start "InsectID Frontend" /D "%~dp0frontend_app" cmd.exe /k npm run dev -- --host 127.0.0.1
start "" http://127.0.0.1:5173
