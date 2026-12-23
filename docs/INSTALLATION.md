# Installation & Troubleshooting Guide

## Requirements
- Windows 10/11 (or Linux / macOS)
- Python 3.11+ on PATH
- Node.js 20+ & npm on PATH
- FFmpeg (optional — `imageio-ffmpeg` provides a local fallback binary automatically)

## Clean Installation
1. Run `install_windows.bat` (Windows) or `./install_unix.sh` (Linux/macOS).
2. Run `start_windows.bat` or `./start_unix.sh`.
3. Visit `http://127.0.0.1:5173`.

## Troubleshooting
- **Backend port 8000 already in use**: Close any existing `uvicorn` terminal window before restarting.
- **Remotion render fails on first run**: Remotion automatically downloads its headless Chromium shell on the first render; ensure internet access is available once, after which rendering is 100% offline.
- **FFmpeg missing**: Open **Settings → Environment Diagnostics** to verify the detected FFmpeg path, or set a custom `ffmpeg.exe` path in Settings.
- **ElevenLabs returns 401**: Double-check your API key in **Settings → ElevenLabs AI Voice API** and click **Test Connection**.
