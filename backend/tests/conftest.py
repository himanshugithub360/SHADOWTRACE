import os
import random
from datetime import datetime, timedelta

# Tests must never contact an AI provider, even if .env holds real keys.
for name in ("GOOGLE_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY", "MISTRAL_API_KEY"):
    os.environ[name] = ""

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.store import store

PEOPLE = ["Asha", "Ben", "Chitra"]
LINES = [
    "good morning everyone 😊", "are we still going to the beach trip on Saturday?",
    "yes! I booked the train tickets already", "I love this plan, thank you so much ❤️",
    "this traffic is terrible, I hate it", "check this https://youtu.be/abc123",
    "<Media omitted>", "kya kar rahe ho yaar", "can you send me the train tickets please?",
    "the beach trip was amazing 😂😂", "you are such an idiot", "meeting moved to 5 tomorrow",
]


def sample_messages(count=400):
    rng = random.Random(7)
    when = datetime(2024, 11, 20, 8, 0)
    out = []
    for _ in range(count):
        when += timedelta(minutes=rng.choice([1, 2, 5, 20, 90, 400]))
        out.append((when, rng.choice(PEOPLE), rng.choice(LINES)))
    return out


def android(messages):
    notice = f"{messages[0][0]:%d/%m/%y, %I:%M} am - Messages and calls are end-to-end encrypted."
    return "\n".join([notice] + [
        f"{w:%d/%m/%y, %I:%M}\u202f{'pm' if w.hour >= 12 else 'am'} - {who}: {text}" for w, who, text in messages
    ])


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client
    store.clear()


@pytest.fixture
def upload(client):
    def _upload(text, name="chat.txt", **form):
        data = text if isinstance(text, bytes) else text.encode()
        return client.post("/api/chats", files={"file": (name, data)}, data=form)
    return _upload


@pytest.fixture
def chat(client, upload):
    """An uploaded sample chat: (base url, auth headers, source messages)."""
    messages = sample_messages()
    body = upload(android(messages)).json()
    return f"/api/chats/{body['chat_id']}", {"Authorization": f"Bearer {body['token']}"}, messages
