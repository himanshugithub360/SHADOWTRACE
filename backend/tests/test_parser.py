import io
import zipfile
from datetime import datetime

import pytest

from app.chat_parser import ChatFileError, parse

WHEN = datetime(2025, 3, 25, 21, 41)


@pytest.mark.parametrize("stamp", [
    "25/03/25, 9:41 pm - ", "25/03/25, 9:41\u202fpm - ", "25/03/2025, 21:41 - ", "3/25/25, 9:41 PM - ",
    "25.03.25, 21:41 - ", "2025-03-25, 21:41 - ", "25/03/25, 9:41 p. m. - ",
    "[25/03/25, 9:41:07 PM] ", "[3/25/25, 9:41:07\u202fPM] ", "\u200e[25/03/2025, 21:41:07] ", "[25.03.25, 21:41:07] ",
])
def test_every_layout_gives_the_same_message(stamp):
    df = parse(f"{stamp}Asha: hello\nsecond line".encode()).df
    assert (df["date"][0], df["user"][0], df["message"][0]) == (WHEN, "Asha", "hello\nsecond line")


def test_midnight_and_noon():
    df = parse(b"25/03/25, 12:05 am - A: x\n25/03/25, 12:05 pm - A: y").df
    assert df["hour"].tolist() == [0, 12]


def test_ambiguous_dates_use_time_order():
    text = "\n".join(f"{m}/{d}/25, 10:00 - A: x" for m, d in [(1, 5), (1, 9), (2, 3), (3, 1)])
    parsed = parse(text.encode())
    assert (parsed.date_order, parsed.date_order_certain) == ("mdy", True)


def test_unclear_date_order_is_reported_and_can_be_overridden():
    text = b"03/04/25, 10:00 - A: x"
    assert parse(text).date_order_certain is False
    assert parse(text).df["date"][0] == datetime(2025, 4, 3, 10)
    assert parse(text, "mdy").df["date"][0] == datetime(2025, 3, 4, 10)


def test_iphone_media_and_notice():
    df = parse(
        "[25/03/25, 9:41:07 PM] Trip: \u200eMessages and calls are end-to-end encrypted.\n"
        "\u200e[25/03/25, 9:42:07 PM] Asha: \u200eimage omitted".encode()
    ).df
    assert df["user"].tolist() == ["group_notification", "Asha"]
    assert df["message"][1] == "<Media omitted>"


def test_zip():
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("photo.jpg", b"x")
        archive.writestr("_chat.txt", "[25/03/25, 21:41:07] Asha: नमस्ते")
    assert parse(buffer.getvalue()).df["message"][0] == "नमस्ते"


@pytest.mark.parametrize("raw", [b"", b"just some notes", b"PK\x03\x04broken", b"25/03/25, 21:41 - Asha left"])
def test_unusable_files(raw):
    with pytest.raises(ChatFileError):
        parse(raw)
