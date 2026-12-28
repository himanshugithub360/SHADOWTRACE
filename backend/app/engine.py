"""The one place the backend loads the shared analysis modules from."""
from __future__ import annotations

import logging
import os
import sys
import time

import pandas as pd
from langchain_core.runnables import RunnableLambda
from langdetect import DetectorFactory
from urlextract import URLExtract

from . import settings, streamlit_stub
from .hindi_words import hindi_only

logger = logging.getLogger("uvicorn.error")

streamlit_stub.install()
if str(settings.PROJECT_ROOT) not in sys.path:
    sys.path.append(str(settings.PROJECT_ROOT))

import ai_helper  # noqa: E402
import analytics  # noqa: E402
import config  # noqa: E402
import data_layer  # noqa: E402
import helper  # noqa: E402
import nlp_helper  # noqa: E402
import preprocessor  # noqa: E402
import sentiment  # noqa: E402
import topics  # noqa: E402
import toxicity  # noqa: E402
import utils  # noqa: E402

# Privacy: the search index contains message text, so it stays in memory with
# the chat and is never written to disk. Chroma always writes to disk, so the
# backend uses FAISS whatever .env says.
config.RAG_PERSIST_INDEX = False
config.VECTOR_STORE_BACKEND = "faiss"
config.PERFORMANCE_DEBUG = False

DetectorFactory.seed = 0  # langdetect guesses differently on every run otherwise

# These two steps took minutes on chats with 100,000 messages.
MAX_LANGUAGE_MESSAGES = 2_000
MAX_TOPIC_MESSAGES = 5_000


def spread_sample(df: pd.DataFrame, limit: int) -> pd.DataFrame:
    """At most `limit` rows, evenly spaced so the whole period is covered."""
    if len(df) <= limit:
        return df
    return df.iloc[[i * len(df) // limit for i in range(limit)]]


# Keep the full word list for keywords, and give language detection only the
# words that are really Hindi (see hindi_words.py).
_all_stopwords = frozenset(nlp_helper.load_stopwords_combined())
nlp_helper.load_stopwords_combined = lambda: set(_all_stopwords)
nlp_helper._HINGLISH_STOPWORDS = hindi_only(nlp_helper._load_hinglish_stopwords())

_find_urls = URLExtract.find_urls


def _find_urls_fast(self, text, *args, **kwargs):
    # Every address contains a dot, except "localhost". Most messages have neither.
    if "." not in text and "localhost" not in text.lower():
        return []
    return _find_urls(self, text, *args, **kwargs)


URLExtract.find_urls = _find_urls_fast

_language_distribution = nlp_helper.language_distribution


def _language_distribution_sampled(selected_user: str, df: pd.DataFrame) -> pd.Series:
    texts = nlp_helper.clean_messages(df, selected_user)
    return _language_distribution(selected_user, spread_sample(texts, MAX_LANGUAGE_MESSAGES))


# Replaced on the module so the AI features use the fast version too.
nlp_helper.language_distribution = _language_distribution_sampled


def _timeout_kwargs(client_cls, provider: str) -> dict:
    """Stop waiting after AI_REQUEST_TIMEOUT_SECONDS.

    ai_helper looks for this option in the constructor's signature, where the
    current AI libraries no longer list it, so requests could hang for minutes.
    """
    options = {"max_retries": 1} if "max_retries" in client_cls.model_fields else {}
    for name, field in client_cls.model_fields.items():
        if "timeout" in (name, field.alias):
            options["timeout"] = config.AI_REQUEST_TIMEOUT_SECONDS
    return options


ai_helper._timeout_kwargs = _timeout_kwargs

_compare_users = analytics.compare_users


def _compare_users_with_names(df: pd.DataFrame, user1: str, user2: str) -> pd.DataFrame:
    # The row names ("Messages", "Words", ...) are lost when the table is turned
    # into records, which left the AI guessing what each number meant.
    return _compare_users(df, user1, user2).rename_axis("metric").reset_index()


analytics.compare_users = _compare_users_with_names

# Used when the main Gemini model is overloaded or out of quota. Same key.
GEMINI_BACKUP_MODEL = os.getenv("GEMINI_BACKUP_MODEL", "gemini-3.5-flash-lite").strip()

_build_provider_client = ai_helper._build_provider_client


def _build_client_with_backup(provider: str, max_output_tokens: int | None = None):
    client = _build_provider_client(provider, max_output_tokens=max_output_tokens)
    if client is None or provider != "gemini" or GEMINI_BACKUP_MODEL in ("", config.GEMINI_CHAT_MODEL):
        return client
    return _with_backup(client, client.model_copy(update={"model": GEMINI_BACKUP_MODEL}))


_main_model_busy_until = 0.0


def _with_backup(main, backup) -> RunnableLambda:
    """Try `main`, then `backup`. After a failure, skip `main` for a while so
    that visitors don't each wait for it to time out."""
    def answer(messages):
        global _main_model_busy_until
        if time.monotonic() >= _main_model_busy_until:
            try:
                return main.invoke(messages)
            except Exception as exc:
                logger.warning("Main Gemini model failed, using %s: %s", GEMINI_BACKUP_MODEL, str(exc)[:200])
                _main_model_busy_until = time.monotonic() + config.PROVIDER_QUOTA_COOLDOWN_SECONDS
        return backup.invoke(messages)

    return RunnableLambda(answer)


ai_helper._build_provider_client = _build_client_with_backup

__all__ = [
    "MAX_TOPIC_MESSAGES", "spread_sample",
    "ai_helper", "analytics", "config", "data_layer", "helper", "nlp_helper",
    "preprocessor", "sentiment", "topics", "toxicity", "utils",
]
