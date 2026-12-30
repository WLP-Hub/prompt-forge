@echo off
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo [PromptForge] Creating Python virtual environment...
    python -m venv .venv
)

if not exist "frontend\dist\index.html" (
    echo [PromptForge] Building frontend (requires Node.js and pnpm)...
    cd frontend
    call pnpm install
    call pnpm build
    cd ..
)

echo [PromptForge] Starting server at http://127.0.0.1:8765
.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8765
