"""Backend settings. Every value can be changed with an environment variable
or in the project's .env file."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(PROJECT_ROOT / ".env")


def _int(name: str, default: int) -> int:
    return int(os.getenv(name, str(default)))


# Websites allowed to call this API from a browser (comma separated).
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if origin.strip()
]

MAX_UPLOAD_BYTES = _int("MAX_UPLOAD_MB", 50) * 1024 * 1024
MAX_ACTIVE_CHATS = _int("MAX_ACTIVE_CHATS", 50)
CHAT_IDLE_SECONDS = _int("CHAT_IDLE_MINUTES", 60) * 60
