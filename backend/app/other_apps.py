"""Reads the files Instagram, Messenger, Snapchat, LinkedIn, Telegram and Google Chat give people.

Unlike a WhatsApp export, one of these files can hold every conversation someone
has, so reading it gives a list of conversations to choose from.
"""
from __future__ import annotations

import csv
import io
import json
import re
import zipfile
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone, tzinfo

MEDIA = "<Media omitted>"
CSV_HEADER = re.compile(rb'^(?:\xef\xbb\xbf)?\s*"?CONVERSATION ID"?\s*,', re.IGNORECASE)

# Where each app keeps its messages inside the .zip
_KNOWN = re.compile(
    r"(?:^|/)(?:messages/.+/message_\d+\.json|chat_history\.json|result\.json|messages\.csv|google chat/.+/messages\.json)$",
    re.IGNORECASE,
)
_META_NOTICE = re.compile(r"^(?:liked a message|reacted .{1,24} to (?:your|a) message)\s*$", re.IGNORECASE)
_META_ATTACHMENT = re.compile(r"^.{1,80} sent an attachment\.$")


@dataclass
class Conversation:
    name: str
    messages: list[tuple[datetime, str, str]]  # when, who, text; oldest first


class HtmlExport(ValueError):
    """The visitor downloaded web pages to look at, not data."""


class TooLarge(ValueError):
    pass


def find_files(archive: zipfile.ZipFile) -> list[zipfile.ZipInfo]:
    files = [i for i in archive.infolist() if not i.is_dir()]
    known = [i for i in files if _KNOWN.search(i.filename)]
    if known:
        return known
    # Messenger names the files of its encrypted chats after the people in them
    found = [i for i in files if i.filename.lower().endswith(".json")]
    if not found and any(re.search(r"messages?.*\.html$|chat_history.*\.html$", i.filename, re.I) for i in files):
        raise HtmlExport
    return found


def read_zip(archive: zipfile.ZipFile, limit: int, zone: tzinfo) -> list[Conversation]:
    pieces: dict[str, list[Conversation]] = defaultdict(list)
    for info in find_files(archive):
        with archive.open(info) as member:
            raw = member.read(limit + 1)  # declared sizes can't be trusted
        limit -= len(raw)
        if limit < 0:
            raise TooLarge
        # long chats are split: message_1.json, message_2.json, all in one folder
        split = re.search(r"/message_\d+\.json$", info.filename, re.IGNORECASE)
        for n, found in enumerate(read_file(raw, zone)):
            pieces[info.filename.rpartition("/")[0] if split else f"{info.filename}#{n}"].append(found)
    return _tidy([Conversation(p[0].name, [m for c in p for m in c.messages]) for p in pieces.values()])


def read_file(raw: bytes, zone: tzinfo) -> list[Conversation]:
    if CSV_HEADER.match(raw):
        return _tidy(_linkedin(raw, zone))
    try:
        data = json.loads(raw)
    except (ValueError, RecursionError):
        return []
    try:
        return _tidy(_from_json(data, zone))
    except (AttributeError, TypeError, KeyError):  # right names, unexpected contents
        return []


def _tidy(found: list[Conversation]) -> list[Conversation]:
    for conversation in found:
        conversation.messages.sort(key=lambda m: m[0])
    return sorted((c for c in found if c.messages), key=lambda c: -len(c.messages))


def _from_json(data, zone: tzinfo) -> list[Conversation]:
    if not isinstance(data, dict):
        return []
    messages = data.get("messages")
    if isinstance(messages, list):
        sample = next((m for m in messages if isinstance(m, dict)), {})
        if "sender_name" in sample or "senderName" in sample:
            return [_meta(data, zone)]
        if "created_date" in sample or "creator" in sample:
            return [_google(messages, zone)]
        return [_telegram(data)]
    if isinstance(data.get("chats"), dict):
        return [_telegram(chat) for chat in data["chats"].get("list", [])]
    if data and all(isinstance(v, list) for v in data.values()):
        return [_snapchat(key, rows, zone) for key, rows in data.items()]
    return []


def _named(title: str | None, messages: list) -> str:
    people = list(dict.fromkeys(who for _, who, _ in messages))
    return title or ", ".join(people[:4]) + (" and others" if len(people) > 4 else "")


def _local(when: datetime, zone: tzinfo) -> datetime:
    return when.replace(tzinfo=timezone.utc).astimezone(zone).replace(tzinfo=None)


def _stamp(milliseconds, zone: tzinfo) -> datetime | None:
    try:
        return datetime.fromtimestamp(float(milliseconds) / 1000, zone).replace(tzinfo=None)
    except (ValueError, OverflowError, OSError, TypeError):
        return None


def _utc(text: str, layout: str, zone: tzinfo) -> datetime | None:
    try:
        return _local(datetime.strptime(re.sub(r"\s+", " ", text).strip(), layout), zone)
    except (ValueError, OverflowError):
        return None


def _repair(text: str) -> str:
    """Instagram and Facebook write each UTF-8 byte as its own letter: "RenÃ©e" is Renée."""
    try:
        return text.encode("latin-1").decode("utf-8")
    except UnicodeError:
        return text


def _meta(data: dict, zone: tzinfo) -> Conversation:
    """Instagram and Messenger. Messenger's encrypted chats use senderName, text and timestamp instead."""
    out = []
    for m in data["messages"]:
        if m.get("is_unsent") or m.get("isUnsent"):
            continue
        when = _stamp(m.get("timestamp_ms", m.get("timestamp")), zone)
        text = _repair(m.get("content") or m.get("text") or "").strip()
        media = any(m.get(k) for k in ("photos", "videos", "audio_files", "files", "gifs", "sticker", "share", "media"))
        if when is None or _META_NOTICE.match(text):
            continue
        if not text or _META_ATTACHMENT.match(text):
            if not text and not media:
                continue
            text = MEDIA
        who = _repair(m.get("sender_name") or m.get("senderName") or "") or "Unknown"
        out.append((when, who, text))
    return Conversation(_named(_repair(data.get("title") or data.get("threadName") or ""), out), out)


def _snapchat(key: str, rows: list, zone: tzinfo) -> Conversation:
    out, title = [], None
    for m in rows:
        if "From" not in m or "Created" not in m:
            continue
        when = _utc(m["Created"], "%Y-%m-%d %H:%M:%S UTC", zone)
        kind = str(m.get("Media Type") or "TEXT").upper()
        text = str(m.get("Content") or "").strip() if kind == "TEXT" else MEDIA
        title = title or m.get("Conversation Title")
        if when and text and not kind.startswith("STATUS"):
            out.append((when, m["From"] or "Unknown", text))
    return Conversation(title or key, out)


def _telegram(chat: dict) -> Conversation:
    out = []
    for m in chat.get("messages", []):
        if m.get("type") != "message":
            continue
        parts = m.get("text") or ""
        if isinstance(parts, list):  # links and bold words come as separate pieces
            parts = "".join(p if isinstance(p, str) else p.get("text", "") for p in parts)
        if not parts.strip() and not any(k in m for k in ("photo", "file", "media_type")):
            continue
        try:
            when = datetime.fromisoformat(m["date"])  # already in the visitor's own time
        except (KeyError, ValueError):
            continue
        out.append((when.replace(tzinfo=None), m.get("from") or "Deleted account", parts.strip() or MEDIA))
    return Conversation(_named(chat.get("name"), out), out)


def _google(messages: list, zone: tzinfo) -> Conversation:
    out = []
    for m in messages:
        when = _utc(m.get("created_date") or "", "%A, %B %d, %Y at %I:%M:%S %p UTC", zone)
        text = (m.get("text") or "").strip() or (MEDIA if m.get("attached_files") else "")
        if when and text:
            out.append((when, (m.get("creator") or {}).get("name") or "Unknown", text))
    return Conversation(_named(None, out), out)


def _linkedin(raw: bytes, zone: tzinfo) -> list[Conversation]:
    chats: dict[str, list] = defaultdict(list)
    titles: dict[str, str] = {}
    csv.field_size_limit(10_000_000)
    rows = csv.DictReader(io.StringIO(raw.decode("utf-8-sig", "replace"), newline=""))
    rows.fieldnames = [(name or "").strip().upper() for name in rows.fieldnames or []]
    try:
        for row in rows:
            when = _utc(row.get("DATE") or "", "%Y-%m-%d %H:%M:%S UTC", zone)
            text = (row.get("CONTENT") or "").strip() or (MEDIA if row.get("ATTACHMENTS") else "")
            if when and text and (row.get("FOLDER") or "").upper() != "SPAM":
                key = row.get("CONVERSATION ID") or ""
                chats[key].append((when, (row.get("FROM") or "").strip() or "Unknown", text))
                titles[key] = titles.get(key) or row.get("CONVERSATION TITLE") or ""
    except csv.Error:
        pass  # keep what could be read
    return [Conversation(_named(titles[key], messages), messages) for key, messages in chats.items()]
