"""Renders the sound effects in public/audio/sfx: quiz-show chimes, small shrine bells, wood, a card slap.

    python tools/build_sfx.py

Everything is made from sine waves, plucked strings and shaped noise, so nothing here belongs to anyone else.
src/lib/audio.ts plays the files; tools/check_audio.py measures them against the speech clips.
"""
import subprocess
from pathlib import Path

import numpy as np
from scipy.signal import butter, fftconvolve, lfilter, sosfilt

OUT = Path(__file__).resolve().parent.parent / "public/audio/sfx"
SR = 44100
rng = np.random.default_rng(3)


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def time(seconds):
    return np.arange(int(seconds * SR)) / SR


def band(x, low, high):
    return sosfilt(butter(2, [low, high], "band", fs=SR, output="sos"), x)


# ---------------------------------------------------------------- instruments

def bell(note, seconds=0.9, bright=1.0):
    """A small bowl bell: partials that do not line up, each a close pair so the tail shimmers."""
    t, f = time(seconds), hz(note)
    y = 0
    for ratio, amp, decay in ((1, 1, 5), (2, 0.30, 8), (2.76, 0.34 * bright, 11), (5.40, 0.16 * bright, 20), (8.93, 0.06 * bright, 34)):
        if ratio * f < 15000:
            y = y + amp * np.exp(-decay * t) * (np.sin(2 * np.pi * ratio * f * t) + 0.5 * np.sin(2 * np.pi * ratio * f * 1.0025 * t))
    return y * np.minimum(1, t / 0.0015)


def wood(note, seconds=0.35, decay=16):
    """A wooden bar hit with a hard mallet, with the knock of the mallet itself."""
    t, f = time(seconds), hz(note)
    y = np.sin(2 * np.pi * f * t) * np.exp(-decay * t) + 0.45 * np.sin(2 * np.pi * 3.93 * f * t) * np.exp(-decay * 3 * t)
    knock = band(rng.normal(0, 1, len(t)), 900, 5000) * np.exp(-t * 320)
    return (y + 0.5 * knock) * np.minimum(1, t / 0.0008)


def koto(note, seconds=1.0):
    """A plucked string: noise going round a loop as long as one wave."""
    n, part = divmod(SR / hz(note) - 0.5, 1)
    n = int(n)
    x = np.zeros(int(seconds * SR))
    x[:n] = lfilter([0.75], [1, -0.25], rng.uniform(-1, 1, n))
    a = np.zeros(n + 3)
    a[0] = 1
    # Each round softens the wave; the uneven weights tune it between two samples.
    a[n : n + 3] = -0.496 * np.array([1 - part, 1, part])
    y = lfilter([1], a, x)
    return y / np.abs(y).max()


def suzu(seconds, grains):
    """The bells of a shrine rope: many tiny ones, each ringing at its own pitch."""
    y = np.zeros(int((seconds + 0.3) * SR))
    t = time(0.3)
    for _ in range(grains):
        at = int(rng.beta(1.2, 2.5) * seconds * SR)
        f = rng.uniform(3600, 7800)
        y[at : at + len(t)] += rng.uniform(0.3, 1) * np.exp(-t * rng.uniform(18, 40)) * (np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * f * 1.48 * t))
    return y / np.abs(y).max()


def taiko(seconds=0.45):
    t = time(seconds)
    skin = np.sin(2 * np.pi * (150 * t + 3.2 * (1 - np.exp(-t * 30)))) * np.exp(-t * 11)
    stick = band(rng.normal(0, 1, len(t)), 500, 2600) * np.exp(-t * 90)
    return skin + 0.5 * stick


def card():
    """A karuta card slapped on a straw mat: the crack, the mat under it, then the card sliding off."""
    t = time(0.22)
    noise = rng.normal(0, 1, len(t))
    crack = band(noise, 1100, 7500) * np.exp(-t * 150)
    mat = np.sin(2 * np.pi * (215 * t + 1.1 * (1 - np.exp(-t * 70)))) * np.exp(-t * 38) + 0.5 * band(noise, 350, 1100) * np.exp(-t * 55)
    slide = band(rng.normal(0, 1, len(t)), 3500, 9500) * np.exp(-(((t - 0.075) / 0.028) ** 2)) * 0.10
    return 1.1 * crack + 0.9 * mat + slide


def mix(length, *parts):
    """parts = (seconds, sound, loudness)"""
    y = np.zeros(int(length * SR))
    for at, x, gain in parts:
        i = int(at * SR)
        x = x[: len(y) - i]
        y[i : i + len(x)] += gain * x
    return y


def room(x, wet=0.10, seconds=0.35):
    """A small wooden room."""
    t = time(seconds)
    echo = band(rng.normal(0, 1, len(t)), 300, 6000) * np.exp(-t * 6.9 / seconds)
    echo[: int(0.008 * SR)] = 0
    return x + wet * fftconvolve(x, echo / np.sqrt(np.sum(echo**2)))[: len(x)]


# ---------------------------------------------------------------- effects

def ping(note):
    return mix(0.95, (0, bell(note), 0.8), (0, wood(note), 0.55), (0, bell(note + 12, 0.5), 0.14))


def right(streak):
    """ピンポン, one step higher for each right answer in a row. Three, five and ten in a row get a richer one.

    A word may follow after a third of a second (half a second for the rich ones), so what matters comes first."""
    top = 84 + (0, 2, 4, 5, 7, 7, 9, 11, 12, 12)[streak - 1]
    pin, pon = ping(top), ping(top - 4)
    if streak not in (3, 5, 10):
        return room(mix(0.95, (0, pin, 1), (0.125, pon, 1), (0.125, suzu(0.18, 14), 0.10)))
    if streak == 3:
        return room(mix(1.25, (0, pin, 1), (0.10, pon, 0.95), (0.20, pin, 1), (0.30, pon, 1), (0.20, suzu(0.4, 40), 0.22)))
    # Strings run up into the chime, and every bell answers.
    run = [(0.036 * i, koto(top - 4 + step), 0.5) for i, step in enumerate((-12, -8, -5, 0, 4, 7))]
    parts = run + [(0.21, pin, 1), (0.31, pon, 1), (0.31, bell(top + 8, 1.1), 0.5), (0.21, suzu(0.6, 60), 0.26)]
    if streak == 10:
        parts += [(0, taiko(), 0.9), (0.21, taiko(), 0.8), (0.42, taiko(0.6), 1.1), (0.42, ping(top + 3), 1), (0.42, suzu(0.9, 110), 0.4)]
        parts += [(0.62 + 0.09 * i, bell(top + step, 0.9), 0.4) for i, step in enumerate((3, 8, 15))]
    return room(mix(1.5 if streak == 5 else 2.0, *parts))


def wrong():
    """Two soft knocks, going down a little. It says "not that one", nothing worse."""
    soft = lambda note: lfilter(*butter(1, 2600, fs=SR), wood(note, 0.4, 13))
    return room(mix(0.6, (0, soft(71), 1), (0.14, soft(66), 0.95)), 0.08)


def tap():
    t = time(0.07)
    return (np.sin(2 * np.pi * 1480 * t) + 0.6 * np.sin(2 * np.pi * 2630 * t)) * np.exp(-t * 95) * np.minimum(1, t / 0.0006) + 0.35 * band(rng.normal(0, 1, len(t)), 1500, 7000) * np.exp(-t * 400)


def done():
    """Three quick steps up, a held note, an answer, and every bell at once."""
    tune = [(0, 79), (0.11, 81), (0.22, 84), (0.33, 88), (0.62, 86), (0.75, 88), (0.88, 91)]
    parts = [(at, ping(n), 0.8 if at < 0.88 else 1.1) for at, n in tune]
    parts += [(at, koto(n - 12, 1.4), 0.4) for at, n in tune]
    parts += [(0.33, koto(60 + s, 1.4), 0.3) for s in (0, 7, 16)] + [(0.88 + 0.03 * i, koto(60 + s, 1.6), 0.36) for i, s in enumerate((0, 7, 12, 16, 19, 24))]
    parts += [(0.33, taiko(), 0.8), (0.75, taiko(), 0.6), (0.88, taiko(0.6), 1.1), (0.88, bell(84, 1.5), 0.6), (0.88, bell(96, 1.4), 0.4), (0.90, suzu(1.0, 130), 0.4)]
    return room(mix(2.5, *parts), 0.13, 0.5)


# ---------------------------------------------------------------- files

def loudness(x):
    """Loudest 60 ms as the ear hears it, in dB: low and very high tones count less (A-weighting)."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    weight = 1.2589 * 12194**2 * f**4 / ((f**2 + 20.6**2) * np.sqrt((f**2 + 107.7**2) * (f**2 + 737.9**2)) * (f**2 + 12194**2))
    y = np.fft.irfft(np.fft.rfft(x) * weight, len(x)) ** 2
    n = min(len(y), int(0.06 * SR))
    return 10 * np.log10(np.convolve(y, np.ones(n) / n, "valid").max() + 1e-12)


def save(name, x, level):
    """Speech clips reach about -17 dB on the same scale."""
    x = sosfilt(butter(2, 110, "high", fs=SR, output="sos"), x)
    fade = int(0.03 * SR)
    x[-fade:] *= np.linspace(1, 0, fade)
    x = x * 10 ** ((level - loudness(x)) / 20)
    # Round off the few peaks above the knee instead of making the whole sound quieter.
    knee = 0.6
    over = np.abs(x) > knee
    x[over] = np.sign(x[over]) * (knee + 0.25 * np.tanh((np.abs(x[over]) - knee) / 0.25))
    OUT.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "-", "-b:a", "96k", "-map_metadata", "-1", str(OUT / f"{name}.mp3")],
                   input=(x * 32767).astype("<i2").tobytes(), check=True)
    print(f"{name:9s} {len(x) / SR:.2f} s  {loudness(x):6.1f} dB  peak {np.abs(x).max():.2f}")


if __name__ == "__main__":
    for n in range(1, 11):
        save(f"right-{n}", right(n), -14.5)
    save("wrong", wrong(), -18.5)
    save("tap", tap(), -23)
    save("slap", card(), -13.5)
    save("done", done(), -14)
