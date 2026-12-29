"""Statistics and text analysis. None of this uses an AI provider."""
from __future__ import annotations

import io
import threading
import time
from datetime import date
from typing import Annotated, Literal

import pandas as pd
import regex
from fastapi import APIRouter, HTTPException, Query, Response
from PIL import Image
from wordcloud import WordCloud

from ..engine import (
    MAX_TOPIC_MESSAGES, analytics, config, helper, nlp_helper, sentiment, spread_sample, topics, toxicity, utils,
)
from .. import relationship
from ..selection import CurrentSelection, Selection, require_person
from ..serialize import by_period, clean, counts, crosstab, records
from ..streamlit_stub import use_cache

router = APIRouter(prefix="/api/chats/{chat_id}", tags=["Analysis"])

Frequency = Annotated[Literal["D", "W", "M"], Query(description="D daily, W weekly, M monthly")]


@router.get("/overview")
def overview(sel: CurrentSelection) -> dict:
    with use_cache(sel.chat.cache):
        messages, words, media, links = helper.fetch_stats(sel.person, sel.df)
        kpis = utils.compute_all_kpis(sel.df)
        # The app calls this "today", but it is the last day in the export.
        kpis["last_day_messages"] = kpis.pop("today_messages")
        monthly = helper.monthly_timeline(sel.person, sel.df)
        return {
            "totals": clean({"messages": messages, "words": words, "media": media, "links": links}),
            "kpis": clean(kpis),
            "monthly": records(monthly[["year", "month_num", "time", "message"]],
                               ["year", "month", "label", "messages"]),
            "daily": records(helper.daily_timeline(sel.person, sel.df), ["date", "messages"]),
        }


@router.get("/activity")
def activity(sel: CurrentSelection, year: int | None = None) -> dict:
    with use_cache(sel.chat.cache):
        by_day = helper.week_activity_map(sel.person, sel.df).reindex(config.DAY_ORDER, fill_value=0)
        by_month = helper.month_activity_map(sel.person, sel.df).reindex(config.MONTH_ORDER, fill_value=0)
        return {
            "by_weekday": counts(by_day, "day", "messages"),
            "by_month": counts(by_month, "month", "messages"),
            "by_hour": counts(analytics.hourly_activity_full(sel.df), "hour", "messages"),
            "busiest_hours": counts(analytics.peak_hours(sel.person, sel.df), "hour", "messages"),
            "quietest_hours": counts(analytics.quiet_hours(sel.person, sel.df), "hour", "messages"),
            "weekend_vs_weekday": records(analytics.weekend_vs_weekday(sel.person, sel.df)),
            "heatmap": [
                {"day": day, "hours": clean(row)} for day, row in _day_hour_grid(sel.df).items()
            ],
            "calendar": records(analytics.calendar_heatmap_data(sel.person, sel.df, year)),
            "sleep_estimate": clean(analytics.estimate_sleep_schedule(sel.person, sel.df)),
        }


def _day_hour_grid(df) -> dict[str, list[int]]:
    """24 hourly counts for each day of the week, Monday first."""
    sizes = df.groupby([df["day_name"].astype(str), df["hour"].astype(int)]).size()
    return {day: [int(sizes.get((day, hour), 0)) for hour in range(24)] for day in config.DAY_ORDER}


@router.get("/people")
def people(sel: CurrentSelection) -> dict:
    """Compares participants, so the `person` filter does not apply."""
    with use_cache(sel.chat.cache):
        _, share = helper.most_busy_users(sel.everyone)
        totals = sel.everyone["user"].value_counts()
        return {
            "participants": [
                {**row, "messages": int(totals[row["name"]])} for row in records(share, ["name", "percent"])
            ],
            "engagement": records(analytics.engagement_scores(sel.everyone)),
            "conversation_starters": counts(analytics.conversation_starters(sel.everyone), "user", "conversations"),
            "average_reply_minutes": counts(analytics.response_time_by_user(sel.everyone), "user", "minutes"),
        }


@router.get("/people/compare")
def compare(sel: CurrentSelection, a: str, b: str) -> list[dict]:
    require_person(sel.chat, a)
    require_person(sel.chat, b)
    if a == b:
        raise HTTPException(422, "Choose two different people to compare.")
    with use_cache(sel.chat.cache):
        return records(analytics.compare_users(sel.everyone, a, b))


def pair(sel: Selection, a: str | None, b: str | None) -> tuple[str, str]:
    """The two chosen people, or the two who write the most."""
    writers = sel.everyone.loc[sel.everyone["user"] != config.GROUP_NOTIFICATION_USER, "user"].astype(str).value_counts()
    if len(writers) < 2:
        raise HTTPException(422, "This needs two people who wrote something in this selection.")
    for person in filter(None, (a, b)):
        require_person(sel.chat, person)
    a = a or next(p for p in writers.index if p != b)
    b = b or next(p for p in writers.index if p != a)
    if a == b:
        raise HTTPException(422, "Choose two different people.")
    return a, b


@router.get("/relationship", summary="Interest, balance, direction and red flags between two people")
def between(sel: CurrentSelection, a: str | None = None, b: str | None = None) -> dict:
    """Compares two people, so the `person` filter does not apply."""
    with use_cache(sel.chat.cache):
        return clean(relationship.analyse(sel.everyone, *pair(sel, a, b)))


# Finding topics keeps the processor busy: several at once take twice as long as one after another.
_one_topic_model = threading.Lock()

REPLY_STEPS = [0, 1, 2, 5, 10, 15, 30, 60, 120, 360]  # minutes


def _reply_spread(minutes: pd.Series) -> list[dict]:
    """How many replies took under a minute, 1 to 2 minutes, and so on."""
    sizes = pd.cut(minutes, REPLY_STEPS + [float("inf")], right=False).value_counts(sort=False)
    return [
        {"from_minutes": start, "to_minutes": end, "replies": int(count)}
        for start, end, count in zip(REPLY_STEPS, REPLY_STEPS[1:] + [None], sizes)
    ]


def _cloud_words(sel: Selection, limit: int = 70) -> list[dict]:
    """The words of the old app's word cloud, with their counts, for the page to draw."""
    df = sel.df[sel.df["user"] != config.GROUP_NOTIFICATION_USER]
    texts = df.loc[df["message"] != config.MEDIA_PLACEHOLDER, "message"].str.replace(r"\S*(?:://|www\.)\S*", " ", regex=True)
    skip = helper._load_stopwords()
    words = " ".join(word for text in texts for word in text.lower().replace("’", "'").split() if word not in skip)
    # single words only: pairs would join words that a removed small word stood between
    found = WordCloud(collocations=False, min_word_length=2).process_text(words)
    return [{"word": w, "count": n} for w, n in sorted(found.items(), key=lambda x: -x[1])
            if len(w) <= 30][:limit]


@router.get("/conversations")
def conversations(sel: CurrentSelection, frequency: Frequency = "W") -> dict:
    # Replies only exist between people, so those figures start from everyone's
    # messages and are narrowed to the chosen person afterwards.
    with use_cache(sel.chat.cache):
        return {
            "cloud": _cloud_words(sel),
            "words": records(helper.most_common_words(sel.person, sel.df), ["word", "count"]),
            "phrases": {
                "two_words": records(analytics.top_ngrams(sel.person, sel.df, n=2)),
                "three_words": records(analytics.top_ngrams(sel.person, sel.df, n=3)),
            },
            "emoji": records(helper.emoji_helper(sel.person, sel.df), ["emoji", "count"]),
            "emoji_by_month": records(analytics.emoji_timeline_monthly(sel.person, sel.df)),
            "emoji_by_person": by_period(analytics.emoji_timeline_by_user(sel.everyone)),
            "shared_websites": records(analytics.shared_domains(sel.person, sel.df)),
            "message_length": records(analytics.message_length_stats(sel.person, sel.df)),
            "longest_message": clean(analytics.longest_message_details(sel.person, sel.df)),
            "message_frequency": records(analytics.message_frequency(sel.person, sel.df, freq=frequency)),
            "conversations_started": by_period(
                analytics.conversation_starters_by_period(sel.everyone, freq=frequency)),
            "replies": clean(analytics.response_time_stats(sel.person, sel.everyone)),
            "reply_spread": _reply_spread(analytics.response_time_histogram_data(sel.person, sel.everyone)),
            "reply_trend": records(analytics.response_time_trend(sel.person, sel.everyone)),
            "weekly_report": analytics.generate_weekly_report(sel.person, sel.df),
        }


@router.get("/wordcloud.png", response_class=Response, responses={200: {"content": {"image/png": {}}}})
def wordcloud(sel: CurrentSelection) -> Response:
    with use_cache(sel.chat.cache):
        pixels = helper.create_wordcloud(sel.person, sel.df)
    image = io.BytesIO()
    Image.fromarray(pixels).save(image, format="PNG")
    return Response(image.getvalue(), media_type="image/png", headers={"Cache-Control": "no-store"})


@router.get("/mood")
def mood(sel: CurrentSelection, frequency: Frequency = "M") -> dict:
    with use_cache(sel.chat.cache):
        return {
            "sentiment": records(sentiment.sentiment_distribution(sel.person, sel.df)),
            "sentiment_over_time": records(sentiment.sentiment_timeline(sel.person, sel.df, freq=frequency)),
            "sentiment_by_person": records(sentiment.sentiment_by_user(sel.everyone)),
            "emotions": records(sentiment.emotion_distribution(sel.person, sel.df)),
            "emotions_by_person": crosstab(sentiment.emotion_by_user(sel.everyone)),
            "intents": records(topics.intent_distribution(sel.person, sel.df)),
            "intents_by_person": crosstab(topics.intent_by_user(sel.everyone)),
        }


@router.get("/topics")
def chat_topics(
    sel: CurrentSelection,
    count: Annotated[int, Query(ge=2, le=12)] = 5,
    method: Literal["tfidf", "yake", "keybert"] = "tfidf",
    keyword_count: Annotated[int, Query(ge=5, le=40)] = 20,
    only: Annotated[Literal["topics", "words"] | None, Query(
        description="Finding topics takes seconds on a long chat, the words are quick")] = None,
) -> dict:
    with use_cache(sel.chat.cache):
        available = ["tfidf"] + ["yake"] * topics.YAKE_AVAILABLE + ["keybert"] * topics.KEYBERT_AVAILABLE
        if method not in available:
            raise HTTPException(422, "This way of finding keywords isn't installed on this server.")
        keywords = {"tfidf": topics.keywords_tfidf, "yake": topics.keywords_yake,
                    "keybert": topics.keywords_keybert}[method]
        found = {}
        if only != "words":
            sample = spread_sample(nlp_helper.clean_messages(sel.df, sel.person), MAX_TOPIC_MESSAGES)
            with _one_topic_model:
                groups = topics.topic_model(sel.person, sample, n_topics=count)
            found = {"topics": records(groups), "topics_messages_checked": len(sample)}
        if only == "topics":
            return found
        return found | {
            "keywords": records(keywords(sel.person, sel.df, top_n=keyword_count)),
            "keyword_methods": available,
            "distinctive_words_by_person": records(sentiment.important_words_by_user(sel.everyone)),
            "distinctive_words_by_month": records(sentiment.important_words_by_month(sel.person, sel.df)),
        }


@router.get("/words/similar", summary="Words used in the same messages, or how close two words are")
def similar_words(
    sel: CurrentSelection,
    word: Annotated[str, Query(min_length=1, max_length=60)],
    other: Annotated[str, Query(max_length=60)] = "",
) -> dict:
    with use_cache(sel.chat.cache):
        if other.strip():
            return {"similarity": nlp_helper.word_similarity(sel.df, sel.person, word, other)}
        found = nlp_helper.most_similar_words(sel.df, sel.person, word, top_n=15)
        return {"words": [row for row in records(found) if row["similarity"] > 0]}


@router.get("/quick-summary")
def quick_summary(
    sel: CurrentSelection,
    period: Literal["all", "week", "month"] = "all",
    sentences: Annotated[int, Query(ge=1, le=15)] = 6,
) -> dict:
    """Picks out key sentences on this server, without AI."""
    with use_cache(sel.chat.cache):
        if period == "all":
            text = topics.summarize_chat(sel.person, sel.df, n_sentences=sentences)
        else:
            text = topics.summarize_period(
                sel.person, sel.df, period="W" if period == "week" else "M", n_sentences=sentences)
        return {"summary": text}


@router.get("/safety")
def safety(sel: CurrentSelection, limit: Annotated[int, Query(ge=1, le=200)] = 50) -> dict:
    with use_cache(sel.chat.cache):
        return {
            "tone": records(toxicity.toxicity_summary(sel.person, sel.df)),
            "tone_by_person": records(toxicity.toxicity_by_user(sel.everyone)),
            "flagged_messages": records(toxicity.toxicity_table(sel.person, sel.df).head(limit)),
            "spam": clean(toxicity.spam_summary(sel.person, sel.df)),
            "spam_messages": records(toxicity.spam_table(sel.person, sel.df).head(limit)),
        }


@router.get("/language")
def language(sel: CurrentSelection) -> dict:
    with use_cache(sel.chat.cache):
        languages = nlp_helper.language_distribution(sel.person, sel.df)
        return {
            # Large chats are sampled, so show these as shares, not totals.
            "languages": counts(languages, "language", "messages"),
            "languages_messages_checked": int(languages.sum()),
            "readability_by_person": records(nlp_helper.readability_by_user(sel.everyone)),
        }


def _matches(texts: pd.Series, pattern: str) -> list[bool]:
    """Python's own `re` can hang for hours on a badly written pattern, so this one has a time limit."""
    try:
        find = regex.compile(pattern, regex.IGNORECASE)
        stop = time.monotonic() + 2
        return [bool(find.search(text, timeout=max(stop - time.monotonic(), 0.001))) for text in texts]
    except regex.error as exc:
        raise HTTPException(422, "This search pattern isn't written correctly.") from exc
    except TimeoutError as exc:
        raise HTTPException(422, "This search pattern takes too long. Try a simpler one.") from exc


@router.get("/messages", summary="Search messages by word, person and date")
def messages(
    sel: CurrentSelection,
    q: Annotated[str, Query(max_length=200)] = "",
    on: date | None = None,
    pattern: Annotated[bool, Query(description="Read `q` as a regular expression")] = False,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> dict:
    df = sel.df[sel.df["user"] != config.GROUP_NOTIFICATION_USER]
    if pattern and q:
        df = df[_matches(df["message"], q)]
        q = ""
    found = utils.search_messages(df, keyword=q, date=on)
    return {"total": len(found), "offset": offset, "messages": records(found.iloc[offset:offset + limit])}


_EXPORTS = {
    "csv": (utils.to_csv_bytes, "text/csv; charset=utf-8"),
    "xlsx": (utils.to_excel_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
    "pdf": (utils.to_pdf_bytes, "application/pdf"),
}


def _no_formulas(value: str) -> str:
    """A message such as "=1+1" must open in Excel as text, not run as a formula."""
    return "'" + value if value[:1] in ("=", "+", "-", "@", "\t", "\r") else value


@router.get("/export", response_class=Response)
def export(sel: CurrentSelection, format: Literal["csv", "xlsx", "pdf"] = "csv") -> Response:
    build, media_type = _EXPORTS[format]
    df = sel.df[["date", "user", "message", "year", "month", "day_name", "hour"]]
    if format != "pdf":
        df = df.assign(user=df["user"].astype(str).map(_no_formulas), message=df["message"].map(_no_formulas))
    if format == "xlsx":
        # Excel files can't hold control characters.
        df = df.assign(message=df["message"].str.replace(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", regex=True))
    return Response(build(df), media_type=media_type, headers={
        "Content-Disposition": f'attachment; filename="shadowtrace_export.{format}"',
        "Cache-Control": "no-store",
    })
