"""Turns an uploaded chat into the table every analysis works on.

WhatsApp exports are read here, other apps' files in other_apps.py.

The shared preprocessor.py understands one layout: Android, 12-hour clock,
two-digit year, day first. This module rewrites every other layout into that
one, then hands over to preprocessor.py, so both apps share the same columns.
"""
from __future__ import annotations

import io
import re
import zipfile
from dataclasses import dataclass
from datetime import datetime
from zoneinfo import ZoneInfo

import pandas as pd

from . import other_apps, settings
from .engine import data_layer, preprocessor


class ChatFileError(ValueError):
    """The file can't be used. The message is safe to show to the visitor."""


NOT_A_CHAT = (
    "We couldn't find any messages in this file. Upload the file your chat app made: "
    ".txt or .zip from WhatsApp, .json, .csv or .zip from other apps."
)
CHOOSE_JSON = "This download holds web pages, not data. Please ask the app for it again and choose JSON as the format."
TOO_LARGE = "The chats inside this .zip file are too large. Ask the app for messages only, or a shorter time."


class ChooseConversation(Exception):
    """The file holds several conversations: the visitor has to pick one."""

    def __init__(self, found: list[other_apps.Conversation]):
        self.options = [
            {"key": str(i), "name": c.name, "messages": len(c.messages), "last_date": c.messages[-1][0].date()}
            for i, c in enumerate(found[:300])
        ]

_STAMP = (
    r"(\d{1,4})[/.\-](\d{1,2})[/.\-](\d{2,4}),?\s+"
    r"(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*(?:([ap])\.?\s?m\.?)?"
)
_HEADER = re.compile(rf"^(?:\[{_STAMP}\]\s?|{_STAMP}\s+-\s)", re.IGNORECASE)
_MARKS = "\u200e\u200f\ufeff"
_IPHONE_MEDIA = re.compile(
    r"^(?:image|video|audio|sticker|gif|document|contact card|video note) omitted$", re.IGNORECASE
)
_ENCRYPTION_NOTICE = re.compile(r"messages and calls are end-to-end encrypted", re.IGNORECASE)


@dataclass
class ParsedChat:
    df: pd.DataFrame
    date_order: str       # "dmy", "mdy" or "ymd"
    date_order_certain: bool


def read_text(raw: bytes) -> str:
    """Decode an upload. iPhone exports arrive as a .zip holding _chat.txt."""
    if raw[:4] == b"PK\x03\x04":
        try:
            with zipfile.ZipFile(io.BytesIO(raw)) as archive:
                texts = [i for i in archive.infolist() if i.filename.lower().endswith(".txt")]
                if not texts:
                    raise ChatFileError(NOT_A_CHAT)
                chosen = next((i for i in texts if i.filename.lower().endswith("_chat.txt")), texts[0])
                with archive.open(chosen) as member:
                    # Read one byte past the limit: declared sizes can't be trusted.
                    raw = member.read(settings.MAX_UPLOAD_BYTES + 1)
        except (zipfile.BadZipFile, RuntimeError, NotImplementedError, EOFError) as exc:
            raise ChatFileError("This .zip file couldn't be opened. Please export the chat again.") from exc
        if len(raw) > settings.MAX_UPLOAD_BYTES:
            raise ChatFileError("The chat inside this .zip file is too large.")
    return data_layer.decode_uploaded_chat(raw)[0]


def _split(text: str) -> list[tuple[tuple, str]]:
    """[(date parts, message body)], keeping multi-line messages together."""
    entries: list[tuple[tuple, list[str]]] = []
    for line in re.split(r"\r\n|\n|\r", text):
        clean = line.lstrip(_MARKS)
        match = _HEADER.match(clean)
        if match:
            groups = match.groups()
            parts = groups[:6] if groups[0] is not None else groups[6:]
            entries.append((parts, [clean[match.end():]]))
        elif entries:
            entries[-1][1].append(line)
    return [(parts, "\n".join(lines)) for parts, lines in entries]


def _to_datetime(parts: tuple, order: str) -> datetime | None:
    first, second, third, hour, minute, meridiem = parts
    positions = {"dmy": (third, second, first), "mdy": (third, first, second), "ymd": (first, second, third)}
    year, month, day = (int(value) for value in positions[order])
    hour = int(hour)
    if meridiem:
        hour = hour % 12 + (12 if meridiem.lower() == "p" else 0)
    try:
        return datetime(year + 2000 if year < 100 else year, month, day, hour, int(minute))
    except ValueError:
        return None


def _detect_order(entries: list) -> tuple[str, bool]:
    """Is 03/04/25 the 3rd of April or March 4th? Returns (order, certain)."""
    firsts = [int(parts[0]) for parts, _ in entries]
    seconds = [int(parts[1]) for parts, _ in entries]
    if max(firsts) > 31:
        return "ymd", True
    if max(firsts) > 12:
        return "dmy", True
    if max(seconds) > 12:
        return "mdy", True

    # Every number is 12 or less. Messages are saved in time order, so the
    # reading that jumps backwards less often is the right one.
    def backward_jumps(order: str) -> int:
        dates = [d for d in (_to_datetime(parts, order) for parts, _ in entries) if d]
        return sum(1 for before, after in zip(dates, dates[1:]) if after < before)

    dmy, mdy = backward_jumps("dmy"), backward_jumps("mdy")
    if dmy == mdy:
        return "dmy", False
    return ("dmy" if dmy < mdy else "mdy"), True


def _clean_body(body: str) -> str:
    body = body.translate({ord(mark): None for mark in _MARKS}).strip()
    name, separator, message = body.partition(": ")
    if separator:
        if _ENCRYPTION_NOTICE.search(message):
            return message  # iPhone writes this notice as if a person sent it
        if _IPHONE_MEDIA.match(message.strip()):
            return f"{name}: <Media omitted>"
    return body


def _other_app(raw: bytes, timezone: str) -> list[other_apps.Conversation]:
    """Conversations from any app but WhatsApp. Empty if this looks like a WhatsApp export."""
    try:
        zone = ZoneInfo(timezone)
    except (ValueError, OSError, KeyError):
        zone = ZoneInfo("UTC")
    if raw[:4] != b"PK\x03\x04":
        looks_right = raw.lstrip(b"\xef\xbb\xbf \r\n\t")[:1] == b"{" or other_apps.CSV_HEADER.match(raw)
        return other_apps.read_file(raw, zone) if looks_right else []
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            if any(re.search(r"(?:^|/)(?:_chat|WhatsApp .+)\.txt$", name) for name in archive.namelist()):
                return []
            return other_apps.read_zip(archive, settings.MAX_UPLOAD_BYTES, zone)
    except other_apps.HtmlExport as exc:
        raise ChatFileError(CHOOSE_JSON) from exc
    except other_apps.TooLarge as exc:
        raise ChatFileError(TOO_LARGE) from exc
    except (zipfile.BadZipFile, RuntimeError, NotImplementedError, EOFError):
        return []  # read_text explains what is wrong with the file


def _table(messages: list[tuple[datetime, str, str]]) -> pd.DataFrame:
    # preprocessor.py makes the date columns; names and texts go in afterwards, so nothing
    # written in a message can be mistaken for the start of another one.
    stamps = (f"{when:%d/%m/%y, %I:%M} {'pm' if when.hour >= 12 else 'am'} - x: x" for when, _, _ in messages)
    df = preprocessor.preprocess("\n".join(stamps))
    df["user"] = [" ".join(str(who).split()) or "Unknown" for _, who, _ in messages]
    df["message"] = [text.replace("@", " ") for _, _, text in messages]
    return df


def _finish(df: pd.DataFrame) -> pd.DataFrame:
    df = data_layer._optimize_dtypes(df)
    # Names stay plain text: as a pandas category, WhatsApp's own notices and
    # filtered-out people would reappear in results as participants with no data.
    df["user"] = df["user"].astype(object)
    return df


def parse(raw: bytes, date_order: str = "auto", timezone: str = "UTC", conversation: str | None = None) -> ParsedChat:
    found = _other_app(raw, timezone)
    if found:
        if len(found) > 1 and conversation is None:
            raise ChooseConversation(found)
        chosen = int(conversation) if conversation and conversation.isdecimal() else 0
        if chosen >= len(found):
            raise ChatFileError("That conversation isn't in this file. Please choose again.")
        return ParsedChat(_finish(_table(found[chosen].messages)), "dmy", True)

    entries = _split(read_text(raw))
    if not entries:
        raise ChatFileError(NOT_A_CHAT)

    order, certain = _detect_order(entries) if date_order == "auto" else (date_order, True)

    lines = []
    for parts, body in entries:
        when = _to_datetime(parts, order)
        if when is not None:
            lines.append(f"{when.strftime('%d/%m/%y, %I:%M')} {'pm' if when.hour >= 12 else 'am'} - {_clean_body(body)}")
    if not lines:
        raise ChatFileError("The dates in this chat couldn't be read. Try choosing a different date order.")

    df = _finish(preprocessor.preprocess("\n".join(lines)))
    if (df["user"] == "group_notification").all():
        raise ChatFileError("This chat has no messages from people, only WhatsApp notices.")
    return ParsedChat(df, order, certain)


def switch_dates(parsed: ParsedChat) -> ParsedChat:
    """Read 03/04 the other way round. Only for uncertain dates: there every day and month is 12 or less,
    so each date exists both ways and the file isn't needed again."""
    df = parsed.df
    turned = [(when.replace(month=when.day, day=when.month), who, text)
              for when, who, text in zip(df["date"].dt.to_pydatetime(), df["user"], df["message"])]
    return ParsedChat(_finish(_table(turned)), "mdy" if parsed.date_order == "dmy" else "dmy", False)
