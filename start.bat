@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title PromptForge Server

echo ==========================================
echo   PromptForge - Local Server Launcher
echo ==========================================

REM 1. Check Python
where python >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python not found in PATH.
    echo Please install Python 3.11+ from https://www.python.org/downloads/ ^(check "Add to PATH"^).
    pause
    exit /b 1
)

REM 2. Create virtual environment if missing
if not exist ".venv\Scripts\python.exe" (
    echo [1/4] Creating Python virtual environment (.venv)...
    python -m venv .venv
    if errorlevel 1 (
        echo [ERROR] Failed to create virtual environment.
        pause
        exit /b 1
    )
)

REM 3. Install backend dependencies if missing
".venv\Scripts\python.exe" -c "import fastapi, uvicorn, httpx, keyring, yaml, pydantic" >nul 2>&1
if errorlevel 1 (
    echo [2/4] Installing backend Python dependencies (first run may take 1-2 min)...
    if defined PIP_INDEX_URL (
        ".venv\Scripts\python.exe" -m pip install -r backend\requirements.txt -i "%PIP_INDEX_URL%"
    ) else (
        ".venv\Scripts\python.exe" -m pip install -r backend\requirements.txt
    )
    if errorlevel 1 (
        echo [ERROR] pip install failed. Check your network/proxy, or set PIP_INDEX_URL mirror.
        pause
        exit /b 1
    )
) else (
    echo [2/4] Backend dependencies OK.
)

REM 4. Build frontend if dist is missing
if not exist "frontend\dist\index.html" (
    echo [3/4] Building frontend (requires Node.js 20+ and pnpm)...
    where pnpm >nul 2>&1
    if errorlevel 1 (
        where corepack >nul 2>&1
        if not errorlevel 1 (
            echo pnpm not found, trying via corepack...
            call corepack enable
            call corepack pnpm --version >nul 2>&1
            if not errorlevel 1 (
                cd frontend
                call corepack pnpm install && call corepack pnpm build
                cd ..
                goto :check_dist
            )
        )
        echo [ERROR] pnpm not found. Run "npm install -g pnpm" and retry.
        pause
        exit /b 1
    )
    cd frontend
    call pnpm install
    if errorlevel 1 (
        cd ..
        echo [ERROR] pnpm install failed.
        pause
        exit /b 1
    )
    call pnpm build
    cd ..
)
:check_dist
if not exist "frontend\dist\index.html" (
    echo [ERROR] Frontend build did not produce frontend\dist\index.html.
    pause
    exit /b 1
)
echo [4/4] Frontend build OK.

REM Open browser shortly after server starts (skip when invoked by start-desktop.bat)
if not defined PF_NO_BROWSER (
    start "" cmd /c "timeout /t 2 /nobreak >nul & start http://127.0.0.1:8765"
)

echo Starting PromptForge at http://127.0.0.1:8765 (Press Ctrl+C to stop)
".venv\Scripts\python.exe" -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8765
