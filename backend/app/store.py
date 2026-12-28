"""Uploaded chats, held in memory only.

Nothing is written to disk. A chat disappears when its owner deletes it, when
it has not been used for CHAT_IDLE_MINUTES, or when the server restarts. Because
of this the API must run as a single process (one uvicorn worker).
"""
from __future__ import annotations

import hashlib
import secrets
import threading
import time
from dataclasses import dataclass, field

from . import settings
from .chat_parser import ParsedChat


class StoreFull(Exception):
    pass


@dataclass
class Chat:
    id: str
    token_hash: bytes
    filename: str
    parsed: ParsedChat
    last_used: float
    cache: dict = field(default_factory=dict)


def _hash(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


class ChatStore:
    def __init__(self) -> None:
        self._chats: dict[str, Chat] = {}
        self._lock = threading.Lock()

    def add(self, filename: str, parsed: ParsedChat) -> tuple[Chat, str]:
        """Returns the chat and its secret token. Only a hash of it is kept."""
        self.remove_expired()
        token = secrets.token_urlsafe(32)
        chat = Chat(secrets.token_urlsafe(12), _hash(token), filename, parsed, time.monotonic())
        with self._lock:
            if len(self._chats) >= settings.MAX_ACTIVE_CHATS:
                raise StoreFull
            self._chats[chat.id] = chat
        return chat, token

    def get(self, chat_id: str, token: str) -> Chat | None:
        self.remove_expired()
        with self._lock:
            chat = self._chats.get(chat_id)
            if chat is None or not secrets.compare_digest(chat.token_hash, _hash(token)):
                return None
            chat.last_used = time.monotonic()
            return chat

    def delete(self, chat_id: str) -> None:
        with self._lock:
            chat = self._chats.pop(chat_id, None)
        if chat:
            chat.cache.clear()

    def remove_expired(self) -> None:
        cutoff = time.monotonic() - settings.CHAT_IDLE_SECONDS
        with self._lock:
            expired = [c.id for c in self._chats.values() if c.last_used < cutoff]
        for chat_id in expired:
            self.delete(chat_id)

    def clear(self) -> None:
        for chat_id in list(self._chats):
            self.delete(chat_id)


store = ChatStore()
