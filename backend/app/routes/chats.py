"""Uploading, describing and deleting a chat."""
from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse

from .. import settings
from ..chat_parser import ChatFileError, ChooseConversation, parse, switch_dates
from ..engine import config, utils
from ..selection import CurrentChat, participants
from ..serialize import clean
from ..store import Chat, StoreFull, store

router = APIRouter(prefix="/api/chats", tags=["Chats"])


def describe(chat: Chat) -> dict:
    df = chat.parsed.df
    options = utils.get_filter_options(df)
    return {
        "chat_id": chat.id,
        "filename": chat.filename,
        "message_count": int((df["user"] != config.GROUP_NOTIFICATION_USER).sum()),
        "participants": participants(chat),
        "first_date": clean(options["min_date"]),
        "last_date": clean(options["max_date"]),
        "filters": {"years": clean(options["years"]), "months": options["months"], "days": options["days"]},
        "date_order": chat.parsed.date_order,
        # False means 03/04 could be either way round: let the visitor confirm it.
        "date_order_certain": chat.parsed.date_order_certain,
        "expires_after_idle_minutes": settings.CHAT_IDLE_SECONDS // 60,
    }


@router.post("", status_code=201, summary="Upload a chat from WhatsApp or another app")
def upload_chat(
    file: Annotated[UploadFile, File()],
    date_order: Annotated[Literal["auto", "dmy", "mdy", "ymd"], Form()] = "auto",
    timezone: Annotated[str, Form(max_length=64)] = "UTC",
    conversation: Annotated[str | None, Form(max_length=8)] = None,
):
    """A file with several conversations in it answers 200 with `choose`, a list to pick from.
    Nothing is kept then: send the file again with that conversation's `key`."""
    raw = file.file.read(settings.MAX_UPLOAD_BYTES + 1)
    if len(raw) > settings.MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"This file is larger than {settings.MAX_UPLOAD_BYTES // 1024 // 1024} MB.")
    try:
        parsed = parse(raw, date_order, timezone, conversation)
    except ChooseConversation as exc:
        return JSONResponse(jsonable_encoder({"choose": exc.options}))
    except ChatFileError as exc:
        raise HTTPException(422, str(exc)) from exc
    try:
        chat, token = store.add(file.filename or "chat.txt", parsed)
    except StoreFull as exc:
        raise HTTPException(503, "ShadowTrace is busy right now. Please try again in a few minutes.") from exc
    return {**describe(chat), "token": token}


@router.get("/{chat_id}", summary="Chat details and the available filters")
def get_chat(chat: CurrentChat) -> dict:
    return describe(chat)


@router.post("/{chat_id}/switch-dates", summary="Read 03/04 the other way round, when the file doesn't tell")
def switch_chat_dates(chat: CurrentChat) -> dict:
    if chat.parsed.date_order_certain:
        raise HTTPException(409, "The dates in this chat are clear, so there is nothing to switch.")
    chat.parsed = switch_dates(chat.parsed)
    chat.cache.clear()
    return describe(chat)


@router.delete("/{chat_id}", status_code=204, summary="Delete the chat and everything computed from it")
def delete_chat(chat: CurrentChat) -> None:
    store.delete(chat.id)
