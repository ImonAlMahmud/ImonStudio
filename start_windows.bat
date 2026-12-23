@echo off
setlocal
cd /d "%~dp0"
echo Starting Product Video Studio (Local Edition)...

if not exist backend\.venv (
    echo First run detected - running installer...
    call install_windows.bat
)

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js is required on PATH.
    pause
    exit /b 1
)

echo Launching FastAPI backend on http://127.0.0.1:8000 ...
start "Product Video Studio API" cmd /k "cd /d "%~dp0backend" && .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000"

timeout /t 2 /nobreak >nul
echo Opening browser at http://127.0.0.1:5173 ...
start "" "http://127.0.0.1:5173"

echo Launching Vite frontend on http://127.0.0.1:5173 ...
cd /d "%~dp0frontend"
call npm run dev
