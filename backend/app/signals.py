"""The words and phrases that show how somebody is writing, in English and Hinglish.

These are plain word lists. They miss sarcasm and can take a joke seriously, so
the report always shows the messages behind a finding.
"""
from __future__ import annotations

import pandas as pd
import regex


def _any(*parts: str, marks: str = "") -> regex.Pattern:
    words = rf"(?<!\w)(?:{'|'.join(parts)})(?!\w)"
    return regex.compile(f"{words}|[{marks}]" if marks else words, regex.IGNORECASE)


_YOU_ARE = r"(?:you are|you're|youre|ur|u r)"
_YOU_WERE = r"(?:you are|you're|youre|ur|u r|you were|you look(?:ed)?|u look(?:ed)?)"
_VERY = r"(?:\s+(?:so|very|really|just|too|always|being|such an?|the most|looking))*"

# How a message sounds. One message can have several tones.
TONES = {
    "affectionate": _any(
        r"(?:i |we )?(?:love|luv) (?:you|u|ya)", r"lots of love", r"miss(?:ing)? (?:you|u)", r"miss(?:ed)? (?:you|u)",
        r"(?:my )?(?:darling|sweetheart|honey|babe|baby|jaan|jaanu|sweetie)", r"hugs?", r"xoxo", r"thinking (?:of|about) (?:you|u)",
        r"(?:teri|tumhari|aapki) yaad", r"(?:pyaar|pyar) (?:karta|karti|hai)", marks="❤🧡💛💚💙💜🤍🩷🥰😘😍💕💖💗💞💓🤗🫶"),
    "caring": _any(
        r"take care", r"how are (?:you|u)", r"are (?:you|u) (?:ok|okay|alright|feeling)", r"get well(?: soon)?", r"(?:reach|get|got|reached) home safe(?:ly)?",
        r"(?:did|have) (?:you|u) (?:eat|eaten|sleep|slept|reach)", r"let me know when (?:you|u) (?:reach|get)", r"proud of (?:you|u)",
        r"(?:you|u) (?:got|can do) this", r"here for (?:you|u)", r"sleep well", r"good luck", r"congrat(?:s|ulations)",
        r"kaise? ho", r"kaisi ho", r"khana kha(?:ya|liya)", r"(?:apna )?(?:khayal|dhyan) rakh\w*", r"theek ho", r"all the best"),
    "thankful": _any(r"thank(?:s| you| u)", r"thanku", r"thankyou", r"thx", r"tysm", r"ty", r"appreciate", r"shukriya", r"dhanyavaad", marks="🙏"),
    "sorry": _any(r"(?:i'm |im |so |very )?sorry", r"sry", r"(?<!not )my (?:bad|fault|mistake)", r"apologi[sz]e", r"forgive me", r"maaf(?: kar\w*)?", r"galti (?:meri|ho gayi)"),
    "playful": _any(r"(?:a*ha){2,}h?", r"(?:he){2,}h?", r"lol+", r"lma+o+", r"rofl", r"(?:just )?kidding", r"jk", marks="😂🤣😜😝😛😹😆"),
    "defensive": _any(
        r"(?:it'?s |its |that'?s )?not my (?:fault|problem)", r"(?:i )?(?:didn'?t|did not) do anything", r"(?:stop|why are (?:you|u)(?: always)?) blaming me",
        r"don'?t blame me", r"what did i (?:even )?do", r"(?:you|u) (?:did|do) (?:it|the same) too", r"i already (?:told|said)", r"meri galti nahi", r"maine kya kiya"),
    "distant": _any(
        r"i need (?:some )?space", r"(?:can'?t|cannot) talk(?: right)?(?: now)?", r"(?:talk|speak) later", r"i'?m busy", r"busy (?:right )?now", r"leave me alone",
        r"not (?:now|in the mood)", r"whatever", r"never ?mind", r"nvm", r"(?:doesn'?t|does not) matter", r"forget it", r"i don'?t care",
        r"rehne do", r"chhod(?:o| do)", r"baad mein(?: baat)?", r"mood nahi"),
}
# The whole message is one of these: nothing for the other person to answer.
DRY = regex.compile(r"^\W*(?:k+|ok(?:ay|ie)?|kk|hm+|hmm+|fine|sure|yeah?|yep|no|nope|nah|haan?|nahi|accha|acha|thik|theek|whatever|cool|👍+)\W*$", regex.IGNORECASE)
QUESTION = regex.compile(r"\?(?!\S*=)")
PLAN = _any(
    r"let'?s (?:go|meet|do|watch|eat|catch|plan|have|try)", r"shall we", r"(?:want|wanna|would (?:you|u) like) to (?:go|meet|come|hang|watch|eat|grab)", r"wanna (?:go|meet|come|hang|watch|eat|grab)",
    r"(?:are|r) (?:you|u) free", r"who is free", r"when (?:can|shall|should) we", r"(?:see|meet) (?:you|u) (?:on|at|tomorrow|tonight|there)", r"milte hai?n?", r"chal(?:o|e|te) (?:kya|hai?n?)", r"free ho")
UNSURE = _any(
    r"(?:we|i)'?ll see", r"(?:i'?ll |will )?let (?:you|u) know", r"maybe (?:later|next time|some ?day|another)", r"some other (?:time|day)", r"another time", r"rain ?check",
    r"not sure (?:if|yet)", r"(?:i )?can'?t make it", r"dekhte hai?n?", r"baad mein dekh\w*", r"pata nahi")
FLIRT = _any(
    rf"{_YOU_WERE}{_VERY} (?:cute|beautiful|gorgeous|handsome|pretty|hot|stunning|adorable|sweet|lovely|charming)", r"(?:hey|hi|hello) (?:cutie|beautiful|gorgeous|handsome)", r"cutie",
    r"(?:go (?:on|out on) a|our(?: first)?|on a) date", r"be my (?:girlfriend|boyfriend|valentine)", r"(?:have a )?crush on (?:you|u)", r"(?:i |really )(?:like|fancy) (?:you|u)", r"kiss(?:es)?",
    r"can'?t stop thinking about (?:you|u)", r"wish (?:you|u) were here", r"dream(?:t|ed)? (?:of|about) (?:you|u)", r"(?:bahut|bohot) (?:sundar|pyaari|pyari|cute)", marks="😘😍😉😏🥰💋😻")

# [name, how serious, phrases]. Insults come from toxicity.py.
RED = {
    "danger": ("serious", _any(
        r"kill(?:ing)? myself", r"(?:want to|wanna|going to|gonna|will|'ll) (?:hurt|harm) myself", r"(?:i )?(?:want|wanna) (?:to )?die", r"end my life", r"(?:commit )?suicide",
        r"don'?t want to live", r"mar jaa?u+n?g[ai]", r"jeena nahi")),
    "threats": ("serious", _any(
        r"(?:i(?:'ll| will|'m going to| am going to|'m gonna) )(?:kill|hurt|hit|beat|slap|destroy|ruin|expose|find) (?:you|u)", r"or else", r"(?:you|u)(?:'ll| will) (?:regret|pay for)(?: this| it)?",
        r"(?:i(?:'ll| will) )(?:leak|post|share|show everyone) (?:your|ur|those|the) (?:photos?|pics?|pictures?|chats?|messages?|videos?)", r"(?:you|u) better (?:not|watch)", r"dekh l(?:u|oo)ng[ai]", r"maar dunga")),
    "control": ("serious", _any(
        r"(?:send|share|give) (?:me )?(?:your|ur) (?:live )?(?:location|password|passcode)", r"(?:stop |don'?t (?:you )?(?:dare )?)talk(?:ing)? to (?:him|her|them|that)", r"(?:block|unfriend|delete) (?:him|her|them)",
        r"(?:you|u) (?:are not|aren'?t|'re not) allowed", r"(?:i|i'll) (?:won'?t|don'?t|will not|do not) (?:allow|permit) (?:you|u)", r"(?:show|let) me (?:see |check )?(?:your|ur) (?:phone|chats|messages)",
        r"(?:prove|send (?:me )?(?:a )?(?:pic|photo|proof)) (?:it|where|that|who)", r"who (?:were|are|r) (?:you|u) (?:with|talking to|texting)", r"why (?:were|are) (?:you|u) online", r"(?:usse|uss?e) baat mat")),
    "guilt": ("watch", _any(
        r"if (?:you|u) (?:really |truly |actually )?(?:loved?|cared?)(?: about| for)? me", r"if (?:you|u) (?:really |truly |actually )?cared", r"after (?:everything|all) (?:that )?(?:i(?:'ve| have)?|i did)", r"(?:you|u) (?:made|make) me (?:do|feel|cry|angry|mad)",
        r"(?:you|u) (?:never|don'?t(?: even)?) (?:care|loved?|cared)(?: about)?(?: me)?", r"(?:this|it)(?:'s| is) (?:all )?(?:your|ur) fault", r"(?:you|u) always (?:do this|ruin|forget|ignore)", r"(?:tumhari|teri) (?:hi )?(?:wajah|galti)")),
    "dismissal": ("watch", _any(
        r"(?:(?:you are|you're|youre|ur|u r|stop being)\s+(?:so |too |just |being )*(?:sensitive|dramatic|crazy|paranoid|overreacting|insane|imagining\w*))", r"stop overreacting", r"(?:it was|it'?s) just a joke",
        r"can'?t (?:you )?take a joke", r"(?:that|it) never happened", r"i never said that", r"(?:you|u) (?:are|r|'re) (?:making|imagining) (?:things|it|this)(?: up)?", r"get over it", r"natak (?:mat|band)", r"drama (?:mat|band)")),
}


def mark(texts: pd.Series, pattern: regex.Pattern) -> pd.Series:
    return texts.map(lambda t: pattern.search(t) is not None).astype(bool)
