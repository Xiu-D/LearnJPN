"""Builds every sound file in public/audio and the song timings in src/data/songs.gen.json.

    python tools/build_audio.py [kana] [words] [songs]      (default: all)

Speech: Open JTalk with the HTS voice "Mei". Singing: the same voice, one mora at a
time, re-pitched and stretched with the WORLD vocoder so each vowel starts on its beat.
"""
import json, os, re, subprocess, sys, warnings
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

warnings.filterwarnings("ignore")
import numpy as np
import pyopenjtalk
import pyworld as pw
from scipy.signal import butter, fftconvolve, lfilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public/audio"
SR = 48000
HOP = 0.005


def load(name):
    return json.loads((ROOT / "content" / name).read_text("utf8"))


def to_katakana(s):
    return "".join(chr(ord(c) + 96) if "ぁ" <= c <= "ゖ" else c for c in s)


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
HUM_SUNG = 0.04  # shorter in a song, where the note before runs into it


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


# ---------------------------------------------------------------- singing

SONORANT = set("ナニヌネノマミムメモヤユヨラリルレロワガギグゲゴザジズゼゾダデドバビブベボ")
_cache = {}


def analyse(mora):
    if mora not in _cache:
        x, _ = pyopenjtalk.tts(mora, speed=0.5, half_tone=-2)
        x = np.ascontiguousarray(x / 32768, dtype=float)
        f0, t = pw.harvest(x, SR, f0_floor=120, f0_ceil=700, frame_period=HOP * 1000)
        sp, ap = pw.cheaptrick(x, f0, t, SR), pw.d4c(x, f0, t, SR)
        db = 10 * np.log10(sp.mean(axis=1) + 1e-14)
        voiced = f0 > 0
        runs = np.flatnonzero(np.diff(np.concatenate([[0], voiced.astype(int), [0]])))
        v0, v1 = max(zip(runs[::2], runs[1::2]), key=lambda r: r[1] - r[0])
        # The vowel starts where the energy does: harvest also reports pitch in silent closures and nasals.
        body = np.median(db[v0 + (v1 - v0) // 2 : v1 - (v1 - v0) // 6])
        v0 += int(np.argmax(db[v0:v1] > body - 5))
        start = v0
        while start > 0 and db[start - 1] > body - 34 and v0 - start < int(0.14 / HOP):
            start -= 1
        while v1 - v0 > 20 and db[v1 - 1] < db[v0:v1].max() - 14:
            v1 -= 1
        _cache[mora] = (sp, ap, db, start, v0, v1, voiced)
    return _cache[mora]


def lead(mora):
    """Seconds a mora starts before its vowel, which is what falls on the beat."""
    _, _, _, start, v0, _, _ = analyse(mora)
    return (v0 - start) * HOP + (HUM_SUNG if mora[0] in HUMMED else PUFF if mora[0] in PUFFED else 0)


def sing(mora, pitches, gap):
    """pitches = [(hz, seconds)] sung on one vowel. Returns (samples, seconds before the vowel)."""
    sp, ap, db, start, v0, v1, voiced = analyse(mora)
    total = sum(d for _, d in pitches)
    n = max(12, int((total - gap) / HOP))
    head = min(int((0.08 if mora[0] in SONORANT else 0.05) / HOP), (v1 - v0) // 2, n // 2)
    tail = min(int(0.05 / HOP), (v1 - v0) // 4, n // 4)
    vowel = np.concatenate([
        np.arange(v0, v0 + head),
        np.linspace(v0 + head, v1 - tail, n - head - tail, endpoint=False),
        np.arange(v1 - tail, v1)])
    pre = np.arange(start, v0)
    pos = np.concatenate([pre, vowel])
    i = np.floor(pos).astype(int)
    frac = (pos - i)[:, None]
    j = np.minimum(i + 1, len(sp) - 1)
    S = np.exp((1 - frac) * np.log(sp[i] + 1e-16) + frac * np.log(sp[j] + 1e-16))
    A = (1 - frac) * ap[i] + frac * ap[j]

    # Hold the vowel at a steady level; consonants keep their natural balance to it.
    level_db = db[v0 + head : v1 - tail].mean()
    gain = np.full(len(pos), -26 - level_db)
    body = slice(len(pre) + head, len(pos))
    gain[body] += (level_db - (1 - frac[body, 0]) * db[i[body]] - frac[body, 0] * db[j[body]]) * 0.8
    release = int(0.06 / HOP)
    gain[-release:] -= np.linspace(0, 30, release)
    S *= 10 ** (gain[:, None] / 10)

    t = np.arange(n) * HOP
    target, at = np.zeros(n), 0.0
    for hz, d in pitches:
        target[t >= at - 1e-9] = np.log2(hz)
        at += d
    k = np.hanning(9)
    target = np.convolve(np.pad(target, 4, "edge"), k / k.sum(), "valid")
    target -= 0.6 / 12 * np.exp(-t / 0.035)
    target += 0.22 / 12 * np.sin(2 * np.pi * 5.4 * t) * np.clip((t - 0.3) / 0.3, 0, 1)
    early = voiced[pre] & (db[pre] > level_db - 26)
    f0 = np.concatenate([np.where(early, 2 ** target[0], 0), 2**target])
    y = pw.synthesize(f0, np.ascontiguousarray(S), np.ascontiguousarray(A), SR, HOP * 1000)
    # A high note can miss a vowel's lowest formant (ん above all), so even out what is actually heard.
    a = int((len(pre) + head) * HOP * SR)
    y *= (0.05 / (np.sqrt(np.mean(y[a : a + int((n - head - tail) * HOP * SR)] ** 2)) + 1e-9)) ** 0.85
    if mora[0] in HUMMED | PUFFED:
        extra = hum(pitches[0][0], HUM_SUNG, 0.05 * 0.28) if mora[0] in HUMMED else puff(sp[v0 + 3], mora[0] in "タテト", PUFF, 0.05 * 0.35)
        y = np.concatenate([extra, y])
    return y, lead(mora)


# ---------------------------------------------------------------- instruments

rng = np.random.default_rng(7)
STEP = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def midi(name, shift=0):
    return STEP[name[0]] + 12 * (int(name[-1]) + 1) + shift


def hz(m):
    return 440 * 2 ** ((m - 69) / 12)


def pluck(m, dur, bright=0.5, sustain=0.996):
    f = hz(m)
    n = int(SR / f)
    x = np.zeros(int(dur * SR))
    x[:n] = lfilter([bright], [1, bright - 1], rng.uniform(-1, 1, n))
    a = np.zeros(n + 2)
    a[0], a[n], a[n + 1] = 1, -0.5 * sustain, -0.5 * sustain
    y = lfilter([1], a, x)
    y *= np.minimum(1, np.arange(len(y))[::-1] / (0.05 * SR))
    return y / (np.abs(y).max() + 1e-9)


def mallet(m, dur=0.7):
    t = np.arange(int(dur * SR)) / SR
    f = hz(m)
    return (np.sin(2 * np.pi * f * t) * np.exp(-t * 7) + 0.35 * np.sin(2 * np.pi * 3.93 * f * t) * np.exp(-t * 22)) * np.minimum(1, t / 0.002)


def bass(m, dur=0.5):
    t = np.arange(int(dur * SR)) / SR
    f = hz(m)
    env = np.exp(-t * 5) * np.minimum(1, t / 0.004) * np.minimum(1, (dur - t) / 0.03)
    return (np.sin(2 * np.pi * f * t) + 0.4 * np.sin(4 * np.pi * f * t) + 0.15 * np.sin(6 * np.pi * f * t)) * env


def block(f=1150):
    t = np.arange(int(0.12 * SR)) / SR
    return (np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * f * 1.51 * t)) * np.exp(-t * 60)


def taiko():
    t = np.arange(int(0.45 * SR)) / SR
    return np.sin(2 * np.pi * (75 * t + 5 * (1 - np.exp(-t * 28)))) * np.exp(-t * 9)


def shaker():
    x = rng.uniform(-1, 1, int(0.07 * SR)) * np.exp(-np.arange(int(0.07 * SR)) / SR * 60)
    b, a = butter(2, 5000 / (SR / 2), "high")
    return lfilter(b, a, x)


def mix(track, x, at, gain):
    i = int(at * SR)
    if i < 0:
        x, i = x[-i:], 0
    x = x[: len(track) - i]
    track[i : i + len(x)] += x * gain


def reverb(x, wet, seconds=1.1):
    n = int(seconds * SR)
    ir = rng.normal(0, 1, n) * np.exp(-np.arange(n) / SR * 6 / seconds)
    b, a = butter(1, 3500 / (SR / 2))
    ir = lfilter(b, a, ir)
    ir /= np.sqrt(np.sum(ir**2))
    return x + wet * fftconvolve(x, ir)[: len(x)]


def chord_tones(name, shift):
    root = STEP[name[0]] + shift
    return root, [0, 3 if name.endswith("m") else 4, 7]


def band(kind, chords, bars, beat, beats, intro, melody, length, shift):
    y = np.zeros(int(length * SR))
    full = [chords[0]] * (intro // beats) + chords
    for b, ch in enumerate(full):
        halves = ch.split("/")
        for q in range(beats):
            at = (b * beats + q) * beat
            root, tones = chord_tones(halves[q * len(halves) // beats], shift)
            if kind == "march":
                mix(y, bass(36 + root % 12 + (7 if q % 4 == 2 else 0), beat * 0.9), at, 0.30 if q % 2 == 0 else 0)
                for e, tone in enumerate((tones[1], tones[2])):
                    mix(y, mallet(60 + (root + tone) % 12), at + beat / 2 * e, 0.10 if (q % 2) else 0.05)
                mix(y, block(1150 if q % 2 else 860), at, 0.07)
                mix(y, shaker(), at + beat / 2, 0.05)
                if q == 0:
                    mix(y, taiko(), at, 0.32)
            else:
                pattern = [0, 7, 12, 7]
                mix(y, pluck(48 + root % 12 + pattern[q], 2.2, 0.45), at, 0.22 if q == 0 else 0.13)
                if q == 2:
                    mix(y, pluck(60 + root % 12 + 7, 1.6, 0.6), at + beat / 2, 0.08)
                if q == 0 and b % 2 == 0:
                    mix(y, taiko(), at, 0.14)
    for at, m, dur in melody:
        if kind == "march":
            mix(y, mallet(m + 12, 0.6), at, 0.09)
        else:
            mix(y, pluck(m, max(1.0, dur + 0.5), 0.7), at, 0.20)
    return reverb(y, 0.16)


# ---------------------------------------------------------------- songs

VOWELS = {**{c: "aiueo"[i % 5] for i, c in enumerate("アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモラリルレロガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポ")},
          "ヤ": "a", "ユ": "u", "ヨ": "o", "ャ": "a", "ュ": "u", "ョ": "o", "ワ": "a", "ヲ": "o", "ン": "n"}


def parse(song):
    beat = 60 / song["bpm"]
    now = song["intro"]
    lines = []
    for line in song["lines"]:
        notes, start = [], now
        for tok in line["n"].split():
            head, *rest = tok.split(":")
            if head == "-":
                now += float(rest[0])
                continue
            beats = float(rest[1]) if len(rest) > 1 else 1
            m = midi(rest[0], song["transpose"])
            if head == "~":
                notes[-1]["pitches"].append((m, beats * beat))
            else:
                text, _, sound = head.partition("/")
                sound = to_katakana(sound or text.replace("ー", ""))
                notes.append({"x": text, "sound": sound, "at": now * beat, "pitches": [(m, beats * beat)]})
            now += beats
        lines.append({**{k: v for k, v in line.items() if k != "n" and v}, "start": start * beat, "end": now * beat, "notes": notes})
    return lines, now * beat


def build_song(item):
    global rng
    rng = np.random.default_rng(7)  # the same file every time, whichever process builds it
    sid, song = item
    beat = 60 / song["bpm"]
    lines, end = parse(song)
    chords = song["chords"].split()
    assert abs(len(chords) * song["beats"] * beat - (end - song["intro"] * beat)) < 1e-6, f"{sid}: chords do not fill the song"
    length = end + 1.6
    voice = np.zeros(int(length * SR))
    notes = [n for line in lines for n in line["notes"]]
    melody = []
    for a, n in enumerate(notes):
        dur = sum(d for _, d in n["pitches"])
        after = notes[a + 1] if a + 1 < len(notes) else None
        rest = after is None or after["at"] - n["at"] - dur > 0.05
        before = 0 if rest else lead(after["sound"])
        y, pre = sing(n["sound"], [(hz(m), d) for m, d in n["pitches"]], 0.04 if rest else min(before + 0.01, dur * 0.45))
        mix(voice, y, n["at"] - pre, 1)
        at = n["at"]
        for m, d in n["pitches"]:
            melody.append((at, m, d))
            at += d
    voice = level(reverb(voice, 0.10), 0.15)
    backing = band(song["band"], chords, len(chords), beat, song["beats"], song["intro"], melody, length, song["transpose"])
    backing = level(backing, 0.085, 0.7)
    encode(voice, OUT / "songs" / f"{sid}-voice.mp3", 72)
    encode(backing, OUT / "songs" / f"{sid}-band.mp3", 80)
    np.save(Path(os.environ["SONG_DEBUG"]) / f"{sid}.npy", voice) if os.environ.get("SONG_DEBUG") else None
    r = lambda v: round(v, 3)
    return sid, {
        **{k: song[k] for k in ("title", "zh", "credit")}, "beat": r(beat), "intro": r(song["intro"] * beat), "length": r(length),
        "lines": [{**{k: v for k, v in l.items() if k in ("row", "zh")}, "start": r(l["start"]), "end": r(l["end"]),
                   "notes": [{"x": n["x"], "v": VOWELS[n["sound"][-1]], "m": n["pitches"][0][0], "s": r(n["at"]),
                              "e": r(n["at"] + sum(d for _, d in n["pitches"]))} for n in l["notes"]]} for l in lines]}


def build_songs():
    with ProcessPoolExecutor(3) as pool:
        out = dict(pool.map(build_song, load("songs.json").items()))
    path = ROOT / "src/data/songs.gen.json"
    path.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", "utf8")
    print("songs", {k: v["length"] for k, v in out.items()})


if __name__ == "__main__":
    want = sys.argv[1:] or ["kana", "words", "songs"]
    with ThreadPoolExecutor(4) as threads:
        if "kana" in want:
            build_kana(threads)
        if "words" in want:
            build_words(threads)
    if "songs" in want:
        build_songs()
