@echo off
cd /d "%~dp0\.."
if not exist backend\.venv python -m venv backend\.venv
call backend\.venv\Scripts\activate
pip install -r backend\requirements.txt
start "Product Video Studio API" cmd /k "cd backend && .venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000"
cd frontend
call npm install
call npm run dev
