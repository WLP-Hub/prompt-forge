from __future__ import annotations

import os
from pathlib import Path

APP_NAME = "PromptForge"
APP_VERSION = "0.3.0"


def get_data_dir() -> Path:
    custom = os.environ.get("PROMPT_FORGE_HOME")
    base = Path(custom).expanduser() if custom else Path.home() / ".prompt-forge"
    base.mkdir(parents=True, exist_ok=True)
    return base


def get_skills_dir() -> Path:
    custom = os.environ.get("WORKBUDDY_SKILLS_DIR")
    if custom:
        return Path(custom).expanduser()
    return Path.home() / ".workbuddy" / "skills"
