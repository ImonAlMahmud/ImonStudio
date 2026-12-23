#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if [ ! -d backend/.venv ]; then
  ./install_unix.sh
fi

(cd backend && .venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000) &
API_PID=$!
trap 'kill $API_PID 2>/dev/null || true' EXIT

sleep 2
echo "Backend: http://127.0.0.1:8000/docs"
echo "Frontend: http://127.0.0.1:5173"
cd frontend && npm run dev
