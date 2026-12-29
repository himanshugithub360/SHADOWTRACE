"""AI features. These send chat text to the configured AI provider."""
from __future__ import annotations

import logging
import re
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from .. import relationship
from ..coach_prompts import COACH_PROMPT, REPLY_PROMPT
from ..engine import ai_helper, config
from ..selection import EVERYONE, CurrentSelection, Selection, require_person
from ..serialize import clean
from ..streamlit_stub import use_cache
from .analysis import pair

logger = logging.getLogger("uvicorn.error")

status_router = APIRouter(prefix="/api/ai", tags=["AI"])
router = APIRouter(prefix="/api/chats/{chat_id}/ai", tags=["AI"])


class Turn(BaseModel):
    question: str = Field(max_length=2000)
    answer: str = Field(max_length=20000)


class Question(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    history: list[Turn] = Field(default=[], max_length=50)


class SearchQuery(BaseModel):
    query: str = Field(min_length=1, max_length=500)
    limit: int = Field(default=10, ge=1, le=30)


class Pair(BaseModel):
    person_a: str
    person_b: str


class CoachQuestion(BaseModel):
    me: str
    other: str
    question: str = Field(min_length=1, max_length=2000)
    history: list[Turn] = Field(default=[], max_length=50)


class ReplyWish(BaseModel):
    me: str
    other: str
    message: str = Field(default="", max_length=2000, description="Empty: the other person's last message")
    goal: str = Field(default="", max_length=500)
    tone: Literal["warm", "honest", "playful", "calm", "firm"] = "warm"


@status_router.get("/status", summary="Is AI set up, and which companies may receive chat text?")
def ai_status() -> dict:
    keys = config.PROVIDER_API_KEYS
    return {
        "available": ai_helper.is_ai_configured(),
        "answers_from": [p for p, ready in ai_helper.configured_providers_status().items() if ready],
        # Search by meaning sends the messages to one of these; with neither
        # configured it runs entirely on this server.
        "search_uses": [p for p in config.EMBEDDING_PROVIDER_PRIORITY if keys.get(p)],
    }


def _require_ai() -> None:
    if not ai_helper.is_ai_configured():
        raise HTTPException(503, "AI features are not set up on this server yet.")


def _checked(text: str) -> str:
    """ai_helper reports failures as ordinary text; turn those into errors."""
    if ai_helper._is_error_message(text) or text.endswith("returned an empty response."):
        # The visitor gets a general message; the owner needs the cause (a wrong key, no quota).
        logger.warning("AI request failed: %s", text)
        raise HTTPException(503, "The AI service couldn't answer right now. Please try again in a moment.")
    return text


def _index_key(sel: Selection) -> str:
    return ai_helper.rag._fingerprint(sel.df)


@router.post("/ask")
def ask(sel: CurrentSelection, body: Question) -> dict:
    with use_cache(sel.chat.cache):
        # Simple counting questions are answered here, without any AI.
        exact = ai_helper.try_deterministic_answer(body.question, sel.person, sel.df)
        if exact is not None:
            return {"answer": exact, "used_ai": False, "sources": []}
        _require_ai()
        key = _index_key(sel)
        answer = _checked(ai_helper.ask_question(
            body.question, sel.person, sel.df,
            chat_history=[(turn.question, turn.answer) for turn in body.history], fingerprint=key,
        ))
        # Cached by the call above, so this does not search a second time.
        sources = ai_helper.rag.retrieve(sel.df, body.question, fingerprint=key)
        return {"answer": answer, "used_ai": True, "sources": clean(sources)}


@router.post("/search", summary="Find messages by meaning")
def search(sel: CurrentSelection, body: SearchQuery) -> list[dict]:
    with use_cache(sel.chat.cache):
        return clean(ai_helper.semantic_search(sel.df, body.query, k=body.limit, fingerprint=_index_key(sel)))


_SUMMARIES = {
    "all": ai_helper.ai_chat_summary,
    "day": ai_helper.ai_daily_summary,
    "week": ai_helper.ai_weekly_summary,
    "month": ai_helper.ai_monthly_summary,
}


@router.post("/summary")
def summary(sel: CurrentSelection, period: Literal["all", "day", "week", "month"] = "all") -> dict:
    _require_ai()
    with use_cache(sel.chat.cache):
        return {"text": _checked(_SUMMARIES[period](sel.person, sel.df))}


@router.post("/insights")
def insights(sel: CurrentSelection) -> dict:
    _require_ai()
    with use_cache(sel.chat.cache):
        return {"text": _checked(ai_helper.generate_insights(sel.person, sel.df))}


@router.post("/recommendations")
def recommendations(sel: CurrentSelection) -> dict:
    _require_ai()
    with use_cache(sel.chat.cache):
        return {"text": _checked(ai_helper.ai_recommendations(sel.person, sel.df))}


@router.post("/highlights")
def highlights(sel: CurrentSelection) -> dict:
    _require_ai()
    with use_cache(sel.chat.cache):
        return {"text": _checked(ai_helper.conversation_highlights(sel.person, sel.df))}


@router.post("/personality")
def personality(sel: CurrentSelection) -> dict:
    if sel.person == EVERYONE:
        raise HTTPException(422, "Choose one person first, using the person filter.")
    _require_ai()
    with use_cache(sel.chat.cache):
        return {"text": _checked(ai_helper.personality_analysis(sel.person, sel.df))}


@router.post("/friendship")
def friendship(sel: CurrentSelection, body: Pair) -> dict:
    require_person(sel.chat, body.person_a)
    require_person(sel.chat, body.person_b)
    if body.person_a == body.person_b:
        raise HTTPException(422, "Choose two different people.")
    _require_ai()
    with use_cache(sel.chat.cache):
        return {"text": _checked(ai_helper.friendship_analysis(sel.everyone, body.person_a, body.person_b))}


COACH_MESSAGES = 80


@router.post("/coach", summary="Advice about the conversation between two people")
def coach(sel: CurrentSelection, body: CoachQuestion) -> dict:
    me, other = pair(sel, body.me, body.other)
    _require_ai()
    with use_cache(sel.chat.cache):
        both = sel.everyone[sel.everyone["user"].isin([me, other])]
        excerpts = ai_helper.rag.retrieve(both, body.question, fingerprint=ai_helper.rag._fingerprint(both))
        return {"text": _checked(ai_helper._run(
            COACH_PROMPT, feature="coach", me=me, other=other, question=body.question,
            facts=relationship.for_ai(relationship.analyse(sel.everyone, me, other)),
            excerpts="\n---\n".join(x["text"] for x in excerpts) or "(none)",
            messages=ai_helper._messages_block(both, limit=COACH_MESSAGES),
            history="\n".join(f"{me}: {t.question}\nYou: {t.answer}" for t in body.history[-4:]) or "(nothing yet)",
        ))}


@router.post("/reply", summary="Three replies to choose from")
def reply_help(sel: CurrentSelection, body: ReplyWish) -> dict:
    me, other = pair(sel, body.me, body.other)
    _require_ai()
    with use_cache(sel.chat.cache):
        both = sel.everyone[sel.everyone["user"].isin([me, other])]
        last = ai_helper._messages_block(both, other, limit=1).split(": ", 1)[-1]
        text = _checked(ai_helper._run(
            REPLY_PROMPT, feature="reply", me=me, other=other, message=body.message.strip() or last,
            goal=body.goal.strip() or "(not said: a natural answer)", tone=body.tone,
            style=ai_helper._messages_block(both, me, limit=15), messages=ai_helper._messages_block(both, limit=30),
        ))
        found = [re.sub(r'^"(.*)"$', r"\1", x.strip()) for x in re.findall(r"^\s*\d[.)]\s*(.+)$", text, re.MULTILINE)]
        return {"to": body.message.strip() or last, "replies": found[:3] or [text]}


@router.post("/quality", summary="Conversation score; the explanation needs AI, the score does not")
def quality(sel: CurrentSelection, explain: bool = False) -> dict:
    """Nothing is sent to an AI provider unless `explain` is set."""
    with use_cache(sel.chat.cache):
        if not explain or not ai_helper.is_ai_configured():
            return clean({**ai_helper.compute_quality_score(sel.person, sel.df), "narrative": None})
        result = ai_helper.conversation_quality_score(sel.person, sel.df)
        if ai_helper._is_error_message(result["narrative"]):
            result["narrative"] = None
        return clean(result)
