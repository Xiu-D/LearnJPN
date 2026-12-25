"""Builds the spoken clips in public/audio/kana and public/audio/words with VOICEVOX, a neural Japanese voice.

    python tools/build_voice.py              what is missing or has changed since the last run; removes what is no longer used
    python tools/build_voice.py --all        everything (about 20 minutes)
    python tools/build_voice.py か さくら     just these

Words come from content/words.json and from the songs in content/tracks.json (their words and grammar examples).
The engine has to be running. Get and start it in another terminal (2 GB, Linux):

    tools/voicevox.sh ~/voicevox

Then run python tools/check_audio.py, which measures every clip. tools/voice.gen.json records how each clip
was made: `said` is the reading, with ' after the last high mora. Read the lines this tool prints after building:
a word the engine misreads from its usual spelling is built from its kana, and its pitch accent wants a look.
If one is wrong, put the right number in ACCENT and run this again.

The voice is VOICEVOX:WhiteCUL. Its terms allow free and commercial use as long as that credit is shown, which the
settings page and README.md do. Whoever uses the clips elsewhere has to show it too.
"""
import io
import json
import os
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
import wave
from concurrent.futures import ThreadPoolExecutor
from functools import cache

import numpy as np
from scipy.signal import butter, sosfiltfilt

from check_audio import AUDIO, KANA, ROOT, SR, all_words, clean, clip_id, cycles, held, kana_in, loudness

ENGINE = os.environ.get("VOICEVOX", "http://127.0.0.1:50121")
VOICE = 23  # WhiteCUL, its normal style
RECORD = ROOT / "tools/voice.gen.json"
LOUD, PEAK = -17, 0.85
# This voice speaks at about 245 Hz, but there its a and e sound as if it had to clear its throat. A little higher they are clean.
PITCH = np.log(272)  # for a single kana
RAISE = 0.12  # for words, in the same unit (the engine's pitchScale is another one)
STEP = SR // 200
FRAMES = 93.75  # the engine works in frames, this many a second
VERSION = 2  # raise it after changing how clips are made, so that all are built again

# Where the pitch falls, when the engine's dictionary is wrong: after this mora, 0 for not at all.
ACCENT = {"ゆみ": 2, "びよういん": 2}

# Words in which the voice breaks, creaks or swallows its first sound at RAISE and does not at this. Found by trying eight pitches
# for each word that a speech recogniser (vosk, Japanese) took for another
# one, alone or through noise.
RAISES = {"メロン": 0.24, "メモ": 0.24, "いいえ": 0.21, "べんとう": 0.21, "つき": 0.21, "えき": 0.21, "かお": 0.18, "そら": 0.18, "のろい": 0.18, "やっと": 0.18, "みかん": 0.18,
          "インタビュー": 0.18, "ハート": 0.18, "バナナ": 0.18, "いっせん": 0.18, "きっぷ": 0.18, "バス": 0.18, "あさ": 0.15, "あざやか": 0.15, "いき": 0.15, "ぎゃく": 0.15,
          "ひゃくえん": 0.15, "びょういん": 0.15, "ぜんぜんぜんせ": 0.15, "カレー": 0.15, "スキー": 0.15, "ミニカー": 0.15, "ライオン": 0.15, "おでん": 0.15, "かぜ": 0.15, "なぎさ": 0.15,
          "ばら": 0.15, "びゅうびゅう": 0.15, "ぴかぴか": 0.15, "カゴ": 0.15, "でんわ": 0.15, "はれ": 0.15, "しお": 0.09, "うえ": 0.09, "うみのいろ": 0.09, "こい": 0.09,
          "なにも": 0.09, "ぼく": 0.09, "むげん": 0.09, "スプーン": 0.09, "デビュー": 0.09, "ベル": 0.09, "うた": 0.09, "おしえて": 0.09, "かいわ": 0.09, "へいき": 0.09,
          "りゆう": 0.09, "シャワー": 0.09, "てがみ": 0.09, "メダル": 0.09, "あめ": 0.09, "におい": 0.09, "ブーツ": 0.09, "ちず": 0.09, "ボリューム": 0.09, "えび": 0.06,
          "ちょうちょう": 0.06, "ミステリアス": 0.06, "ぴょんぴょん": 0.06, "うさぎ": 0.06, "ぼうし": 0.06, "とり": 0.06, "かさ": 0.06, "チョーク": 0.06, "とおく": 0.06, "かぎ": 0,
          "びよういん": 0, "えんぴつ": 0, "うし": 0, "とけい": 0, "あか": 0, "ぶた": 0}
NO_BREATH = {"シャワー"}  # says ワ・ア before a breath, and so does わ alone

# Examples are given in kana only; the usual spelling tells the engine where words begin.
SPELLING = {"ねこのいえ": "猫の家", "わたしのほん": "私の本", "てがみ": "手紙", "ほしぞら": "星空", "しずかなうみ": "静かな海", "げんきなこども": "元気な子供",
            "れんこん": "蓮根", "えきにいく": "駅に行く", "うみにいく": "海に行く", "ぜんじつ": "前日", "ぜんはん": "前半", "うみのいろ": "海の色", "よるのそら": "夜の空",
            "きっぷ": "切符", "ひもをほどく": "紐を解く"}

VOWEL = {c: "アイウエオ"[i % 5] for i, c in enumerate("アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモラリルレロガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポ")}
VOWEL |= {"ヤ": "ア", "ユ": "ウ", "ヨ": "オ", "ャ": "ア", "ュ": "ウ", "ョ": "オ", "ワ": "ア", "ァ": "ア", "ィ": "イ", "ゥ": "ウ", "ェ": "エ", "ォ": "オ"}


def ask(path, body=None, **params):
    url = f"{ENGINE}/{path}?{urllib.parse.urlencode({'speaker': VOICE} | params)}"
    data = b"" if body is None else json.dumps(body).encode()
    with urllib.request.urlopen(urllib.request.Request(url, data, {"Content-Type": "application/json"}, method="POST")) as r:
        return r.read()


@cache
def asked(path, **params):
    """The same few sentences are needed for every try."""
    return ask(path, **params)


def to_katakana(s):
    return "".join(chr(ord(c) + 96) if "ぁ" <= c <= "ゖ" else c for c in s)


def sounds(s):
    """Spells ヒコウキ and ヒコオキ, or ハナヂ and ハナジ, the same way."""
    out = ""
    for c in to_katakana(s).replace("ヲ", "オ").replace("ヂ", "ジ").replace("ヅ", "ズ"):
        v = VOWEL.get(out[-1:], "")
        out += v if v and (c == "ー" or v + c in ("オウ", "エイ")) else c
    return out


def same(read, kana):
    """Whether this reading fits the kana. は and へ may be the particles, said wa and e."""
    a, b = sounds(read), sounds(kana)
    return len(a) == len(b) and all(x == y or y + x in ("ハワ", "ヘエ") for x, y in zip(a, b))


def reading(query):
    return "".join(m["text"] for p in query["accent_phrases"] for m in p["moras"])


# ---------------------------------------------------------------- what to say

def word_query(kana, jp):
    """The usual spelling gives the right pitch accent, but only if it is read as intended."""
    note = ""
    query = json.loads(ask("audio_query", text=jp))
    if not same(reading(query), kana):
        note = f"{jp} is read {reading(query)}"
        query = json.loads(ask("audio_query", text=kana))
        if not same(reading(query), kana):
            query["accent_phrases"] = json.loads(ask("accent_phrases", text=to_katakana(kana).replace("ヲ", "オ") + "'", is_kana="true"))
            note += ", and its kana too: no accent known"
    if kana in ACCENT:
        [phrase] = query["accent_phrases"]
        phrase["accent"] = ACCENT[kana] or len(phrase["moras"])
        query["accent_phrases"] = json.loads(ask("mora_data", query["accent_phrases"]))
        note = ""
    # Slower than people talk, as a teacher would, and short words slower still.
    query.update(speedScale={2: 0.72, 3: 0.8}.get(len(kana_in(kana)), 0.86), prePhonemeLength=0.08, postPhonemeLength=0.14)
    return query, note


def breath(last, speed=1):
    """A breath with the same vowel. Before a silence this voice sinks into a creak; before a breath it does not. The clip ends ahead of it."""
    return last | {"text": "ハ", "consonant": "h", "consonant_length": 0.08 * speed, "vowel": last["vowel"].replace("N", "a"), "vowel_length": 0.12 * speed}


def end_at(x, seconds):
    """The sound up to here, dying away."""
    x = x[: int(seconds * SR)].copy()
    n = int(0.09 * SR)
    x[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    return x


def say_word(kana, query):
    """The word cut out of running speech: a breath and です follow it without a pause."""
    speed = query["speedScale"]
    frames = lambda seconds: round((seconds or 0) / speed * FRAMES)
    up = lambda m: m | {"pitch": m["pitch"] + RAISES.get(kana, RAISE) if m["pitch"] > 0 else 0}
    phrases = [p | {"moras": [up(m) for m in p["moras"]]} for p in query["accent_phrases"]]
    end = frames(query["prePhonemeLength"]) + sum(
        frames(m["consonant_length"]) + frames(m["vowel_length"]) for p in phrases for m in [*p["moras"], *([p["pause_mora"]] if p["pause_mora"] else [])])
    last = phrases[-1]["moras"][-1]
    query = query | {"accent_phrases": phrases}
    if last["vowel"] not in "aiueoN":  # whispered: there is no voice that could creak
        return synthesize(query)
    if kana not in NO_BREATH:
        phrases[-1]["moras"].append(breath(last, speed))
    phrases += json.loads(asked("accent_phrases", text="です"))
    return end_at(synthesize(query), end / FRAMES)


def pause(seconds):
    return {"text": "、", "consonant": None, "consonant_length": None, "vowel": "pau", "vowel_length": seconds, "pitch": 0}


def long(moras):
    """Seconds the engine takes for them: it rounds every sound to whole frames."""
    return sum(round(s * FRAMES) / FRAMES for m in moras for s in (m["consonant_length"] or 0, m["vowel_length"]))


def in_sentence(sound, parts=2, seconds=0.38, pitch=PITCH, touching=False):
    """これは、か with the kana held a little and falling gently, then a breath and です. Alone, the engine whispers it or cuts it short.

    `parts` is how many beats share the vowel. `touching` leaves out the first pause.
    Returns the query and the seconds at which the kana begins and ends."""
    [phrase] = json.loads(asked("accent_phrases", text=sound + "'", is_kana="true"))
    [mora] = phrase["moras"]
    if mora["consonant"]:
        mora["consonant_length"] = max(mora["consonant_length"], 0.1 if touching else 0.06)
    # A capital letter means a whispered vowel, as in the す of です.
    mora.update(vowel=mora["vowel"].replace("I", "i").replace("U", "u"), vowel_length=seconds / parts)
    fall = np.linspace(0.02, -0.02, parts) if parts > 1 else [0]
    kana = [mora | {"pitch": pitch + f} | ({"consonant": None, "consonant_length": None} if i else {}) for i, f in enumerate(fall)]
    query = json.loads(asked("audio_query", text="これは"))
    [before] = query["accent_phrases"]
    lead = before["moras"] if touching else [*before["moras"], pause(0.35)]
    phrase.update(moras=[*(before["moras"] if touching else []), *kana, *([] if sound == "ワ" else [breath(kana[-1])])], pause_mora=None)
    before["pause_mora"] = pause(0.35)
    after = json.loads(asked("audio_query", text="です"))["accent_phrases"]
    query.update(accent_phrases=[*([] if touching else [before]), phrase, *after], speedScale=1, prePhonemeLength=0.1, postPhonemeLength=0.1)
    start = round(0.1 * FRAMES) / FRAMES + long(lead)
    return query, start, start + long(kana)


# ---------------------------------------------------------------- how it sounds

def synthesize(query, speaker=VOICE):
    with wave.open(io.BytesIO(ask("synthesis", query | {"outputSamplingRate": SR, "outputStereo": False}, enable_interrogative_upspeak="false", speaker=speaker))) as w:
        return np.frombuffer(w.readframes(w.getnframes()), "<i2") / 32768


def steps(x):
    """Loudness in steps of 5 ms."""
    return np.sqrt(np.mean(x[: len(x) // STEP * STEP].reshape(-1, STEP) ** 2, axis=1))


@cache
def hum():
    """The throat humming behind closed lips, taken from the b of これは べ said without a pause."""
    query, start, _ = in_sentence("ベ", touching=True)
    x = synthesize(query)[int((start + 0.012) * SR) :]
    bright = steps(sosfiltfilt(butter(4, 1500, "high", fs=SR, output="sos"), x[: SR // 5]))
    opens = int(np.argmax(bright > bright.max() * 0.25)) * STEP
    return sosfiltfilt(butter(4, 900, "low", fs=SR, output="sos"), x[: opens - SR // 250])[-int(0.055 * SR) :]


def filled(db):
    """The same curve without its valleys."""
    return np.minimum(np.maximum.accumulate(db), np.maximum.accumulate(db[::-1])[::-1])


def tone(x):
    """Pitch in semitones from its middle, in steps of 5 ms, 0 where there is none."""
    f0, _ = cycles(x)
    middle = np.median(f0[f0 > 0]) if (f0 > 0).any() else 1
    return 12 * np.log2(np.where(f0 > 0, f0, middle) / middle)


def flaws(x):
    """How far a held kana is from one steady sound; 0 is perfect. The engine is not used to holding a vowel:
    it may stop and start again half way, creak at the end, be over too soon or sound hoarse."""
    db, a, b = held(x)
    db = db[a:b]
    pitch = tone(x)[a:b]
    third = max(1, len(db) // 3)
    return (max(filled(db) - db) + 40 * np.mean(np.abs(pitch) > 4) + 60 * max(0, 0.27 - len(db) * 0.005)
            + max(0, db[:third].mean() - db[-third:].mean() - 6) / 2 + max(0, np.ptp(np.percentile(pitch, [8, 92])) - 3) / 2
            + max(0, 20 - clean(x)))


# Beats sharing the vowel, its seconds, and how far above PITCH; what worked most often comes first.
TRIES = [(3, 0.36, 0), (2, 0.30, 0), (3, 0.36, 0.03), (3, 0.36, -0.03), (2, 0.36, 0), (3, 0.30, 0.03), (2, 0.30, 0.03), (1, 0.30, 0.02), (3, 0.33, 0.06), (2, 0.33, -0.03)]
# As clean as the steadiest try, and a speech recogniser hears them better.
CLEAREST = {"ウ": (3, 0.33, 0.06), "ヌ": (3, 0.33, 0.06), "ジ": (3, 0.33, 0.12), "ピ": (3, 0.36, -0.03), "プ": (1, 0.30, -0.1), "シャ": (3, 0.36, 0.03),
            "ショ": (1, 0.30, -0.1), "ヒュ": (3, 0.33, 0.06), "ビュ": (3, 0.30, 0.03), "ビョ": (3, 0.30, 0.03)}


def say_kana(kana):
    """The steadiest of several tries at one kana.

    After a silence this voice starts が almost like か, so the hum that people make before が is put back."""
    sound = to_katakana(kana).replace("ヲ", "オ").replace("ヂ", "ジ").replace("ヅ", "ズ")
    best = None
    for parts, seconds, higher in [CLEAREST[sound]] if sound in CLEAREST else TRIES:
        query, start, end = in_sentence(sound, parts, seconds, PITCH + higher)
        x = end_at(synthesize(query), end)[int((start - 0.02) * SR) :]
        bad = flaws(x)
        if best is None or bad < best[0]:
            best = bad, x
        if bad < 3:
            break
    bad, x = best
    # Level out what is left of a dip.
    db, a, b = held(x)
    lift = np.zeros(len(db))
    lift[a:b] = np.minimum(6, filled(db[a:b]) - db[a:b])
    lift = np.convolve(lift, np.hanning(9) / np.hanning(9).sum(), "same")
    x *= 10 ** (np.interp(np.arange(len(x)) / STEP - 0.5, np.arange(len(lift)), lift) / 20)
    x = np.concatenate([np.zeros(SR // 10), x])
    if sound[0] in "ガギグゲゴザジズゼゾダデドバビブベボ":
        env = steps(x)
        at = int(np.argmax(env > env.max() * 0.04)) * STEP + SR // 250
        low = sosfiltfilt(butter(4, 900, "low", fs=SR, output="sos"), x)[at + SR // 10 : at + SR // 5]
        y = hum() * 0.35 * np.sqrt(np.mean(low**2) / np.mean(hum() ** 2))
        t = np.arange(len(y)) / SR
        x[at - len(y) : at] += y * np.clip(t / 0.02, 0, 1) * np.clip((len(y) / SR - t) / 0.008, 0, 1)
    return x, sound, f"not quite clean or steady ({bad:.1f})" if bad > 6 else ""


def tidy(x, before=0.035, after=0.09):
    """Even silence around the word, and the same loudness for all."""
    env = steps(x)
    heard = np.flatnonzero(env > env.max() * 0.015)
    first, last = heard[0] * STEP, (heard[-1] + 1) * STEP
    x = np.concatenate([np.zeros(SR // 10), x, np.zeros(SR // 10)])
    x = x[first + SR // 10 - int(before * SR) : last + SR // 10 + int(after * SR)].copy()
    n = int(0.012 * SR)
    x[:n] *= np.linspace(0, 1, n)
    x[-n * 2 :] *= np.linspace(1, 0, n * 2)
    x *= 10 ** ((LOUD - loudness(x)) / 20)
    return x * min(1, PEAK / np.abs(x).max())


def encode(x, path, quality=("-b:a", "64k")):
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "-", *quality, "-map_metadata", "-1", "-f", "mp3", str(path)],
        input=(np.clip(x, -1, 1) * 32767).astype("<i2").tobytes(), check=True)


# ---------------------------------------------------------------- files

def jobs():
    """{clip: (kana, usual spelling)}, without a spelling for the single kana."""
    out = {f"kana/{i}": (k["h"],) for i, k in KANA.items()}
    for kana, jp in all_words():
        jp = SPELLING.get(kana, jp)
        name = f"words/{clip_id(kana)}"
        other = out.setdefault(name, (kana, jp))[0]
        assert to_katakana(other) == to_katakana(kana), f"{kana} and {other} would share the clip {name}"
    return out


def main(args):
    everything = jobs()
    recipe = lambda job: " ".join(map(str, [*job, *([ACCENT[job[0]]] if job[0] in ACCENT else []), f"v{VERSION}"]))
    record = json.loads(RECORD.read_text("utf8")) if RECORD.exists() else {}
    names = [a for a in args if not a.startswith("-")]
    todo = {c: j for c, j in everything.items()
            if "--all" in args or j[0] in names or (not names and (not (AUDIO / f"{c}.mp3").exists() or record.get(c, {}).get("from") != recipe(j)))}

    def one(item):
        clip, job = item
        if len(kana_in(job[0])) > 1:
            query, note = word_query(*job)
            x = say_word(job[0], query)
            said = "/".join("".join(m["text"] + ("'" if i + 1 == p["accent"] < len(p["moras"]) else "") for i, m in enumerate(p["moras"])) for p in query["accent_phrases"])
        else:
            x, said, note = say_kana(job[0])
        encode(tidy(x), AUDIO / f"{clip}.mp3")
        return clip, {"from": recipe(job), "said": said}, note and f"{job[0]}: {note}. Said as {said}"

    try:
        with ThreadPoolExecutor(2) as pool:
            done = list(pool.map(one, todo.items()))
    except urllib.error.URLError as e:
        sys.exit(f"No VOICEVOX engine at {ENGINE} ({e.reason}). Start it with tools/voicevox.sh; see the top of this file.")
    record = {c: r for c, r in sorted((record | {c: r for c, r, _ in done}).items()) if c in everything}
    RECORD.write_text("{\n" + ",\n".join(f"{json.dumps(c)}: {json.dumps(r, ensure_ascii=False)}" for c, r in record.items()) + "\n}\n", "utf8")
    for folder in ("kana", "words"):
        for old in (AUDIO / folder).glob("*.mp3"):
            if f"{folder}/{old.stem}" not in everything:
                old.unlink()
    print(f"built {len(done)} of {len(everything)} clips", *[n for *_, n in done if n], sep="\n  ")


if __name__ == "__main__":
    main(sys.argv[1:])
