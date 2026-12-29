"""Made-up couples with a known story: the report has to find it."""
from datetime import datetime, timedelta

import pandas as pd
import pytest

from app import relationship
from app.signals import RED, TONES, mark

DAY = datetime(2025, 1, 6, 19, 0)


def chat(rows):
    """rows: [(day, minutes after 7 pm, person, message)]"""
    df = pd.DataFrame([(DAY + timedelta(days=d, minutes=m), who, text) for d, m, who, text in rows], columns=["date", "user", "message"])
    return df.sort_values("date").reset_index(drop=True)


def warm_days(days, start=0):
    rows = []
    for d in range(start, start + days):
        a, b = ("Mia", "Leo") if d % 2 else ("Leo", "Mia")
        rows += [(d, 0, a, "how are you? I miss you ❤️"), (d, 3, b, "missed you too 😘 how was your day?"),
                 (d, 5, a, "so good, thank you! shall we meet tomorrow?"), (d, 8, b, "yes I would love that haha")]
    return rows


def one_sided(days, start=0):
    rows = []
    for d in range(start, start + days):
        rows += [(d, 0, "Mia", "hey, how was your day? I thought about our trip and all the places we could see"),
                 (d, 200, "Leo", "ok"), (d, 202, "Mia", "are you free on Friday? would love to see you again"), (d, 500, "Leo", "maybe later")]
    return rows


def kinds(result, side="red", person=...):
    return {f["kind"] for f in result["flags"][side] if person is ... or f["person"] == person}


def test_a_warm_pair():
    r = relationship.analyse(chat(warm_days(40)), "Mia", "Leo")
    assert r["enough"] and not r["group"]
    assert not r["flags"]["red"]
    assert {"warm", "balanced", "both_start", "quick", "laugh_together"} <= kinds(r, "green")
    assert min(r["interest"][p]["score"] for p in ("Mia", "Leo")) >= 80
    assert r["balance"]["score"] >= 90 and r["compatibility"]["score"] >= 85
    assert r["crush"]["Mia"]["score"] >= 70
    assert r["direction"]["verdict"] == "steady"


def test_a_one_sided_pair():
    r = relationship.analyse(chat(one_sided(40)), "Mia", "Leo")
    assert r["interest"]["Mia"]["score"] >= r["interest"]["Leo"]["score"] + 40
    assert r["balance"]["share"]["Mia"] >= 75
    assert {"one_sided", "always_starts"} <= kinds(r, person="Mia")
    assert {"dry", "no_plans"} <= kinds(r, person="Leo")
    assert r["crush"]["Leo"]["score"] < 25


@pytest.mark.parametrize("rows, verdict", [
    (warm_days(60) + one_sided(20, 60), "apart"),
    (one_sided(60) + warm_days(20, 60), "closer"),
])
def test_a_pair_that_changes(rows, verdict):
    r = relationship.analyse(chat(rows), "Mia", "Leo")
    assert r["direction"]["verdict"] == verdict
    periods, turns = r["hot_and_cold"]["periods"], r["hot_and_cold"]["turning_points"]
    assert sum(p["messages"] for p in periods) == len(rows)
    assert turns and all((t["change"] < 0) == (verdict == "apart") for t in turns)
    assert r["tone"]["Leo"]["shift"]


def test_a_sudden_drop():
    rows = warm_days(42) + [(d, 0, p, "ok") for d in range(42, 84, 6) for p in ("Leo", "Mia")]
    flag = next(f for f in relationship.analyse(chat(rows), "Mia", "Leo")["flags"]["red"] if f["kind"] == "cooled")
    assert flag["since"] == "2025-02-17"


def test_somebody_who_disappears():
    rows = warm_days(10) + warm_days(6, 25) + warm_days(6, 50) + [(90, 0, "Leo", "hey stranger")]
    r = relationship.analyse(chat(rows), "Mia", "Leo")
    flag = next(f for f in r["flags"]["red"] if f["kind"] == "comes_and_goes")
    assert flag["count"] == 3 and flag["longest"] == 35
    assert min(p["heat"] for p in r["hot_and_cold"]["periods"]) == 0


def test_somebody_who_gets_no_answer():
    rows = warm_days(10)
    for d in range(10, 30, 2):
        rows += [(d, 0, "Mia", "are you there"), (d + 1, 0, "Mia", "hello again"), (d + 1, 30, "Leo", "hi, sorry")]
    assert "no_answer" in kinds(relationship.analyse(chat(rows), "Mia", "Leo"), person="Leo")


@pytest.mark.parametrize("kind, text", [
    ("danger", "I want to die"), ("threats", "I'll hurt you if you go"), ("threats", "you will regret this"),
    ("control", "send me your location now"), ("control", "Who were you with?"), ("control", "stop talking to him"),
    ("guilt", "if you loved me you would come"), ("guilt", "after everything I did for you"),
    ("dismissal", "you're so sensitive"), ("dismissal", "you are overreacting"),
])
def test_red_words(kind, text):
    r = relationship.analyse(chat(warm_days(20) + [(20, 0, "Leo", text)]), "Mia", "Leo")
    flag = next(f for f in r["flags"]["red"] if f["kind"] == kind)
    assert flag["person"] == "Leo" and flag["count"] == 1 and flag["examples"][0]["message"] == text


@pytest.mark.parametrize("text", [
    "I will find your keys", "send me your address for the parcel", "the meeting is at five or six", "who is coming with you",
    "you made my day", "that movie was dramatic", "I'm so sensitive to cold", "delete the file", "can you send the photo", "allowed to park here?", "I hurt myself at the gym", "chocolate, if you love peace",
    "I love this song", "what is the date today", "it is hot today", "they died in the film", "fine, see you at 5",
])
def test_ordinary_sentences_are_not_red(text):
    s = pd.Series([text])
    assert not [k for k, (_, p) in RED.items() if mark(s, p)[0]]


def test_tones():
    said = {"affectionate": "I miss you", "caring": "did you eat?", "thankful": "thanks a lot", "sorry": "my bad", "playful": "hahaha",
            "defensive": "it's not my fault", "distant": "I need some space"}
    for tone, text in said.items():
        assert [t for t, p in TONES.items() if mark(pd.Series([text]), p)[0]] == [tone]


def test_an_insult_between_friends_that_gets_a_laugh():
    joke = chat(warm_days(10) + [(10, 0, "Leo", "you are such an idiot"), (10, 1, "Mia", "hahaha 😂")])
    real = chat(warm_days(10) + [(10, 0, "Leo", "you are such an idiot"), (10, 1, "Mia", "that hurt")])
    assert "insults" not in kinds(relationship.analyse(joke, "Mia", "Leo"))
    assert "insults" in kinds(relationship.analyse(real, "Mia", "Leo"), person="Leo")


def test_very_little_and_odd_material():
    few = relationship.analyse(chat(warm_days(2)), "Mia", "Leo")
    assert few["enough"] is False and "interest" not in few
    same_minute = relationship.analyse(chat([(0, 0, p, "x") for _ in range(15) for p in ("Mia", "Leo")]), "Mia", "Leo")
    assert same_minute["direction"]["verdict"] == "unclear" and same_minute["humour"]["score"] == 0
    media = relationship.analyse(chat([(d, 0, p, "<Media omitted>\n") for d in range(9) for p in ("Mia", "Leo")] + warm_days(12)), "Mia", "Leo")
    assert media["enough"]


def test_a_group_says_nothing_about_silence(client, chat):
    url, auth, _ = chat
    r = client.get(f"{url}/relationship", headers=auth)
    assert r.status_code == 200
    assert r.json()["group"] and not {"no_answer", "comes_and_goes", "slower"} & kinds(r.json())
    named = client.get(f"{url}/relationship", headers=auth, params={"a": "Ben", "b": "Asha"}).json()
    assert named["people"] == ["Ben", "Asha"]
    assert client.get(f"{url}/relationship", headers=auth, params={"a": "Ben", "b": "Ben"}).status_code == 422
    assert client.get(f"{url}/relationship", headers=auth, params={"a": "Nobody"}).status_code == 422
    assert client.get(f"{url}/relationship").status_code == 404


def test_one_person_alone(client, upload):
    body = upload("\n".join(f"0{d}/02/25, 10:00 am - Asha: note {d}" for d in range(1, 9))).json()
    r = client.get(f"/api/chats/{body['chat_id']}/relationship", headers={"Authorization": f"Bearer {body['token']}"})
    assert r.status_code == 422
