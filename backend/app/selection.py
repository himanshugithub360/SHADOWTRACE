"""Shared request pieces: finding the caller's chat and applying filters."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Annotated, Literal

import pandas as pd
from fastapi import Depends, HTTPException, Query
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .engine import config, utils
from .store import Chat, store

EVERYONE = "Overall"  # the name the shared modules use for "all participants"

Month = Literal["January", "February", "March", "April", "May", "June", "July",
                "August", "September", "October", "November", "December"]
Day = Literal["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

_bearer = HTTPBearer(auto_error=False, description="The token returned when the chat was uploaded.")


def current_chat(
    chat_id: str, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> Chat:
    chat = store.get(chat_id, credentials.credentials) if credentials else None
    if chat is None:
        # The same answer for "missing" and "not yours", so ids can't be probed.
        raise HTTPException(404, "This chat is no longer available. Please upload it again.")
    return chat


CurrentChat = Annotated[Chat, Depends(current_chat)]


def participants(chat: Chat) -> list[str]:
    users = chat.parsed.df["user"]
    return sorted(str(u) for u in users[users != config.GROUP_NOTIFICATION_USER].unique())


def require_person(chat: Chat, person: str) -> str:
    if person not in participants(chat):
        raise HTTPException(422, f"There is no participant called {person!r} in this chat.")
    return person


@dataclass
class Selection:
    chat: Chat
    person: str              # a participant, or EVERYONE
    everyone: pd.DataFrame   # date and time filters applied, all participants
    df: pd.DataFrame         # the same, narrowed to `person`


def selection(
    chat: CurrentChat,
    person: Annotated[str | None, Query(description="One participant. Leave out for everyone.")] = None,
    years: Annotated[list[int] | None, Query()] = None,
    months: Annotated[list[Month] | None, Query()] = None,
    days: Annotated[list[Day] | None, Query()] = None,
    date_from: date | None = None,
    date_to: date | None = None,
    hour_from: Annotated[int, Query(ge=0, le=23)] = 0,
    hour_to: Annotated[int, Query(ge=0, le=23)] = 23,
) -> Selection:
    if person is not None:
        require_person(chat, person)
    df = chat.parsed.df
    dates = (date_from or df["only_date"].min(), date_to or df["only_date"].max())
    everyone = utils.apply_filters(
        df, years=years, months=months, days=days, date_range=dates, hour_range=(hour_from, hour_to),
    )
    own = everyone[everyone["user"] == person] if person else everyone
    if own.empty:
        raise HTTPException(422, "No messages match these filters.")
    return Selection(chat, person or EVERYONE, everyone, own)


CurrentSelection = Annotated[Selection, Depends(selection)]
