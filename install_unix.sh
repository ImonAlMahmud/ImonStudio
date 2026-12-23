#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

echo "=== Product Video Studio - Installer ==="
command -v python3 >/dev/null 2>&1 || { echo "[ERROR] python3 is required."; exit 1; }
command -v node >/dev/null 2>&1 || { echo "[ERROR] node is required."; exit 1; }

echo "[1/3] Python backend..."
if [ ! -d backend/.venv ]; then python3 -m venv backend/.venv; fi
source backend/.venv/bin/activate
pip install --upgrade pip
pip install -r backend/requirements.txt

echo "[2/3] Frontend..."
(cd frontend && npm install --no-audit --no-fund)

echo "[3/3] Remotion renderer..."
(cd renderer && npm install --no-audit --no-fund)

echo "[SUCCESS] Run ./start_unix.sh to launch."
