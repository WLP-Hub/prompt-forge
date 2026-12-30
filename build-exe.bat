@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Build PromptForge Portable EXE

echo ==========================================
echo   Build PromptForge Portable EXE
echo ==========================================

if not exist ".venv\Scripts\python.exe" (
    python -m venv .venv
)
".venv\Scripts\python.exe" -m pip install -r backend\requirements.txt pyinstaller

cd frontend
call pnpm install
call pnpm build
cd ..

".venv\Scripts\python.exe" -m PyInstaller --noconfirm --clean packaging\promptforge.spec
if errorlevel 1 (
    echo [ERROR] PyInstaller build failed.
    pause
    exit /b 1
)

echo.
echo Build succeeded: %cd%\dist\PromptForge.exe
pause
