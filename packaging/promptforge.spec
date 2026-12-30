# -*- mode: python ; coding: utf-8 -*-
# PyInstaller spec for PromptForge Windows single-file portable exe.
# Run from repository root:
#   .venv/Scripts/python.exe -m PyInstaller --noconfirm packaging/promptforge.spec

import os
from PyInstaller.utils.hooks import collect_submodules, copy_metadata

block_cipher = None

ROOT_DIR = os.path.abspath(os.path.join(SPECPATH, '..'))
BACKEND_DIR = os.path.join(ROOT_DIR, 'backend')
DIST_DIR = os.path.join(ROOT_DIR, 'frontend', 'dist')

hiddenimports = (
    collect_submodules('uvicorn')
    + collect_submodules('keyring')
    + collect_submodules('yaml')
    + [
        'mcp_server',
        'app.main',
        'app.routes_eval',
        'app.gateway.llm',
        'keyring.backends.Windows',
        'keyring.backends.fail',
        'httptools',
        'websockets',
        'wsproto',
        'h11',
        'anyio',
        'anyio._backends._asyncio',
        'sniffio',
    ]
)

datas = [
    (DIST_DIR, 'frontend/dist'),
] + copy_metadata('keyring')

a = Analysis(
    [os.path.join(BACKEND_DIR, 'portable_entry.py')],
    pathex=[BACKEND_DIR],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=['pytest', '_pytest', 'tkinter', 'unittest'],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.zipfiles,
    a.datas,
    [],
    name='PromptForge',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=True,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)
