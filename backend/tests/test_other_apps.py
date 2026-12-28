import io
import json
import zipfile
from datetime import datetime

import pytest

from app.chat_parser import ChatFileError, ChooseConversation, parse

MS = 1742919060000  # 25 March 2025, 16:11 UTC, 21:41 in India
INDIA = "Asia/Kolkata"
WHEN = datetime(2025, 3, 25, 21, 41)


def meta(name="Asha", text="hello", **extra):
    return {"title": "Trip", "messages": [{"sender_name": name, "timestamp_ms": MS, "content": text, **extra}]}


def zipped(files):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name, data in files.items():
            archive.writestr(name, data if isinstance(data, str) else json.dumps(data))
    return buffer.getvalue()


CSV = (
    "CONVERSATION ID,CONVERSATION TITLE,FROM,SENDER PROFILE URL,TO,RECIPIENT PROFILE URLS,DATE,SUBJECT,CONTENT,FOLDER,ATTACHMENTS\n"
    '1,,Asha,,Ben,,2025-03-25 16:11:00 UTC,,"hello",INBOX,\n'
)
SNAP = {"Created": "2025-03-25 16:11:00 UTC", "From": "Asha", "Content": "hello", "Media Type": "TEXT"}
TELEGRAM = {"name": "Trip", "type": "private_group", "id": 1, "messages": [
    {"id": 1, "type": "service", "date": "2025-03-25T21:40:00", "action": "create_group"},
    {"id": 2, "type": "message", "date": "2025-03-25T21:41:00", "from": "Asha", "text": ["he", {"type": "bold", "text": "llo"}]},
]}
GOOGLE = {"messages": [{"creator": {"name": "Asha"}, "created_date": "Tuesday, March 25, 2025 at 4:11:00\u202fPM UTC", "text": "hello"}]}
SECRET = {"participants": ["Asha", "Ben"], "threadName": "Trip", "messages": [
    {"senderName": "Asha", "text": "hello", "timestamp": MS, "type": "text", "isUnsent": False}]}


@pytest.mark.parametrize("raw", [
    json.dumps(meta()).encode(),
    json.dumps(SECRET).encode(),
    json.dumps({"asha01": [SNAP]}).encode(),
    json.dumps(TELEGRAM).encode(),
    json.dumps({"chats": {"list": [TELEGRAM]}}).encode(),
    json.dumps(GOOGLE).encode(),
    CSV.encode(),
    b"\xef\xbb\xbf" + CSV.encode(),
    zipped({"your_instagram_activity/messages/inbox/trip_1/message_1.json": meta(), "a/followers_1.json": []}),
    zipped({"json/chat_history.json": {"asha01": [SNAP]}, "json/friends.json": {"Friends": []}}),
    zipped({"Takeout/Google Chat/Groups/DM 1/messages.json": GOOGLE}),
    zipped({"messages.csv": CSV, "Connections.csv": "x"}),
    zipped({"Asha_1.json": SECRET}),
], ids=["instagram", "encrypted", "snapchat", "telegram", "telegram-all", "google", "linkedin", "linkedin-bom",
        "instagram-zip", "snapchat-zip", "google-zip", "linkedin-zip", "encrypted-zip"])
def test_every_app_gives_the_same_message(raw):
    df = parse(raw, timezone=INDIA).df
    assert len(df) == 1
    assert (df["date"][0], df["user"][0], df["message"][0]) == (WHEN, "Asha", "hello")


def test_meta_letters_media_and_notices():
    chat = meta("RenÃ©e", "Ã©tÃ© ð\x9f\x98\x82")
    chat["messages"] += [
        {"sender_name": "Ben", "timestamp_ms": MS + 1, "photos": [{"uri": "x"}]},
        {"sender_name": "Ben", "timestamp_ms": MS + 2, "content": "Ben sent an attachment."},
        {"sender_name": "Ben", "timestamp_ms": MS + 3, "content": "Liked a message"},
        {"sender_name": "Ben", "timestamp_ms": MS + 4, "content": "gone", "is_unsent": True},
    ]
    df = parse(json.dumps(chat).encode()).df
    assert df["user"][0] == "Renée" and df["message"][0] == "été 😂"
    assert df["message"].tolist()[1:] == ["<Media omitted>"] * 2


def test_split_chat_is_joined_oldest_first():
    early = meta(text="first")
    early["messages"][0]["timestamp_ms"] -= 600000
    raw = zipped({"messages/inbox/a/message_1.json": meta(text="second"), "messages/inbox/a/message_2.json": early})
    assert parse(raw).df["message"].tolist() == ["first", "second"]


def test_a_message_cannot_pretend_to_be_another():
    text = "look:\n01/01/20, 9:00 am - Ben: I did it"
    df = parse(json.dumps(meta(text=text)).encode()).df
    assert df["user"].tolist() == ["Asha"] and df["message"][0] == text


def test_choosing_a_conversation():
    raw = json.dumps({"asha01": [SNAP], "ben02": [{**SNAP, "From": "Ben"}, SNAP]}).encode()
    with pytest.raises(ChooseConversation) as caught:
        parse(raw)
    assert [(o["key"], o["name"], o["messages"]) for o in caught.value.options] == [("0", "ben02", 2), ("1", "asha01", 1)]
    assert len(parse(raw, conversation="0").df) == 2
    with pytest.raises(ChatFileError):
        parse(raw, conversation="9")


def test_html_download_says_what_to_do():
    with pytest.raises(ChatFileError, match="JSON"):
        parse(zipped({"your_instagram_activity/messages/inbox/a/message_1.html": "<html>"}))


@pytest.mark.parametrize("raw", [b"{}", b'{"a": 1}', b'{"messages": [1]}', b'{"messages": []}', b'{"a": [1]}', b"{" * 9999,
                                 b'{"chats": {"list": [1]}}', b"CONVERSATION ID,DATE\n1,x"])
def test_broken_files(raw):
    with pytest.raises(ChatFileError):
        parse(raw)


def test_api_choose_then_analyse(client, upload):
    rows = [{**SNAP, "Created": f"2025-03-{d:02d} {h:02d}:11:00 UTC", "From": who, "Content": text}
            for d in range(1, 20) for h, who, text in [(9, "Asha", "train tickets @ noon"), (10, "Ben", "love this 😂")]]
    raw = json.dumps({"asha01": rows, "ben02": [SNAP]}).encode()
    first = upload(raw, "chat_history.json")
    assert first.status_code == 200 and first.json()["choose"][0]["messages"] == 38
    done = upload(raw, "chat_history.json", conversation="0", timezone=INDIA)
    assert done.status_code == 201
    chat = done.json()
    url, headers = f"/api/chats/{chat['chat_id']}", {"Authorization": f"Bearer {chat['token']}"}
    for part in ("overview", "activity", "people", "conversations", "mood", "topics", "language", "safety", "quick-summary"):
        assert client.get(f"{url}/{part}", headers=headers).status_code == 200, part
    hours = client.get(f"{url}/activity", headers=headers).json()["by_hour"]
    assert {h["hour"] for h in hours if h["messages"]} == {14, 15}
