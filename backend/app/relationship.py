"""How two people treat each other in a chat: interest, balance, warmth, flags and direction.

Everything here is counted on this server, without AI. The scores describe how
people write. They can't know what somebody feels, and the report says so.
"""
from __future__ import annotations

import math

import numpy as np
import pandas as pd

from .engine import config, nlp_helper, sentiment, toxicity
from .signals import DRY, FLIRT, PLAN, QUESTION, RED, TONES, UNSURE, mark

import streamlit as st  # the stand-in that engine installs: results are kept with the chat

QUIET_HOURS = 4             # a message after this much silence starts a conversation
REPLY_LIMIT_MINUTES = 1440  # a longer gap is a silence, not a slow reply
ENOUGH = 10                 # messages each person needs before any score is shown
EXAMPLES = 5
WARM = ["affectionate", "caring", "thankful"]


def analyse(df: pd.DataFrame, a: str, b: str) -> dict:
    """`df` may hold a whole group: only what these two wrote is compared."""
    group = df.loc[df["user"] != config.GROUP_NOTIFICATION_USER, "user"].nunique() > 2
    pair = df[df["user"].isin([a, b])]
    return _analyse(pair, nlp_helper.content_key(pair, columns=("user", "date", "message")), a, b, group)


@st.cache_data(show_spinner=False)
def _analyse(_pair: pd.DataFrame, key: str, a: str, b: str, group: bool) -> dict:
    msgs = _prepare(_pair)
    texts = {p: int(((msgs["user"] == p) & msgs["text"]).sum()) for p in (a, b)}
    base = {"people": [a, b], "group": group, "messages": {p: int((msgs["user"] == p).sum()) for p in (a, b)}}
    if min(texts.values()) < ENOUGH:
        return base | {"enough": False, "needed": ENOUGH}
    days = (msgs["date"].iloc[-1] - msgs["date"].iloc[0]).days + 1
    stats = {p: _person(msgs, p) for p in (a, b)}
    heat = _heat(msgs, days)
    interest = {p: _interest(stats[p], stats[q]) for p, q in ((a, b), (b, a))}
    balance = _balance(stats, a, b)
    return base | {
        "enough": True,
        "days": days,
        "reply_minutes": {p: stats[p]["reply"] for p in (a, b)},
        "interest": interest,
        "balance": balance,
        "compatibility": _compatibility(msgs, stats, a, b),
        "crush": {p: _crush(msgs, stats[p], p) for p in (a, b)},
        "humour": _humour(msgs, a, b),
        "tone": _tone(msgs, a, b),
        "hot_and_cold": heat,
        "direction": _direction(msgs, days, heat, a, b),
        "flags": _flags(msgs, stats, balance, heat, group, a, b),
    }


def _prepare(df: pd.DataFrame) -> pd.DataFrame:
    msgs = df.dropna(subset=["date"]).sort_values("date", kind="stable")[["date", "user", "message"]].reset_index(drop=True)
    msgs["user"] = msgs["user"].astype(str)
    msgs["text"] = msgs["message"] != config.MEDIA_PLACEHOLDER
    said = msgs["message"].where(msgs["text"], "").str.replace("’", "'", regex=False)
    msgs["gap"] = msgs["date"].diff().dt.total_seconds() / 60
    turn = msgs["user"] != msgs["user"].shift()
    asked = mark(said, QUESTION).shift(fill_value=False)
    late_answer = turn & asked & (msgs["gap"] <= REPLY_LIMIT_MINUTES)
    msgs["start"] = msgs["gap"].isna() | ((msgs["gap"] > QUIET_HOURS * 60) & ~late_answer)
    msgs["reply"] = msgs["gap"].where(turn & (msgs["gap"] <= REPLY_LIMIT_MINUTES))
    msgs["again"] = ~turn & msgs["start"]  # wrote again after hours without an answer
    msgs["words"] = said.str.split().str.len()
    msgs["compound"] = said.map(sentiment.score_message)
    for name, pattern in TONES.items():
        msgs[name] = mark(said, pattern)
    for name, pattern in (("dry", DRY), ("question", QUESTION), ("plan", PLAN), ("unsure", UNSURE), ("flirt", FLIRT)):
        msgs[name] = mark(said, pattern)
    for name, (_, pattern) in RED.items():
        msgs[name] = mark(said, pattern)
    msgs["warm"] = msgs[WARM].any(axis=1) | (msgs["compound"] >= 0.4)
    # an insult that is answered with a laugh is most likely a joke
    laughed = (msgs["playful"].shift(-1, fill_value=False) & (msgs["user"].shift(-1) != msgs["user"])) | msgs["playful"]
    rude = [toxicity.classify_toxicity(s) != "Clean" for s in toxicity.score_toxicity_batch(said.tolist())]
    msgs["insults"] = np.array(rude, dtype=bool) & ~laughed
    return msgs


# ---- small sums
def _cap(value: float) -> float:
    return float(min(max(value, 0.0), 1.0))


def _score(parts: dict[str, tuple[float, float]]) -> int:
    """parts: {name: (value from 0 to 1, weight)}"""
    return round(100 * sum(v * w for v, w in parts.values()) / sum(w for _, w in parts.values()))


def _speed(minutes: float | None) -> float:
    """1 for a reply within two minutes, 0 for half a day, even steps in between."""
    if minutes is None:
        return 0.0
    return _cap(1 - math.log(max(minutes, 2) / 2) / math.log(360))


def _alike(x: float, y: float) -> float:
    return 1.0 if x == y else float(min(x, y) / max(x, y))


def _median(values: pd.Series) -> float | None:
    values = values.dropna()
    return round(float(values.median()), 1) if len(values) else None


def _show(rows: pd.DataFrame, limit: int = EXAMPLES) -> list[dict]:
    return [{"date": r.date.isoformat(), "user": r.user, "message": r.message} for r in rows.tail(limit).itertuples()]


def _person(msgs: pd.DataFrame, person: str) -> dict:
    own = msgs[msgs["user"] == person]
    text = own[own["text"]]
    weeks = max(math.ceil(((msgs["date"].iloc[-1] - msgs["date"].iloc[0]).days + 1) / 7), 1)
    active = ((own["date"] - msgs["date"].iloc[0]).dt.days // 7).nunique()
    return {
        "messages": len(own), "words": int(text["words"].sum()), "length": float(text["words"].mean()),
        "starts": int(own["start"].sum()), "reply": _median(own["reply"]), "again": int(own["again"].sum()),
        "questions": int(text["question"].sum()), "question_share": float(text["question"].mean()),
        "warm": int(text["warm"].sum()), "warm_share": float(text["warm"].mean()), "dry_share": float(text["dry"].mean()),
        "laugh_share": float(text["playful"].mean()), "plans": int(text["plan"].sum()), "steady": active / weeks,
    }


# ---- scores
def _interest(me: dict, other: dict) -> dict:
    """How much effort one person puts in."""
    starts = me["starts"] + other["starts"]
    parts = {
        "starting": (_cap(2 * me["starts"] / starts) if starts else 0.0, 2),
        "replying": (_speed(me["reply"]), 2),
        "effort": (_cap(me["words"] / max(other["words"], 1)), 2),
        "asking": (_cap(me["question_share"] / 0.2), 1.5),
        "warmth": (_cap(me["warm_share"] / 0.4), 1.5),
        "showing_up": (_cap(me["steady"]), 1),
    }
    return {"score": _score(parts), "parts": {k: round(v * 100) for k, (v, _) in parts.items()}}


def _balance(stats: dict, a: str, b: str) -> dict:
    rows = []
    for key in ("messages", "words", "starts", "questions", "warm", "plans"):
        x, y = stats[a][key], stats[b][key]
        if x + y:
            rows.append({"what": key, a: x, b: y, "share": round(100 * x / (x + y))})
    share = sum(r["share"] for r in rows) / len(rows)
    return {"score": round(100 - 2 * abs(share - 50)), "share": {a: round(share), b: 100 - round(share)}, "rows": rows}


def _compatibility(msgs: pd.DataFrame, stats: dict, a: str, b: str) -> dict:
    hours = [msgs.loc[msgs["user"] == p, "date"].dt.hour.value_counts(normalize=True).reindex(range(24), fill_value=0) for p in (a, b)]
    x, y = stats[a], stats[b]
    # a few laughs more or less say little: 5% is added to both sides so that rare things don't decide
    parts = {
        "same_hours": (float(np.minimum(*hours).sum()), 1),
        "same_pace": (1 - abs(_speed(x["reply"]) - _speed(y["reply"])), 1),
        "same_length": (_alike(x["length"], y["length"]), 1),
        "same_warmth": (_alike(x["warm_share"] + 0.05, y["warm_share"] + 0.05), 1.5),
        "same_humour": (_alike(x["laugh_share"] + 0.05, y["laugh_share"] + 0.05), 1),
        "equal_share": (_alike(x["messages"], y["messages"]), 1),
    }
    return {"score": _score(parts), "parts": {k: round(v * 100) for k, (v, _) in parts.items()}}


def _crush(msgs: pd.DataFrame, me: dict, person: str) -> dict:
    own = msgs[(msgs["user"] == person) & msgs["text"]]
    signs = own[own["flirt"] | own["affectionate"]]
    share = len(signs) / len(own)
    late = float(own["date"].dt.hour.isin([22, 23, 0, 1, 2]).mean())
    parts = {
        "sweet_words": (_cap(share / 0.12), 5),
        "late_nights": (_cap(late / 0.35), 1),
        "quick_replies": (_speed(me["reply"]), 1),
        "curiosity": (_cap(me["question_share"] / 0.2), 1),
        "laughing": (_cap(me["laugh_share"] / 0.2), 1),
    }
    # quick replies and late nights alone also fit a good friend
    score = _score(parts) if len(signs) else min(_score(parts), 25)
    return {"score": score, "signs": len(signs), "parts": {k: round(v * 100) for k, (v, _) in parts.items()},
            "examples": _show(signs, 3)}


def _humour(msgs: pd.DataFrame, a: str, b: str) -> dict:
    """Who laughs, and whose message came right before the other one's laugh."""
    before = msgs.shift(1)
    answered = msgs["playful"] & (before["user"] != msgs["user"]) & (msgs["gap"] <= 60) & before["text"].eq(True)
    jokes = msgs.loc[answered.shift(-1, fill_value=False)]
    laughs = {p: int(msgs.loc[msgs["user"] == p, "playful"].sum()) for p in (a, b)}
    funny = {p: int((jokes["user"] == p).sum()) for p in (a, b)}
    share = sum(laughs.values()) / int(msgs["text"].sum())
    parts = {"laughter": (_cap(share / 0.15), 2), "both_laugh": (_alike(*laughs.values()) if sum(laughs.values()) else 0.0, 1)}
    # what made somebody laugh most often comes last, because the last ones are shown
    jokes = jokes[jokes["words"] >= 3]
    best = jokes.assign(times=jokes.groupby("message")["message"].transform("size")).drop_duplicates("message").sort_values("times", kind="stable")
    return {"score": _score(parts), "share": round(100 * share), "laughs": laughs, "made_the_other_laugh": funny, "jokes": _show(best, 4)}


def _tone(msgs: pd.DataFrame, a: str, b: str) -> dict:
    """The tones each person uses, and which of them grew or faded in the second half of the time."""
    text = msgs[msgs["text"]]
    middle = msgs["date"].iloc[0] + (msgs["date"].iloc[-1] - msgs["date"].iloc[0]) / 2
    tones = [*TONES, "dry"]
    out = {}
    for p in (a, b):
        own = text[text["user"] == p]
        early, late = own[own["date"] <= middle], own[own["date"] > middle]
        shift = None
        if min(len(early), len(late)) >= 15:
            change = {t: 100 * float(late[t].mean() - early[t].mean()) for t in tones}
            most = max(change, key=lambda t: abs(change[t]))
            if abs(change[most]) >= 5:
                shift = {"tone": most, "before": round(100 * float(early[most].mean())), "after": round(100 * float(late[most].mean()))}
        out[p] = {"share": {t: round(100 * float(own[t].mean()), 1) for t in tones}, "shift": shift}
    return out


# ---- over time
def _heat(msgs: pd.DataFrame, days: int) -> dict:
    """0 to 100 for every week (or month in a long chat): how much, how warm and how fast."""
    size = 7 if days <= 400 else 30
    first = msgs["date"].iloc[0].normalize()
    slot = (msgs["date"] - first).dt.days // size
    count = int(slot.iloc[-1]) + 1
    by = msgs.groupby(slot)
    last_day = msgs["date"].iloc[-1].normalize()
    # the last one is usually not complete, so compare messages for each day
    length = pd.Series([min(size, (last_day - first).days + 1 - i * size) for i in range(count)])
    amount = by.size().reindex(range(count), fill_value=0)
    pace = amount / length
    usual = float(pace[pace > 0].median())
    warm = by["warm"].mean().reindex(range(count), fill_value=0)
    speed = by["reply"].median().reindex(range(count)).map(lambda m: 0.0 if pd.isna(m) else _speed(m))
    heat = (50 * (pace / (2 * usual)).clip(upper=1) + 25 * (warm / 0.4).clip(upper=1) + 25 * speed).where(amount > 0, 0).round().astype(int)
    periods = [
        {"from": (first + pd.Timedelta(i * size, unit="D")).date().isoformat(), "to": (first + pd.Timedelta(i * size + int(length[i]) - 1, unit="D")).date().isoformat(),
         "heat": int(heat[i]), "messages": int(amount[i])} for i in range(count)
    ]
    # a short rest at the end says nothing yet
    whole = [i for i in range(1, count) if length[i] >= size * 0.6]
    # two periods before against two after, because a change rarely falls on the first day of a week
    step = {i: round(float(heat[i:min(i + 2, whole[-1] + 1)].mean() - heat[max(i - 2, 0):i].mean())) for i in whole}
    turns: list[int] = []
    for i in sorted(step, key=lambda i: -abs(step[i])):
        if abs(step[i]) >= 18 and len(turns) < 3 and all(abs(i - t) > 1 for t in turns):
            turns.append(i)
    swings = [abs(int(heat[i]) - int(heat[i - 1])) for i in whole]
    return {
        "period_days": size, "periods": periods,
        "turning_points": [{**periods[i], "change": step[i]} for i in sorted(turns)],
        "swing": round(sum(swings) / len(swings)) if swings else 0,
    }


def _direction(msgs: pd.DataFrame, days: int, heat: dict, a: str, b: str) -> dict:
    """The last quarter of the time against everything before it."""
    if days < 28 or len(msgs) < 60:
        return {"verdict": "unclear", "changes": [], "outlook": None}
    cut = msgs["date"].iloc[-1] - pd.Timedelta(max(days // 4, 14), unit="D")
    old, new = msgs[msgs["date"] <= cut], msgs[msgs["date"] > cut]
    if len(old) < 20:
        return {"verdict": "unclear", "changes": [], "outlook": None}
    recent = max(days // 4, 14)
    rows = [("messages", len(old) / (days - recent), len(new) / recent), ("words", old["words"].mean(), new["words"].mean()),
            ("warmth", 100 * old["warm"].mean(), 100 * new["warm"].mean()), ("questions", 100 * old["question"].mean(), 100 * new["question"].mean()),
            ("reply", _median(old["reply"]), _median(new["reply"]))]
    weight = {"messages": 2, "reply": 1.5, "warmth": 1.5, "words": 0.5, "questions": 0.5}
    changes, total, used = [], 0.0, 0.0
    for what, before, after in rows:
        if before is None or after is None or pd.isna(before) or pd.isna(after):
            continue
        # one message more on ten is noise, half as many is not
        step = math.log2((after + 1) / (before + 1)) if what == "reply" else math.log2((after + 0.5) / (before + 0.5))
        step = max(min(-step if what == "reply" else step, 1), -1)
        changes.append({"what": what, "before": round(float(before), 1), "after": round(float(after), 1),
                        "better": None if abs(step) < 0.2 else step > 0})
        total += step * weight[what]
        used += weight[what]
    lean = total / used
    verdict = "closer" if lean >= 0.2 else "apart" if lean <= -0.2 else "steady"
    return {"verdict": verdict, "lean": round(lean, 2), "recent_days": recent, "changes": changes, "outlook": _outlook(heat)}


def _outlook(heat: dict) -> dict | None:
    """The next period, if nothing changes: the recent line carried on by one step."""
    size = heat["period_days"]
    full = [p["messages"] for p in heat["periods"][:-1]][-8:]
    if len(full) < 4:
        return None
    x = np.arange(len(full))
    slope, start = np.polyfit(x, full, 1)
    spread = float(np.std(np.array(full) - (slope * x + start)))
    guess = max(slope * len(full) + start, 0)
    return {"days": size, "low": round(max(guess - spread, 0)), "high": round(guess + spread)}


# ---- red and green flags
def _flags(msgs: pd.DataFrame, stats: dict, balance: dict, heat: dict, group: bool, a: str, b: str) -> dict:
    red, green = [], []

    def add(to: list, kind: str, person: str | None = None, level: str = "watch", rows: pd.DataFrame | None = None, **numbers):
        to.append({"kind": kind, "person": person, "level": level, "count": None if rows is None else len(rows),
                   "examples": [] if rows is None else _show(rows), **numbers})

    for p, q in ((a, b), (b, a)):
        own = msgs[msgs["user"] == p]
        me, other = stats[p], stats[q]
        for kind, (level, _) in RED.items():
            if own[kind].any():
                add(red, kind, p, level, own[own[kind]])
        rude = own[own["insults"]]
        if len(rude):
            add(red, "insults", p, "serious" if len(rude) >= 5 and len(rude) / len(own) >= 0.03 else "watch", rude)
        if me["dry_share"] >= 0.3:
            add(red, "dry", p, rows=own[own["dry"]], percent=round(100 * me["dry_share"]))
        dodged = own[own["unsure"]]
        if len(dodged) >= 3 and other["plans"] >= 3 and len(dodged) >= other["plans"] / 2:
            add(red, "no_plans", p, rows=dodged)
        if me["warm_share"] >= 0.25:
            add(green, "warm", p, percent=round(100 * me["warm_share"]))
        for kind, least in (("caring", 3), ("thankful", 3), ("sorry", 2)):
            if own[kind].sum() >= least:
                add(green, kind, p, rows=own[own[kind]])
        if group:
            continue  # in a group a message may be meant for somebody else, so silence says nothing
        starts = me["starts"] + other["starts"]
        if starts >= 8 and me["starts"] / starts >= 0.75:
            add(red, "always_starts", p, percent=round(100 * me["starts"] / starts))
        if me["again"] >= 5 and me["again"] >= 2 * max(other["again"], 1):
            add(red, "no_answer", q, rows=own[own["again"]])
        replies = own[own["reply"].notna()]
        third = len(replies) // 3
        if third >= 8:
            before, after = replies["reply"].iloc[:third].median(), replies["reply"].iloc[-third:].median()
            if after >= 20 and after >= 2.5 * max(before, 1):
                add(red, "slower", p, before=round(float(before), 1), after=round(float(after), 1))

    top = max(balance["share"], key=balance["share"].get)
    if balance["share"][top] >= 65:
        add(red, "one_sided", top, percent=balance["share"][top])
    elif balance["score"] >= 85:
        add(green, "balanced", percent=balance["score"])
    if not group:
        silences = msgs[msgs["gap"] > 7 * 1440]
        if len(silences) >= 2 and heat["period_days"] == 7:
            add(red, "comes_and_goes", rows=silences, longest=round(float(silences["gap"].max()) / 1440))
        elif (drop := min(heat["turning_points"], key=lambda t: t["change"], default=None)) and drop["change"] <= -30:
            add(red, "cooled", since=drop["from"])
        elif heat["swing"] >= 25 and len(heat["periods"]) >= 6:
            add(red, "hot_and_cold", swing=heat["swing"])
        x, y = stats[a], stats[b]
        if min(x["starts"], y["starts"]) >= 5 and _alike(x["starts"], y["starts"]) >= 0.6:
            add(green, "both_start")
        if None not in (x["reply"], y["reply"]) and max(x["reply"], y["reply"]) <= 15:
            add(green, "quick", minutes=max(x["reply"], y["reply"]))
    if all(msgs.loc[msgs["user"] == p, "playful"].sum() >= 5 for p in (a, b)):
        add(green, "laugh_together", times=int(msgs["playful"].sum()))
    order = ["danger", "threats", "control", "insults"]
    red.sort(key=lambda f: (f["level"] != "serious", order.index(f["kind"]) if f["kind"] in order else 9))
    return {"red": red, "green": green, "checked": int(msgs["text"].sum())}


def for_ai(found: dict) -> str:
    """The same numbers in words, so the coach doesn't have to guess."""
    if not found.get("enough"):
        return "(too few messages for scores)"
    a, b = found["people"]
    lines = [f"- Effort each puts in (0-100): {a} {found['interest'][a]['score']}, {b} {found['interest'][b]['score']}",
             f"- Share of the effort: {found['balance']['share']}", f"- Usual reply in minutes: {found['reply_minutes']}",
             f"- Direction lately: {found['direction']['verdict']}; changes: {found['direction']['changes']}"]
    heat = found["hot_and_cold"]
    lines.append(f"- Warmth of the contact (0-100) for every {heat['period_days']} days: " + ", ".join(f"{p['from']}: {p['heat']}" for p in heat["periods"][-30:]))
    lines += [f"- {name}: " + "; ".join(f"{f['kind']} ({f['person'] or 'both'}, {f['count'] or ''} messages)" for f in found["flags"][key])
              for key, name in (("red", "Warning signs from a word list"), ("green", "Good signs")) if found["flags"][key]]
    return "\n".join(lines)
