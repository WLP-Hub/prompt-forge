#!/usr/bin/env bash
# PromptForge launcher for macOS / Linux
set -euo pipefail

cd "$(dirname "$0")"

echo "=========================================="
echo "  PromptForge - Local Server Launcher"
echo "=========================================="

# 1. Find Python 3.11+
PYTHON_BIN=""
for candidate in python3 python; do
  if command -v "$candidate" >/dev/null 2>&1; then
    if "$candidate" -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)' 2>/dev/null; then
      PYTHON_BIN="$candidate"
      break
    fi
  fi
done

if [ -z "$PYTHON_BIN" ]; then
  echo "[ERROR] Python 3.11+ not found. Please install it first: https://www.python.org/downloads/"
  exit 1
fi

# 2. Create virtual environment
if [ ! -x ".venv/bin/python" ]; then
  echo "[1/4] Creating Python virtual environment (.venv)..."
  "$PYTHON_BIN" -m venv .venv
fi

# 3. Install backend dependencies if missing
if ! .venv/bin/python -c "import fastapi, uvicorn, httpx, keyring, yaml, pydantic" >/dev/null 2>&1; then
  echo "[2/4] Installing backend Python dependencies (first run may take 1-2 min)..."
  if [ -n "${PIP_INDEX_URL:-}" ]; then
    .venv/bin/python -m pip install -r backend/requirements.txt -i "$PIP_INDEX_URL"
  else
    .venv/bin/python -m pip install -r backend/requirements.txt
  fi
else
  echo "[2/4] Backend dependencies OK."
fi

# 4. Build frontend if dist is missing
if [ ! -f "frontend/dist/index.html" ]; then
  echo "[3/4] Building frontend (requires Node.js 20+ and pnpm)..."
  if command -v pnpm >/dev/null 2>&1; then
    (cd frontend && pnpm install && pnpm build)
  elif command -v corepack >/dev/null 2>&1; then
    (cd frontend && corepack pnpm install && corepack pnpm build)
  else
    echo "[ERROR] pnpm not found. Run 'npm install -g pnpm' (or 'corepack enable') and retry."
    exit 1
  fi
fi
echo "[4/4] Frontend build OK."

# Open browser after a short delay (best-effort)
(
  sleep 2
  if command -v open >/dev/null 2>&1; then
    open "http://127.0.0.1:8765"
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "http://127.0.0.1:8765" >/dev/null 2>&1 || true
  fi
) &

echo "Starting PromptForge at http://127.0.0.1:8765 (Press Ctrl+C to stop)"
exec .venv/bin/python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8765
