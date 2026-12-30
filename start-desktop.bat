@echo off
setlocal EnableExtensions
cd /d "%~dp0"

REM Lightweight desktop mode: ensures dependencies & dist exist (via start.bat bootstrap if needed),
REM runs PromptForge server, then opens a borderless app window in Edge/Chrome.

curl -s -m 2 http://127.0.0.1:8765/api/health >nul 2>&1
if errorlevel 1 (
    echo [PromptForge] Starting local server...
    set "PF_NO_BROWSER=1"
    if exist ".venv\Scripts\python.exe" (
        start "PromptForge-Server" /min cmd /c "set PF_NO_BROWSER=1&& ""%~dp0start.bat"""
    ) else (
        echo First-time setup may take 1-3 minutes (installing Python packages and building frontend)...
        start "PromptForge-Setup" cmd /c "set PF_NO_BROWSER=1&& ""%~dp0start.bat"""
    )
    powershell -NoProfile -Command "for ($i=0; $i -lt 360; $i++) { try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8765/api/health' -TimeoutSec 2; if ($r.StatusCode -eq 200) { break } } catch {}; Start-Sleep -Milliseconds 500 }"
)

set "EDGE=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=C:\Program Files\Microsoft\Edge\Application\msedge.exe"
if exist "%EDGE%" (
    start "" "%EDGE%" --app=http://127.0.0.1:8765
) else (
    start "" http://127.0.0.1:8765
)
endlocal
