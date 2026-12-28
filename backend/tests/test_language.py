import pytest

from app.engine import nlp_helper


@pytest.mark.parametrize("language, text", [
    ("English", "Where are you both? Bus leaves in 20 minutes"),
    ("English", "Yes! I will be there soon, thank you so much"),
    ("English", "lol ok bro good night"),
    ("English", "I am the main person to ask about it"),
    ("Hinglish", "kya kar rahe ho yaar"),
    ("Hinglish", "main kal nahi aa sakta"),
    ("Hinglish", "mujhe bhi bata dena bhai"),
    ("Mixed", "the meeting is cancelled, sab ghar chalo please everyone"),
    ("Hindi", "\u092e\u0948\u0902 \u0918\u0930 \u091c\u093e \u0930\u0939\u093e \u0939\u0942\u0901"),
])
def test_language(language, text):
    assert nlp_helper.detect_language(text) == language


def test_keywords_still_ignore_every_listed_word():
    assert {"the", "lol", "hai"} <= nlp_helper.load_stopwords_combined()
