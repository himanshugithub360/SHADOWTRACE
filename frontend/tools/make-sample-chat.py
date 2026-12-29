"""Writes public/sample-chat.txt: a made-up chat in WhatsApp's export format."""
import random
from datetime import datetime, timedelta
from pathlib import Path

random.seed(7)
HOURS = [1.2, .8, .5, .3, .2, .2, .4, 1.0, 1.7, 1.5, 1.2, 1.1, 1.5, 1.7, 1.3, 1.1, 1.3, 1.8, 2.5, 4.0, 4.7, 4.2, 2.6, 1.9]
LINES = {
    "Person A": ["Good morning everyone!", "Who is free tonight?", "Look what I found for the trip", "Did you both eat?",
             "Call me when you’re home", "I made a list for the weekend", "That was so much fun", "Any news about the hotel?",
             "How was your day?", "I love this plan", "Shall we meet at the cafe?", "Happy to help 😊"],
    "Person B": ["Done", "I’ll book it", "Tickets are sorted", "On my way", "Paid, we can split it later", "I’ll drive",
            "Hotel is confirmed 👍", "Bus leaves at 6", "Leave it with me", "Yes, works for me", "I’ll ask them tomorrow"],
    "Person C": ["Actually, what about Sunday instead?", "Wait, can we change the time?", "Too crowded 😂", "I have a better idea",
               "Let’s go to the other place", "haha no way", "I’m running late, sorry", "Can we do dinner, not lunch?",
               "Forget that, I found something nicer", "Okay fine, you win 😂"],
}
KEY = [
    (datetime(2026, 3, 1, 19, 58), "Person A", "Shall we plan a trip for the long weekend?"),
    (datetime(2026, 3, 1, 20, 1), "Person B", "Yes! I vote Goa"),
    (datetime(2026, 3, 1, 20, 3), "Person C", "Goa is too crowded, what about Manali?"),
    (datetime(2026, 3, 1, 20, 4), "Person A", "Manali sounds lovely"),
    (datetime(2026, 3, 1, 20, 6), "Person B", "Fine. I’ll book the bus"),
    (datetime(2026, 3, 21, 19, 12), "Person C", "Bad news, I failed my driving test again"),
    (datetime(2026, 3, 21, 19, 13), "Person A", "Oh no! You’ll pass next time"),
    (datetime(2026, 3, 21, 19, 15), "Person B", "Third time lucky!"),
]
rows, day = list(KEY), datetime(2026, 2, 1)
while day < datetime(2026, 4, 30):
    for _ in range(random.randint(1, 4)):  # conversations that day
        when = day + timedelta(hours=random.choices(range(24), HOURS)[0], minutes=random.randint(0, 45))
        who = random.choices(list(LINES), [5, 2.5, 2.5])[0]  # Person A starts half of them
        for _ in range(random.randint(2, 6)):
            rows.append((when, who, random.choice(LINES[who])))
            when += timedelta(minutes=random.randint(1, 5))
            who = random.choices([n for n in LINES if n != who], [35, 32] if who == "Person C" else [35, 31])[0]
    day += timedelta(days=1)
rows.sort(key=lambda r: r[0])
out = Path(__file__).parent.parent / "public" / "sample-chat.txt"
out.write_text("".join(f"{t:%d/%m/%Y, %H:%M} - {n}: {m}\n" for t, n, m in rows), encoding="utf-8", newline="\n")
print(len(rows), {n: round(100 * sum(r[1] == n for r in rows) / len(rows)) for n in LINES})
