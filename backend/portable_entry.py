"""Standalone Windows portable entry point for PyInstaller packaging.

Usage:
    PromptForge.exe                 # start local server + open desktop app window
    PromptForge.exe --port 8765     # custom port
    PromptForge.exe --no-browser    # only start server (no window opened)
    PromptForge.exe --mcp           # run MCP stdio server (used by Claude Code / Cursor / WorkBuddy)
"""
from __future__ import annotations

import multiprocessing
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

for _stream in (sys.stdout, sys.stderr):
    try:
        if _stream is not None and hasattr(_stream, "reconfigure"):
            _stream.reconfigure(errors="replace")
    except Exception:
        pass


def _run_mcp() -> None:
    # stdout 必须只输出 MCP JSON-RPC 报文，禁止打印任何横幅日志
    from mcp_server import main as mcp_main

    mcp_main()


def _is_port_open(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.4)
        return s.connect_ex(("127.0.0.1", port)) == 0


def _is_promptforge_alive(port: int) -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=1.5) as r:
            return r.status == 200 and b"PromptForge" in r.read(300)
    except Exception:
        return False


def _pick_port(preferred: int) -> int:
    for p in range(preferred, preferred + 30):
        if not _is_port_open(p):
            return p
    return preferred


def _find_edge() -> str | None:
    candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        shutil.which("msedge"),
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    ]
    for c in candidates:
        if c and Path(c).exists():
            return str(c)
    return None


def _open_window(url: str) -> None:
    browser = _find_edge()
    try:
        if browser:
            subprocess.Popen([browser, f"--app={url}"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        else:
            webbrowser.open(url)
    except Exception:
        webbrowser.open(url)


def _watch_and_open(port: int) -> None:
    url = f"http://127.0.0.1:{port}"
    deadline = time.time() + 30
    while time.time() < deadline:
        if _is_promptforge_alive(port):
            _open_window(url)
            return
        time.sleep(0.3)


def main() -> None:
    multiprocessing.freeze_support()

    # MCP 子进程模式优先处理：stdout 绝不能有额外输出
    if "--mcp" in sys.argv:
        _run_mcp()
        return

    argv = sys.argv[1:]
    preferred_port = 8765
    if "--port" in argv:
        idx = argv.index("--port")
        if idx + 1 < len(argv):
            try:
                preferred_port = int(argv[idx + 1])
            except ValueError:
                pass
    no_browser = "--no-browser" in argv

    print("=" * 52)
    print("   PromptForge · 提示词锻造工坊 (绿色便携版)")
    print("=" * 52)

    # 若本机已有一个 PromptForge 正在运行，直接打开它的窗口，避免重复占用端口和模型配置
    if _is_promptforge_alive(preferred_port):
        print(f"检测到 PromptForge 已在 http://127.0.0.1:{preferred_port} 运行，正在直接打开窗口…")
        if not no_browser:
            _open_window(f"http://127.0.0.1:{preferred_port}")
        return

    port = _pick_port(preferred_port)
    os.environ.setdefault("PROMPT_FORGE_URL", f"http://127.0.0.1:{port}")

    # 定位前端静态页面（PyInstaller 解压目录或源码目录）
    if getattr(sys, "frozen", False):
        base = Path(getattr(sys, "_MEIPASS", Path(sys.executable).resolve().parent))
        dist_dir = base / "frontend" / "dist"
    else:
        backend_dir = Path(__file__).resolve().parent
        sys.path.insert(0, str(backend_dir))
        dist_dir = backend_dir.parent / "frontend" / "dist"
    os.environ["PROMPT_FORGE_DIST_DIR"] = str(dist_dir)

    import uvicorn
    from app.main import app

    url = f"http://127.0.0.1:{port}"
    print(f"正在启动本地服务：{url}")
    if not no_browser:
        print("稍后将自动弹出应用窗口…")
    print("-" * 52)
    print("提示：")
    print("  · 本窗口需保持打开以维持服务运行，直接关闭本窗口即可完全退出。")
    print("  · 模型 API Key 只保存在你本机的系统钥匙串/本地配置目录中。")
    print("  · 第一次使用请在界面右上角「模型设置」里填入 API Key 或选本地 Ollama。")
    print("-" * 52)

    if not no_browser:
        t = threading.Thread(target=_watch_and_open, args=(port,), daemon=True)
        t.start()

    config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning", access_log=False)
    server = uvicorn.Server(config)
    server.run()


if __name__ == "__main__":
    main()
