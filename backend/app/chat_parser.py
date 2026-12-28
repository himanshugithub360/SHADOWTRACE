"""Reads WhatsApp exports from Android and iPhone.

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

import pandas as pd

from . import settings
from .engine import data_layer, preprocessor


class ChatFileError(ValueError):
    """The file can't be used. The message is safe to show to the visitor."""


NOT_A_CHAT = (
    "We couldn't find any WhatsApp messages in this file. In WhatsApp, open the chat, "
    "choose Export chat, then upload the .txt or .zip file it creates."
)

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


def parse(raw: bytes, date_order: str = "auto") -> ParsedChat:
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

    df = data_layer._optimize_dtypes(preprocessor.preprocess("\n".join(lines)))
    # Names stay plain text: as a pandas category, WhatsApp's own notices and
    # filtered-out people would reappear in results as participants with no data.
    df["user"] = df["user"].astype(object)
    if (df["user"] == "group_notification").all():
        raise ChatFileError("This chat has no messages from people, only WhatsApp notices.")
    return ParsedChat(df, order, certain)
