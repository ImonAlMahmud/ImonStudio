#!/usr/bin/env bash
set -e
cd "$(dirname "$0")/.."
if [ ! -d backend/.venv ]; then python3 -m venv backend/.venv; fi
source backend/.venv/bin/activate
pip install -r backend/requirements.txt
(cd backend && ../backend/.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000) &
API_PID=$!
trap 'kill $API_PID 2>/dev/null || true' EXIT
cd frontend
npm install
npm run dev
