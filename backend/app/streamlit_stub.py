"""Stands in for Streamlit so the shared analysis modules run without it.

The modules in the project root (analytics.py, helper.py, ...) use Streamlit
for one thing the backend needs: its cache decorators. This provides them with
one deliberate difference: anything computed from a chat is kept in that chat's
own cache. Deleting the chat deletes every result derived from it, and one
visitor can never be served another visitor's cached data.
"""
from __future__ import annotations

import copy
import functools
import inspect
import sys
import types
from contextlib import contextmanager
from contextvars import ContextVar

import pandas as pd

# Per chat; enough for many filter combinations without growing forever.
MAX_CACHED_RESULTS = 400

_active_cache: ContextVar[dict | None] = ContextVar("active_chat_cache", default=None)
_MISSING = object()


@contextmanager
def use_cache(cache: dict):
    """Send cached results to `cache` for the duration of the block."""
    token = _active_cache.set(cache)
    try:
        yield
    finally:
        _active_cache.reset(token)


def _copy(value):
    if isinstance(value, (pd.DataFrame, pd.Series)):
        return value.copy()
    return copy.deepcopy(value)


def _make_cache(copy_results: bool):
    def cache(func=None, **_options):
        if func is None:
            return lambda f: cache(f)

        signature = inspect.signature(func)
        # A resource built from a chat (the search index) belongs to that chat.
        # Other resources (AI clients) hold no chat data and are shared.
        holds_chat_data = copy_results or "fingerprint" in signature.parameters
        shared: dict = {}
        name = f"{func.__module__}.{func.__qualname__}"

        def store() -> dict | None:
            return _active_cache.get() if holds_chat_data else shared

        @functools.wraps(func)
        def wrapper(*args, **kwargs):
            results = store()
            if results is None:
                return func(*args, **kwargs)

            bound = signature.bind(*args, **kwargs)
            bound.apply_defaults()
            # Streamlit's rule: arguments starting with "_" are not part of the key.
            key = (name, repr([(k, v) for k, v in bound.arguments.items() if not k.startswith("_")]))

            value = results.get(key, _MISSING)
            if value is _MISSING:
                value = func(*args, **kwargs)
                while len(results) >= MAX_CACHED_RESULTS:
                    try:
                        results.pop(next(iter(results)), None)
                    except (StopIteration, RuntimeError):
                        break
                results[key] = value
            return _copy(value) if copy_results else value

        def clear():
            results = store()
            for key in [k for k in list(results or {}) if k[0] == name]:
                results.pop(key, None)

        wrapper.clear = clear
        return wrapper

    return cache


def install() -> None:
    """Register the stand-in. Must run before any analysis module is imported."""
    stub = types.ModuleType("streamlit")
    stub.cache_data = _make_cache(copy_results=True)
    stub.cache_resource = _make_cache(copy_results=False)
    stub.session_state = {}
    sys.modules["streamlit"] = stub
