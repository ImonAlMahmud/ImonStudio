@echo off
setlocal
cd /d "%~dp0"
echo ============================================
echo  Product Video Studio - Windows Installer
echo ============================================

where python >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python 3.11+ is required but was not found on PATH.
    pause
    exit /b 1
)
where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js 20+ is required but was not found on PATH.
    pause
    exit /b 1
)

echo [1/3] Setting up Python backend virtual environment...
if not exist backend\.venv python -m venv backend\.venv
call backend\.venv\Scripts\activate
python -m pip install --upgrade pip
pip install -r backend\requirements.txt
if errorlevel 1 (
    echo [ERROR] Failed to install backend dependencies.
    pause
    exit /b 1
)

echo [2/3] Installing Frontend dependencies...
pushd frontend
call npm install --no-audit --no-fund
if errorlevel 1 (
    popd
    echo [ERROR] Failed to install frontend dependencies.
    pause
    exit /b 1
)
popd

echo [3/3] Installing Remotion renderer dependencies...
pushd renderer
call npm install --no-audit --no-fund
if errorlevel 1 (
    popd
    echo [ERROR] Failed to install Remotion renderer dependencies.
    pause
    exit /b 1
)
popd

echo.
echo [SUCCESS] Installation complete! Run start_windows.bat to launch.
pause
