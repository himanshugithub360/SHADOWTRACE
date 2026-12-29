import csv
import io
import time
from collections import Counter

import pandas as pd
import pytest

from app import settings
from app.chat_parser import parse
from app.engine import ai_helper, config
from app.store import store

from .conftest import PEOPLE, android, sample_messages

ANALYSIS = ["overview", "activity", "people", "conversations", "mood", "topics", "quick-summary", "safety", "language"]


def test_upload_describes_the_chat(client, chat):
    url, auth, messages = chat
    body = client.get(url, headers=auth).json()
    assert body["message_count"] == len(messages)
    assert body["participants"] == PEOPLE
    assert body["first_date"] == messages[0][0].date().isoformat()
    assert "token" not in body


def test_unsure_dates_can_be_switched(client, upload):
    text = "\n".join(["03/04/24, 10:15 am - Asha: hello @all", "03/04/24, 10:20 am - Asha added Ben",
                      "04/04/24, 9:05 pm - Ben: hi: there"])
    body = upload(text).json()
    url, auth = f"/api/chats/{body['chat_id']}", {"Authorization": f"Bearer {body['token']}"}
    assert (body["date_order_certain"], body["first_date"], body["last_date"]) == (False, "2024-04-03", "2024-04-04")
    client.get(f"{url}/overview", headers=auth)
    turned = client.post(f"{url}/switch-dates", headers=auth).json()
    assert (turned["first_date"], turned["last_date"]) == ("2024-03-04", "2024-04-04")
    # the same as reading the file again in that order
    expected = parse(text.encode(), "mdy").df
    kept = store.get(body["chat_id"], body["token"]).parsed.df
    pd.testing.assert_frame_equal(kept, expected, check_categorical=False, check_dtype=False)
    days = client.get(f"{url}/overview", headers=auth).json()["daily"]
    assert days[0]["date"][:10] == "2024-03-04"
    assert client.post(f"{url}/switch-dates", headers=auth).json()["first_date"] == "2024-04-03"


def test_clear_dates_are_not_switched(client, chat):
    url, auth, _ = chat
    assert client.post(f"{url}/switch-dates", headers=auth).status_code == 409


def test_bad_uploads(upload, monkeypatch):
    response = upload("shopping list")
    assert response.status_code == 422 and "WhatsApp" in response.json()["detail"]
    monkeypatch.setattr(settings, "MAX_UPLOAD_BYTES", 100)
    assert upload("x" * 200).status_code == 413
    assert upload("x" * 200_000).status_code == 413


def test_chats_are_private(client, chat, upload):
    url, auth, _ = chat
    other = upload(android(sample_messages(5))).json()
    for headers in ({}, {"Authorization": "Bearer wrong"}, {"Authorization": f"Bearer {other['token']}"}):
        assert client.get(f"{url}/overview", headers=headers).status_code == 404
        assert client.delete(url, headers=headers).status_code == 404
    assert client.get(url, headers=auth).status_code == 200


def test_delete_removes_the_chat_and_its_results(client, chat):
    url, auth, _ = chat
    client.get(f"{url}/overview", headers=auth)
    held = next(iter(store._chats.values()))
    assert held.cache
    assert client.delete(url, headers=auth).status_code == 204
    assert not held.cache and not store._chats
    assert client.get(url, headers=auth).status_code == 404


def test_idle_chats_expire(client, chat):
    url, auth, _ = chat
    next(iter(store._chats.values())).last_used = time.monotonic() - settings.CHAT_IDLE_SECONDS - 1
    assert client.get(url, headers=auth).status_code == 404


def test_full_server_refuses_new_chats(upload, chat, monkeypatch):
    monkeypatch.setattr(settings, "MAX_ACTIVE_CHATS", 1)
    assert upload(android(sample_messages(5))).status_code == 503


@pytest.mark.parametrize("person", [None, "Asha"])
def test_every_analysis_endpoint_answers(client, chat, person):
    url, auth, _ = chat
    params = {"person": person} if person else {}
    for name in ANALYSIS:
        response = client.get(f"{url}/{name}", headers=auth, params=params)
        assert response.status_code == 200, (name, response.text)
        # The sample chat has no spam in it.
        empty = [k for k, v in response.json().items() if v in (None, [], {}) and k != "spam_messages"]
        assert not empty, (name, empty)


def test_numbers_match_the_source(client, chat):
    url, auth, messages = chat
    per_person = Counter(who for _, who, _ in messages)

    people = client.get(f"{url}/people", headers=auth).json()["participants"]
    assert {p["name"]: p["messages"] for p in people} == per_person

    asha = client.get(f"{url}/overview", headers=auth, params={"person": "Asha"}).json()
    assert asha["totals"]["messages"] == per_person["Asha"]
    assert asha["totals"]["media"] == sum(1 for _, w, t in messages if w == "Asha" and t == "<Media omitted>")

    activity = client.get(f"{url}/activity", headers=auth, params={"person": "Asha"}).json()
    hours = Counter(w.hour for w, who, _ in messages if who == "Asha")
    assert {h["hour"]: h["messages"] for h in activity["by_hour"]} == {h: hours[h] for h in range(24)}
    assert sum(sum(row["hours"]) for row in activity["heatmap"]) == per_person["Asha"]


def test_spam_links_and_large_chat_sampling(client, upload, monkeypatch):
    from app import engine
    from app.routes import analysis
    monkeypatch.setattr(engine, "MAX_LANGUAGE_MESSAGES", 20)
    monkeypatch.setattr(analysis, "MAX_TOPIC_MESSAGES", 30)
    text = android(sample_messages(60)) + "\n" + "\n".join(
        ["01/01/26, 10:00 am - Ben: WIN CASH NOW http://a.com http://b.com"] * 3)
    body = upload(text).json()
    url, auth = f"/api/chats/{body['chat_id']}", {"Authorization": f"Bearer {body['token']}"}
    assert client.get(f"{url}/safety", headers=auth).json()["spam_messages"][0]["user"] == "Ben"
    assert client.get(f"{url}/language", headers=auth).json()["languages_messages_checked"] == 20
    assert client.get(f"{url}/topics", headers=auth).json()["topics_messages_checked"] == 30
    links = 6 + sum("https://" in t for _, _, t in sample_messages(60))
    assert client.get(f"{url}/overview", headers=auth).json()["totals"]["links"] == links


def test_filters(client, chat):
    url, auth, messages = chat
    params = {"hour_from": 9, "hour_to": 11, "days": ["Monday", "Tuesday"], "person": "Ben"}
    expected = sum(1 for w, who, _ in messages if who == "Ben" and 9 <= w.hour <= 11 and w.weekday() < 2)
    assert expected
    body = client.get(f"{url}/overview", headers=auth, params=params).json()
    assert body["totals"]["messages"] == expected
    assert client.get(f"{url}/overview", headers=auth, params={"person": "Nobody"}).status_code == 422
    assert client.get(f"{url}/overview", headers=auth, params={"years": 1999}).status_code == 422


def test_compare_and_search(client, chat):
    url, auth, messages = chat
    rows = client.get(f"{url}/people/compare", headers=auth, params={"a": "Asha", "b": "Ben"}).json()
    sent = Counter(who for _, who, _ in messages)
    assert rows[0] == {"metric": "Messages", "Asha": sent["Asha"], "Ben": sent["Ben"]}
    assert client.get(f"{url}/people/compare", headers=auth, params={"a": "Asha", "b": "Asha"}).status_code == 422
    found = client.get(f"{url}/messages", headers=auth, params={"q": "BEACH", "limit": 3}).json()
    assert found["total"] == sum("beach" in text for _, _, text in messages)
    assert len(found["messages"]) == 3
    assert client.get(f"{url}/messages", headers=auth, params={"q": "(["}).json()["total"] == 0


def test_search_patterns(client, chat, upload):
    url, auth, messages = chat
    get = lambda **params: client.get(f"{url}/messages", headers=auth, params={"pattern": True, **params})
    assert get(q=r"^(yes|meeting)\b").json()["total"] == sum(t.startswith(("yes", "meeting")) for _, _, t in messages)
    ben = sum(w == "Ben" and "beach" in t for _, w, t in messages)
    assert get(q="bea.h", person="Ben").json()["total"] == ben
    assert get(q="([").status_code == 422
    slow = upload("25/03/25, 21:41 - Asha: " + "a" * 60 + "!").json()
    auth = {"Authorization": f"Bearer {slow['token']}"}
    started = time.monotonic()
    client.get(f"/api/chats/{slow['chat_id']}/messages", headers=auth, params={"pattern": True, "q": "(a|aa)+$"})
    assert time.monotonic() - started < 5


def test_words_and_periods(client, chat):
    url, auth, messages = chat
    get = lambda path, **params: client.get(f"{url}/{path}", headers=auth, params=params)
    talk = get("conversations", frequency="M").json()
    assert sum(row["replies"] for row in talk["reply_spread"]) == talk["replies"]["reply_count"]
    assert set(talk["conversations_started"][0]["values"]) <= {"Asha", "Ben", "Chitra"}
    assert talk["conversations_started"][0]["period"].startswith("2024-11")
    assert {"train", "tickets"} <= {w["word"] for w in get("words/similar", word="booked").json()["words"]}
    assert 0 < get("words/similar", word="train", other="tickets").json()["similarity"] <= 1
    assert get("words/similar", word="nosuchword").json() == {"words": []}
    assert get("words/similar", word="nosuchword", other="train").json() == {"similarity": None}
    assert len(get("topics", keyword_count=5).json()["keywords"]) == 5
    assert set(get("topics", only="topics").json()) == {"topics", "topics_messages_checked"}
    assert "topics" not in get("topics", only="words").json()
    assert get("topics", method="keybert").status_code in (200, 422)


def test_downloads(client, upload):
    body = upload("25/03/25, 21:41 - Asha: =1+1\n25/03/25, 21:42 - Ben: hi नमस्ते 😊").json()
    url, auth = f"/api/chats/{body['chat_id']}", {"Authorization": f"Bearer {body['token']}"}
    for kind, magic in {"csv": b"date,", "xlsx": b"PK", "pdf": b"%PDF"}.items():
        response = client.get(f"{url}/export", headers=auth, params={"format": kind})
        assert response.status_code == 200 and response.content.startswith(magic)
        if kind == "csv":
            assert list(csv.DictReader(io.StringIO(response.text)))[0]["message"] == "'=1+1"
    assert client.get(f"{url}/wordcloud.png", headers=auth).content.startswith(b"\x89PNG")


def test_ai_without_keys(client, chat):
    url, auth, _ = chat
    assert client.get("/api/ai/status").json() == {"available": False, "answers_from": [], "search_uses": []}
    exact = client.post(f"{url}/ai/ask", headers=auth, json={"question": "Who talks the most?"}).json()
    assert exact["used_ai"] is False and exact["answer"]
    assert client.post(f"{url}/ai/ask", headers=auth, json={"question": "What was the trip about?"}).status_code == 503
    assert client.post(f"{url}/ai/summary", headers=auth).status_code == 503
    assert client.post(f"{url}/ai/quality", headers=auth).json()["narrative"] is None

    hits = client.post(f"{url}/ai/search", headers=auth, json={"query": "beach trip"}).json()
    assert "beach" in hits[0]["text"]
    assert not config.VECTOR_STORE_DIR.exists()  # message text never reaches the disk


def test_ai_with_a_provider(client, chat, monkeypatch):
    from langchain_core.language_models.fake_chat_models import FakeListChatModel
    monkeypatch.setitem(config.PROVIDER_API_KEYS, "gemini", "test")
    monkeypatch.setattr(ai_helper, "_build_provider_client",
                        lambda *a, **k: FakeListChatModel(responses=["They went to the beach."]))
    url, auth, _ = chat
    body = client.post(f"{url}/ai/ask", headers=auth, json={"question": "Where did they go on the trip?"}).json()
    assert body["answer"] == "They went to the beach." and body["used_ai"] and body["sources"]
    for name, params, data in [
        ("summary", {"period": "week"}, None), ("insights", {}, None), ("recommendations", {}, None),
        ("highlights", {}, None), ("personality", {"person": "Asha"}, None),
        ("friendship", {}, {"person_a": "Asha", "person_b": "Ben"}), ("quality", {"explain": True}, None),
    ]:
        response = client.post(f"{url}/ai/{name}", headers=auth, params=params, json=data)
        assert response.status_code == 200, (name, response.text)

    pair = {"me": "Asha", "other": "Ben"}
    advice = client.post(f"{url}/ai/coach", headers=auth, json={**pair, "question": "Is {everything} fine?"})
    assert advice.json() == {"text": "They went to the beach."}
    assert client.post(f"{url}/ai/coach", headers=auth, json={**pair, "other": "Asha", "question": "?"}).status_code == 422
    monkeypatch.setattr(ai_helper, "_build_provider_client",
                        lambda *a, **k: FakeListChatModel(responses=['1. "Sure!"\n2. See you there.\n3) Maybe Sunday?']))
    replies = client.post(f"{url}/ai/reply", headers=auth, json={**pair, "message": "Are you coming?", "tone": "calm"}).json()
    assert replies == {"to": "Are you coming?", "replies": ["Sure!", "See you there.", "Maybe Sunday?"]}
    assert client.post(f"{url}/ai/reply", headers=auth, json=pair).json()["to"]

    def broken(*args, **kwargs):
        raise ai_helper.AIRequestError(ai_helper.QUOTA_EXHAUSTED_MESSAGE)
    monkeypatch.setattr(ai_helper, "_cached_ai_request", broken)
    # The score alone never contacts the provider.
    assert client.post(f"{url}/ai/quality", headers=auth).json()["narrative"] is None
    assert client.post(f"{url}/ai/insights", headers=auth).status_code == 503


def test_ai_requests_have_a_time_limit_and_a_backup_model(monkeypatch):
    from app import engine
    engine._build_provider_client.clear()
    for provider in config.PROVIDER_PRIORITY:
        monkeypatch.setitem(config.PROVIDER_API_KEYS, provider, "test")
        client = engine._build_provider_client(provider)
        limit = getattr(client, "request_timeout", None) or getattr(client, "timeout", None)
        assert limit == config.AI_REQUEST_TIMEOUT_SECONDS, provider
    engine._build_provider_client.clear()


def test_backup_model_takes_over_when_the_main_one_is_busy(monkeypatch):
    from app import engine
    monkeypatch.setattr(engine, "_main_model_busy_until", 0.0)
    calls = []

    class Model:
        def __init__(self, name, fails):
            self.name, self.fails = name, fails

        def invoke(self, _messages):
            calls.append(self.name)
            if self.fails:
                raise RuntimeError("503 overloaded")
            return self.name

    client = engine._with_backup(Model("main", True), Model("backup", False))
    assert [client.invoke("hi"), client.invoke("hi")] == ["backup", "backup"]
    assert calls == ["main", "backup", "backup"]  # the busy model is not tried twice


def test_only_the_frontend_may_call_from_a_browser(client):
    allowed = client.get("/api/health", headers={"Origin": "http://localhost:3000"})
    assert allowed.headers["access-control-allow-origin"] == "http://localhost:3000"
    blocked = client.get("/api/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in blocked.headers
