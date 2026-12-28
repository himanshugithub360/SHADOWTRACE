"""Which words of stop_hinglish.txt really show that a message is Hindi.

That file is a list of words to leave out of word clouds, so it also holds
English and chat slang ("the", "you", "good", "lol"). Counting those as Hindi
labelled plain English chats "Hinglish".
"""
from __future__ import annotations

from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS

_ENGLISH_OR_SLANG = set("""
able according accordingly actually afk aint allow allows anybody anyways apart appear aren arent aside ask asking
asl asap aunt bad bar basically bc bcoz bcz best better brb brief bro broo bros bruh bruhh btw bye byee byeee c came
cause causes certain certainly clearly com come comes couldn cu cuz cya d daily dam did didn didnt does doesn doesnt
doing don dont downwards dude dudee edu etcetera evening everybody everyday ex exactly example far fifth followed
following follows forth fr frfr frr furthermore fyi gets getting given gives gm gn gnight gnite goes going gone good
goodmorning goodnight got gotten greetings gud gudmorning gudnight gudnite guys guyss h ha haa haaa hadn hadnt haha
hahah hahaha hahahah hahahaha happens hardly hasn hasnt haven havent having hbu hehe hehehe hello help hey heyy
heyyy heyyyy hi hihi hither hiya hm hmm hmmm hmmmm hmmmmm hmmn hmnn honestly hopefully howbeit hru huh idc idk imho imo
inasmuch inner insofar inward isn isnt just k keeps kept kin kk kkk know known knows lately later lest let li like
liked likely literally little ll lmao lmaoo lmaooo log lol lolz look looking looks m main mainly maybe mean merely
message mightn mightnt morning msg msgg mustn mustnt n nah nahh nd near nearly necessary need needn neednt needs new ngl
night nite non nope normally novel np nvm o obviously oh oi oii ok okaay okay okayy okk old omg omg! ones ought outside
overall particular people ping placed pleasee pls plss plus plz plzss pm possible provides q que quite r really
reasonably regarding regardless regards right rofl s sa said sang saw say saying says second secondly seeing seen seeu
self selves sensible sent seriously seven shall shan shant shouldn shouldnt simply sir sir. somebody somewhat soon sorryy
soya sry sub sun sup sure t takecare taken tc teen tell tends th thank thanks thanku thankyou thankyouu thanx
thanxx thats theres thing think thinking thnks thnx thorough thoroughly thought thx tkcare took tried tries true truly
try trying ttyl tune twice tx ty tysm u uhhh um umm ummm unless unlikely unn unto ur urs use used useful uses using
usually v various ve viz want wants wasn wasnt way wbu went weren werent willing won wont wouldn wouldnt wtf x xd xdd
y ya yeah yes yo yup are bus
""".split())


def hindi_only(words: set[str]) -> set[str]:
    return {
        word for word in words
        if word.isascii() and word.isalpha() and len(word) > 1
        and word not in ENGLISH_STOP_WORDS and word not in _ENGLISH_OR_SLANG
    }
