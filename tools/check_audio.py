"""Measures every clip in public/audio and lists the bad ones: missing, too short or long, cut at either end,
clipped, whispered, hoarse, unsteady in pitch, or louder or softer than the rest. Compares the effects with the speech too.

    python tools/check_audio.py [-v]        (-v prints the numbers of every clip)
"""
import json
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
AUDIO = ROOT / "public/audio"
SR = 24000
MB = 1e6


def content(name):
    return json.loads((ROOT / "content" / name).read_text("utf8"))


KANA = content("kana.json")["kana"]
IDS = {k[s]: i for i, k in KANA.items() for s in ("h", "k")}
SMALL = dict(zip("っッぁァぃィぅゥぇェぉォ", ("q", "q", "xa", "xa", "xi", "xi", "xu", "xu", "xe", "xe", "xo", "xo")))


def kana_in(word):
    return re.findall(".[ゃゅょャュョ]?", word)


def clip_id(word):
    """Same as clipId in src/data/course.ts."""
    return "-".join(IDS.get(c) or SMALL.get(c, "long") for c in kana_in(word))


def all_words():
    """[(kana, usual spelling)] of the course, then of the songs with the examples on their title page."""
    rows = [w for script in content("words.json").values() for row in script.values() for w in row]
    for track in content("tracks.json")["tracks"]:
        rows += track["words"] + [(e[0], e[0]) for e in track["grammar"]["examples"]]
    # A word of a song that the course has too keeps the clip of the course.
    return list({w[0]: (w[0], w[1]) for w in reversed(rows)}.values())[::-1]


def decode(path, rate=SR):
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(path), "-f", "f32le", "-ac", "1", "-ar", str(rate), "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, "<f4").astype(float)


def loudness(x, rate=SR, window=0.06):
    """Loudest 60 ms as the ear hears it, in dB: low and very high tones count less (A-weighting)."""
    f = np.fft.rfftfreq(len(x), 1 / rate)
    weight = 1.2589 * 12194**2 * f**4 / ((f**2 + 20.6**2) * np.sqrt((f**2 + 107.7**2) * (f**2 + 737.9**2)) * (f**2 + 12194**2))
    y = np.fft.irfft(np.fft.rfft(x) * weight, len(x)) ** 2
    n = min(len(y), int(window * rate))
    return 10 * np.log10(np.convolve(y, np.ones(n) / n, "valid").max() + 1e-12)


def held(x):
    """Where the held part of a kana begins and ends, in steps of 5 ms, and its loudness in dB."""
    env = np.sqrt(np.mean(x[: len(x) // (SR // 200) * (SR // 200)].reshape(-1, SR // 200) ** 2, axis=1))
    env = np.convolve(env, np.ones(3) / 3, "same")
    db = 20 * np.log10(env / env.max() + 1e-4)
    return db, int(np.argmax(db > -6)), len(db) - int(np.argmax(db[::-1] > -15))


def cycles(x, lowest=150, highest=450, window=0.04):
    """The voice in steps of 5 ms: its pitch in Hz, 0 where there is none, and how much clean tone there is over noise, in dB.
    After Boersma (1993): how alike each cycle is to the next. pyworld's trackers lose this voice on some clean kana."""
    n = int(window * SR)
    x = np.pad(x - x.mean(), n // 2)
    parts = np.lib.stride_tricks.sliding_window_view(x, n)[: len(x) - n : SR // 200]
    shape = np.hanning(n)
    own = np.fft.irfft(np.abs(np.fft.rfft(shape, 2 * n)) ** 2)[: n // 2]
    r = np.fft.irfft(np.abs(np.fft.rfft((parts - parts.mean(axis=1, keepdims=True)) * shape, 2 * n)) ** 2)[:, : n // 2] / own
    # Two cycles are as alike as one, so shorter is better when it is close.
    low, high = SR // highest, SR // lowest
    r = r[:, low:high] / np.maximum(r[:, :1], 1e-9)
    at = np.argmax(r - 0.03 * np.log2(np.arange(low, high) / low), axis=1)
    alike = np.clip(r[np.arange(len(r)), at], 1e-3, 0.9999)
    return np.where(alike > 0.6, SR / (low + at), 0), 10 * np.log10(alike / (1 - alike))


def clean(x):
    """Clean tone over noise in a held vowel, in dB. A healthy a has 15 to 20; below 13 people hear a rough throat."""
    _, a, b = held(x)
    middle = cycles(x)[1][a + 3 : b - 3]
    return float(np.mean(middle)) if len(middle) else 0.0


def measure(path):
    x = decode(path)
    top = np.abs(x).max()
    if top < 0.01:
        return {"silent": True}
    # 5 ms steps.
    step = SR // 200
    env = np.sqrt(np.mean(x[: len(x) // step * step].reshape(-1, step) ** 2, axis=1))
    heard = np.flatnonzero(env > env.max() * 0.03)
    f0 = cycles(x)[0]
    env = env[: len(f0)]
    f0 = f0[: len(env)]
    voiced = f0[(f0 > 0) & (env > env.max() * 0.1)]
    # Pitch cannot be measured well where the sound sets in and dies away.
    clear = f0[(f0 > 0) & (env > env.max() * 0.25)]
    middle = 12 * np.log2(clear / np.median(clear)) if len(clear) else np.zeros(1)
    return {
        "silent": False, "peak": top, "flat": int((np.abs(x) > 0.985 * top).sum()), "loud": loudness(x), "length": (heard[-1] - heard[0] + 1) * 0.005,
        "before": heard[0] * 0.005, "start": env[0] / env.max(), "end": env[-1] / env.max(), "voiced": len(voiced) * 0.005,
        "pitch": float(np.median(voiced)) if len(voiced) else 0, "range": float(np.percentile(middle, 95) - np.percentile(middle, 5)),
        "clean": clean(x),
    }


def check():
    clips = {f"kana/{i}": 1 for i in KANA} | {f"words/{clip_id(k)}": len(kana_in(k)) for k, _ in all_words()}
    effects = [f"sfx/{n}" for n in ["wrong", "tap", "slap", "done", *(f"right-{i}" for i in range(1, 11))]]
    problems = [f"{c}: missing" for c in [*clips, *effects] if not (AUDIO / f"{c}.mp3").exists()]
    names = [c for c in [*clips, *effects] if (AUDIO / f"{c}.mp3").exists()]
    with ThreadPoolExecutor(3) as pool:
        found = dict(zip(names, pool.map(lambda c: measure(AUDIO / f"{c}.mp3"), names)))
    speech = {c: m for c, m in found.items() if c in clips and not m["silent"]}
    usual = float(np.median([m["loud"] for m in speech.values()]))
    for c, m in found.items():
        bad = []
        if m["silent"]:
            bad = ["silent"]
        else:
            if m["peak"] > 0.97 or m["flat"] > 40:
                bad.append(f"clipped ({m['flat']} samples at {m['peak']:.2f})")
            if c in clips:
                n = clips[c]
                low, high = (0.28, 0.65) if n == 1 and c.startswith("kana") else (0.10 * n + 0.08, 0.26 * n + 0.45)
                if not low <= m["length"] <= high:
                    bad.append(f"lasts {m['length']:.2f} s, expected {low:.2f} to {high:.2f}")
                if m["start"] > 0.03 or m["before"] < 0.01:
                    bad.append("cut at the start")
                if m["before"] > 0.12:
                    bad.append(f"starts {m['before']:.2f} s late")
                if m["end"] > 0.03:
                    bad.append("cut at the end")
                if abs(m["loud"] - usual) > 2.5:
                    bad.append(f"{m['loud'] - usual:+.1f} dB against the others")
                if m["voiced"] < (0.2 if n == 1 else 0.035 * n):
                    bad.append(f"whispered (voice for {m['voiced']:.2f} s)")
                if n == 1 and c.startswith("kana") and m["clean"] < 13:
                    bad.append(f"hoarse ({m['clean']:.1f} dB of tone over noise)")
                if n == 1 and m["range"] > 6:
                    bad.append(f"pitch wanders over {m['range']:.1f} semitones")
            elif not (-9 if c == "sfx/tap" else -4) <= m["loud"] - usual <= 5:
                bad.append(f"effect is {m['loud'] - usual:+.1f} dB against speech")
        problems += [f"{c}: {b}" for b in bad]
        if "-v" in sys.argv and not m["silent"]:
            print(f"{c:34s}", " ".join(f"{k} {v:.2f}" for k, v in m.items() if k != "silent"))
    for folder in ("kana", "words"):
        group = [m for c, m in speech.items() if c.startswith(folder)]
        if group:
            span = lambda k: "{:.2f} to {:.2f}".format(*np.percentile([m[k] for m in group], [0, 100]))
            print(f"{folder}: {len(group)} clips, {span('length')} s, loudness {span('loud')} dB, highest peak {max(m['peak'] for m in group):.2f}, middle pitch {np.median([m['pitch'] for m in group]):.0f} Hz")
    for c in effects:
        if c in found:
            print(f"{c}: {found[c]['loud'] - usual:+.1f} dB against speech, peak {found[c]['peak']:.2f}")
    extra = [str(p.relative_to(AUDIO)) for d in ("kana", "words") for p in (AUDIO / d).glob("*.mp3") if str(p.relative_to(AUDIO))[:-4] not in clips]
    problems += [f"{p}: nothing uses it" for p in extra]
    size = sum(p.stat().st_size for d in ("kana", "words") for p in (AUDIO / d).glob("*.mp3")) / MB
    print(f"speech files: {size:.2f} MB")
    if size > 6:
        problems.append("speech files are over 6 MB")
    print(f"\n{len(problems)} problems", *problems, sep="\n- ") if problems else print("\nAll good")
    return not problems


if __name__ == "__main__":
    sys.exit(0 if check() else 1)
