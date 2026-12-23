@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title ImonStudio (Product Video Studio) - by Mahmudur Rahman Imon

echo ========================================================================
echo   IMONSTUDIO (PRODUCT VIDEO STUDIO) - ALL-IN-ONE WINDOWS LAUNCHER
echo   Author: Mahmudur Rahman Imon  ^|  https://www.imonmrahman.com
echo   Dual Engine: Remotion + HyperFrames  ^|  CPU/8GB-RAM Auto-Optimized
echo ========================================================================
echo.

call :RefreshPath

REM ── 1. Check / Install Python 3.12 ──────────────────────────────────────
where python >nul 2>&1
if errorlevel 1 (
    echo [INSTALL] Python 3 not found. Installing Python 3.12 via winget...
    where winget >nul 2>&1
    if not errorlevel 1 (
        winget install -e --id Python.Python.3.12 --accept-package-agreements --accept-source-agreements --silent
        call :RefreshPath
        set "PATH=%LOCALAPPDATA%\Programs\Python\Python312;%LOCALAPPDATA%\Programs\Python\Python312\Scripts;%PATH%"
    ) else (
        echo [ERROR] Python 3.11+ is required and winget is unavailable.
        echo         Download from: https://www.python.org/downloads/
        pause
        exit /b 1
    )
)
where python >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python was installed but Windows has not refreshed PATH yet.
    echo         Please double-click RUN_STUDIO.bat one more time.
    pause
    exit /b 1
)
for /f "tokens=*" %%v in ('python --version 2^>^&1') do echo [OK] %%v

REM ── 2. Check / Install Node.js LTS ──────────────────────────────────────
where node >nul 2>&1
if errorlevel 1 (
    echo [INSTALL] Node.js not found. Installing Node.js LTS via winget...
    where winget >nul 2>&1
    if not errorlevel 1 (
        winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements --silent
        call :RefreshPath
        set "PATH=%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\nodejs;%PATH%"
    ) else (
        echo [ERROR] Node.js 20+ LTS is required and winget is unavailable.
        echo         Download from: https://nodejs.org/
        pause
        exit /b 1
    )
)
where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js was installed but Windows has not refreshed PATH yet.
    echo         Please double-click RUN_STUDIO.bat one more time.
    pause
    exit /b 1
)
for /f "tokens=*" %%v in ('node --version 2^>^&1') do echo [OK] Node.js %%v

REM ── 3. Check / Install FFmpeg ───────────────────────────────────────────
where ffmpeg >nul 2>&1
if errorlevel 1 (
    echo [INSTALL] FFmpeg not found on PATH. Installing via winget...
    where winget >nul 2>&1
    if not errorlevel 1 (
        winget install -e --id Gyan.FFmpeg --accept-package-agreements --accept-source-agreements --silent
        call :RefreshPath
    ) else (
        echo [NOTE] winget unavailable; backend will use bundled imageio-ffmpeg fallback.
    )
)
where ffmpeg >nul 2>&1
if not errorlevel 1 (
    echo [OK] System FFmpeg detected.
) else (
    echo [OK] FFmpeg fallback ^(imageio-ffmpeg^) will be used automatically.
)

REM ── 4. Detect System RAM and Set Safe Node Memory Limit (8GB RAM Ready) ─
set "RAM_GB=8"
powershell -NoProfile -Command "[math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)" >"%TEMP%\pvs_ram.txt" 2>nul
if exist "%TEMP%\pvs_ram.txt" (
    set /p RAM_GB=<"%TEMP%\pvs_ram.txt"
    del /q "%TEMP%\pvs_ram.txt" >nul 2>&1
)
if not defined RAM_GB set "RAM_GB=8"
echo [HW] Detected System RAM: %RAM_GB% GB
if %RAM_GB% LEQ 10 (
    set "NODE_OPTIONS=--max-old-space-size=2048"
    echo [HW] Low-RAM Optimization enabled ^(NODE_OPTIONS=--max-old-space-size=2048, max 2 render workers^).
)

REM ── 5. Setup Python Backend Virtual Environment ─────────────────────────
if not exist "backend\.venv\Scripts\python.exe" (
    echo.
    echo [SETUP 1/3] Creating Python virtual environment...
    python -m venv backend\.venv
    if errorlevel 1 (
        echo [ERROR] Failed to create Python virtual environment.
        pause
        exit /b 1
    )
)

echo [CHECK 1/3] Verifying backend Python dependencies...
backend\.venv\Scripts\python.exe -c "import fastapi, uvicorn, sqlalchemy, httpx, PIL, imageio_ffmpeg, edge_tts, pyttsx3, numpy, faster_whisper" >nul 2>&1
if errorlevel 1 (
    echo [INSTALL] Installing backend Python packages...
    backend\.venv\Scripts\python.exe -m pip install --upgrade pip --quiet
    backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
    if errorlevel 1 (
        echo [ERROR] Backend dependency installation failed.
        pause
        exit /b 1
    )
)
echo [OK] Backend Python dependencies ready.

if not exist "assets\sfx\manifest.json" (
    echo [SETUP] Generating local royalty-free SFX library ^(152 sounds^)...
    pushd backend
    .venv\Scripts\python.exe -m app.services.audio_synth.sfx --out ..\assets\sfx
    popd
)
if not exist "assets\bgm\airy_corporate.wav" (
    echo [SETUP] Generating local royalty-free BGM presets ^(5 tracks^)...
    pushd backend
    .venv\Scripts\python.exe -m app.services.audio_synth.bgm --samples ..\assets\bgm --duration 24
    popd
)
if not exist "renderer\public\grain.png" (
    echo [SETUP] Generating film-grain overlay texture...
    pushd backend
    .venv\Scripts\python.exe -c "from PIL import Image; import numpy as np; r=np.random.default_rng(3); c=(r.random((256,256))>0.5)*255; a=(r.random((256,256))**2*255); Image.fromarray(np.dstack([c,c,c,a]).astype('uint8'),'RGBA').save('../renderer/public/grain.png')"
    popd
)

REM ── 6. Setup Frontend (React + Vite) ────────────────────────────────────
set "NEED_FE_INSTALL=0"
if not exist "frontend\node_modules\vite" set "NEED_FE_INSTALL=1"
if not exist "frontend\node_modules\@fortawesome\fontawesome-free" set "NEED_FE_INSTALL=1"
if "%NEED_FE_INSTALL%"=="1" (
    echo.
    echo [SETUP 2/3] Installing Frontend dependencies...
    pushd frontend
    call npm install --no-audit --no-fund
    if errorlevel 1 (
        popd
        echo [ERROR] Frontend npm install failed.
        pause
        exit /b 1
    )
    popd
) else (
    echo [OK] Frontend dependencies ready.
)

REM ── 7. Setup Dual Renderer (Remotion + GSAP + HyperFrames) ──────────────
set "NEED_RENDERER_INSTALL=0"
if not exist "renderer\node_modules\@remotion\renderer" set "NEED_RENDERER_INSTALL=1"
if not exist "renderer\node_modules\gsap" set "NEED_RENDERER_INSTALL=1"

if "%NEED_RENDERER_INSTALL%"=="1" (
    echo.
    echo [SETUP 3/3] Installing Remotion + GSAP + HyperFrames renderer dependencies...
    pushd renderer
    call npm install --no-audit --no-fund
    if errorlevel 1 (
        echo [WARN] Standard install had an optional package warning; retrying core Remotion + GSAP...
        call npm install --omit=optional --no-audit --no-fund
        if errorlevel 1 (
            popd
            echo [ERROR] Renderer npm install failed.
            pause
            exit /b 1
        )
    )
    popd
) else (
    echo [OK] Remotion + GSAP renderer ready.
)

if exist "renderer\node_modules\.bin\hyperframes.cmd" (
    echo [OK] HyperFrames CLI detected and ready.
) else (
    echo [NOTE] HyperFrames HTML+GSAP export is ready ^(with automatic Remotion render fallback^).
)

REM ── 8. Free Stale Processes on Ports 8000 & 5173 ────────────────────────
for /f "tokens=5" %%p in ('netstat -aon ^| findstr ":8000 " ^| findstr "LISTENING"') do (
    echo [INFO] Stopping previous backend on port 8000 ^(PID %%p^)...
    taskkill /PID %%p /F >nul 2>&1
)
for /f "tokens=5" %%p in ('netstat -aon ^| findstr ":5173 " ^| findstr "LISTENING"') do (
    echo [INFO] Stopping previous frontend on port 5173 ^(PID %%p^)...
    taskkill /PID %%p /F >nul 2>&1
)

REM ── 9. Launch FastAPI Backend & Wait Until Ready ────────────────────────
echo.
echo [START] Launching FastAPI Backend on http://127.0.0.1:8000 ...
start "Product Video Studio API" cmd /k "cd /d "%~dp0backend" && .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000"

echo [WAIT] Waiting for Backend API to become ready...
set /a WAIT_TRIES=0
:WaitBackend
set /a WAIT_TRIES+=1
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8000/api/health' -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if not errorlevel 1 goto BackendReady
if %WAIT_TRIES% GEQ 20 (
    echo [WARN] Backend is still starting; opening Studio anyway...
    goto BackendReady
)
timeout /t 1 /nobreak >nul
goto WaitBackend

:BackendReady
echo [OK] Backend API is online!
echo [START] Opening browser at http://127.0.0.1:5173 ...
start "" "http://127.0.0.1:5173"

echo [START] Launching Vite Studio UI on http://127.0.0.1:5173 ...
echo         Keep this window open while using Product Video Studio.
echo.
cd /d "%~dp0frontend"
call npm run dev
if errorlevel 1 (
    echo.
    echo [ERROR] Frontend exited with an error. Check messages above.
    pause
)
exit /b 0

:RefreshPath
powershell -NoProfile -Command "[System.Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path','User')" >"%TEMP%\pvs_path.txt" 2>nul
if exist "%TEMP%\pvs_path.txt" (
    set /p REG_PATH=<"%TEMP%\pvs_path.txt"
    del /q "%TEMP%\pvs_path.txt" >nul 2>&1
    if defined REG_PATH set "PATH=!REG_PATH!;!PATH!"
)
exit /b 0
