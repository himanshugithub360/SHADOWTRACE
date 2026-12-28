"""Turns pandas results into plain JSON values."""
from __future__ import annotations

import math
from datetime import date, datetime

import numpy as np
import pandas as pd


def clean(value):
    if isinstance(value, dict):
        return {str(k): clean(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [clean(v) for v in value]
    if isinstance(value, pd.DataFrame):
        return records(value)
    if isinstance(value, np.generic):
        value = value.item()
    if value is None or value is pd.NA or value is pd.NaT:
        return None
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, pd.Period):
        return str(value)
    return value


def records(df: pd.DataFrame, columns: list[str] | None = None) -> list[dict]:
    """One object per row. `columns` renames the columns by position."""
    if df.empty:
        return []
    names = columns or [str(c) for c in df.columns]
    return [dict(zip(names, (clean(v) for v in row))) for row in df.itertuples(index=False, name=None)]


def counts(series: pd.Series, label: str = "label", value: str = "count") -> list[dict]:
    """One object per entry of a Series, keeping its order."""
    return [{label: clean(k), value: clean(v)} for k, v in series.items()]


def by_period(df: pd.DataFrame) -> list[dict]:
    """A period-by-person table as [{period, values: {person: count}}]."""
    return [{"period": clean(period), "values": clean(row.to_dict())} for period, row in df.iterrows()]


def crosstab(df: pd.DataFrame) -> list[dict]:
    """A person-by-category table as [{user, values: {category: count}}]."""
    return [{"user": clean(user), "values": clean(row.to_dict())} for user, row in df.iterrows()]
