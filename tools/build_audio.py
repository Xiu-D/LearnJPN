"""Builds every sound file in public/audio.

    python tools/build_audio.py [kana] [words]      (default: all)

Speech: Open JTalk with the HTS voice "Mei".
"""
import json, re, subprocess, sys, warnings
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

warnings.filterwarnings("ignore")
import numpy as np
import pyopenjtalk
import pyworld as pw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public/audio"
SR = 48000
HOP = 0.005


def load(name):
    return json.loads((ROOT / "content" / name).read_text("utf8"))


def to_katakana(s):
    return "".join(chr(ord(c) + 96) if "ぁ" <= c <= "ゖ" else c for c in s)


VOWELS = {**{c: "aiueo"[i % 5] for i, c in enumerate("アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモラリルレロガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポ")},
          "ヤ": "a", "ユ": "u", "ヨ": "o", "ャ": "a", "ュ": "u", "ョ": "o", "ワ": "a", "ヲ": "o", "ン": "n"}


def long_vowels(s):
    """Spells ヒコウキ and ヒコーキ, or ハナヂ and ハナジ, the same way."""
    out = ""
    for c in s.replace("ヲ", "オ").replace("ヂ", "ジ").replace("ヅ", "ズ").replace("’", ""):
        v = VOWELS.get(out[-1:], "")
        out += "アイウエオ"["aiueo".index(v)] if v and v in "aiueo" and (c == "ー" or (v + c) in ("oウ", "eイ")) else c
    return out


def encode(x, path, kbps=64):
    path.parent.mkdir(parents=True, exist_ok=True)
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()
    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "-",
         "-ar", "44100", "-b:a", f"{kbps}k", "-map_metadata", "-1", str(path)],
        input=pcm, check=True)


def trim(x, before=0.03, after=0.08, floor=0.012):
    loud = np.where(np.abs(x) > floor * np.abs(x).max())[0]
    a = max(0, loud[0] - int(before * SR))
    b = min(len(x), loud[-1] + int(after * SR))
    y = x[a:b].copy()
    n = int(0.01 * SR)
    y[:n] *= np.linspace(0, 1, n)
    y[-n:] *= np.linspace(1, 0, n)
    return y


def level(x, rms=0.13, peak=0.92):
    voiced = x[np.abs(x) > 0.05 * np.abs(x).max()]
    x = x * rms / np.sqrt(np.mean(voiced**2))
    return x * min(1, peak / np.abs(x).max())


# The voice starts だ like た and ば like ぱ. People let the throat hum before だ and ば, and puff some air after た and ぱ.
HUMMED = set("ガギグゲゴザジズゼゾダヂヅデドバビブベボ")
PUFFED = set("タテトパピプペポ")
HUM, PUFF = 0.075, 0.03


def hum(f, seconds, rms):
    """The voice heard through closed lips or tongue: the lowest few harmonics only."""
    t = np.arange(int(seconds * SR)) / SR
    phase = 2 * np.pi * np.cumsum(np.linspace(0.92, 1, len(t)) * f) / SR
    y = sum(a * np.sin(k * phase) for k, a in ((1, 1), (2, 0.5), (3, 0.25), (4, 0.1)))
    y *= np.clip(t / 0.02, 0, 1) * np.clip((seconds - t) / 0.008, 0, 1)
    return y * rms / np.sqrt(np.mean(y**2))


def puff(envelope, sharp, seconds, rms):
    """Breath shaped by the mouth of the vowel that follows, bright after a t and dull after a p."""
    n = max(4, int(seconds / HOP) + 1)
    S = np.tile(envelope, (n, 1))
    S[:, int(2800 / (SR / 2) * S.shape[1]):] *= 16 if sharp else 0.06
    y = pw.synthesize(np.zeros(n), np.ascontiguousarray(S), np.ones_like(S), SR, HOP * 1000)[: int(seconds * SR)]
    t = np.arange(len(y)) / SR
    y *= np.clip(t / 0.001, 0, 1) * np.clip((seconds - t) / 0.006, 0, 1)
    return y * rms / np.sqrt(np.mean(y**2) + 1e-12)


def add_start(x, first):
    """Puts the missing hum or puff in front of a word that begins with this kana."""
    if first not in HUMMED | PUFFED:
        return x
    x = np.ascontiguousarray(x, dtype=float)
    f0, t = pw.harvest(x, SR, f0_floor=120, f0_ceil=500, frame_period=HOP * 1000)
    begin = int(np.argmax(np.abs(x) > 0.05 * np.abs(x).max()))
    i = next(i for i in range(int(begin / SR / HOP), len(f0)) if f0[i] > 0)
    vowel = np.sqrt(np.mean(x[int(i * HOP * SR) + int(0.02 * SR) :][: int(0.05 * SR)] ** 2))
    if first in HUMMED:
        y = hum(np.median(f0[i : i + 6][f0[i : i + 6] > 0]), HUM, vowel * 0.28)
    else:
        y = puff(pw.cheaptrick(x, f0, t, SR)[i + 3], first in "タテト", PUFF, vowel * 0.35)
    pad = max(0, len(y) - begin)
    x = np.concatenate([np.zeros(pad), x])
    end = begin + pad
    x[end - len(y) : end] += y
    return x


def speak(text, speed, half_tone=-2):
    x, _ = pyopenjtalk.tts(text, speed=speed, half_tone=half_tone)
    return level(trim(add_start(x / 32768, to_katakana(pyopenjtalk.g2p(text, kana=True))[0])))


# ---------------------------------------------------------------- speech clips

def build_kana(pool):
    kana = load("kana.json")["kana"]
    list(pool.map(lambda kv: encode(speak(kv[1]["k"], 0.62), OUT / "kana" / f"{kv[0]}.mp3"), kana.items()))
    print("kana", len(kana))


def clip_id(word):
    """Same as clipId in src/data/course.ts."""
    ids = {k[s]: i for i, k in load("kana.json")["kana"].items() for s in ("h", "k")}
    small = dict(zip("っッぁァぃィぅゥぇェぉォ", ("q", "q", "xa", "xa", "xi", "xi", "xu", "xu", "xe", "xe", "xo", "xo")))
    return "-".join(ids.get(c) or small.get(c, "long") for c in re.findall(".[ゃゅょャュョ]?", word))


def build_words(pool):
    words = [(kana, jp) for script in load("words.json").values() for row in script.values() for kana, jp, *_ in row]

    def one(w):
        kana, jp = w
        want = to_katakana(kana)
        # Kanji give the right pitch accent, but only if they are read as intended.
        got = pyopenjtalk.g2p(jp, kana=True)
        ok = long_vowels(got) == long_vowels(want)
        encode(speak(jp if ok else want, 0.85), OUT / "words" / f"{clip_id(kana)}.mp3")
        return None if ok else f"{jp}: read as {got}, used {want}"

    notes = [n for n in pool.map(one, words) if n]
    print("words", len(words), *notes, sep="\n  ")


if __name__ == "__main__":
    want = sys.argv[1:] or ["kana", "words"]
    with ThreadPoolExecutor(4) as threads:
        if "kana" in want:
            build_kana(threads)
        if "words" in want:
            build_words(threads)
