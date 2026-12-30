@echo off
setlocal
cd /d "%~dp0"

REM Lightweight desktop mode: runs PromptForge server if needed, then opens a borderless app window in Edge/Chrome.
curl -s -m 2 http://127.0.0.1:8765/api/health >nul 2>&1
if errorlevel 1 (
    echo [PromptForge] Starting local server in background...
    if exist ".venv\Scripts\python.exe" (
        start "PromptForge-Server" /min cmd /c ""%~dp0.venv\Scripts\python.exe" -m uvicorn app.main:app --app-dir "%~dp0backend" --host 127.0.0.1 --port 8765"
    ) else (
        start "PromptForge-Server" /min cmd /c "python -m uvicorn app.main:app --app-dir "%~dp0backend" --host 127.0.0.1 --port 8765"
    )
    powershell -NoProfile -Command "for ($i=0; $i -lt 40; $i++) { try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8765/api/health' -TimeoutSec 2; if ($r.StatusCode -eq 200) { break } } catch {}; Start-Sleep -Milliseconds 500 }"
)

set "EDGE=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=C:\Program Files\Microsoft\Edge\Application\msedge.exe"
if exist "%EDGE%" (
    start "" "%EDGE%" --app=http://127.0.0.1:8765
) else (
    start "" http://127.0.0.1:8765
)
endlocal
