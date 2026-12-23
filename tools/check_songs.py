"""Measures the sung stems against the score: pitch per note (cents) and vowel onset (ms)."""
import json, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np, pyworld as pw

ROOT = Path(__file__).resolve().parent.parent
SR = 24000


def check(sid):
    song = json.loads((ROOT / "src/data/songs.gen.json").read_text("utf8"))[sid]
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(ROOT / f"public/audio/songs/{sid}-voice.mp3"), "-f", "s16le", "-ar", str(SR), "-ac", "1", "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, "<i2").astype(float) / 32768
    f0, t = pw.harvest(x, SR, f0_floor=150, f0_ceil=900)
    rows = []
    for n in (n for l in song["lines"] for n in l["notes"]):
        # Short notes end early, for the next consonant; glides such as わ settle late.
        mid = f0[(t > n["s"] + 0.08) & (t < min(n["e"] - 0.13, n["s"] + 0.55))]
        mid = mid[mid > 0]
        cents = 1200 * np.log2(np.median(mid) / (440 * 2 ** ((n["m"] - 69) / 12))) if len(mid) else float("nan")
        seg = lambda a, b: np.sqrt(np.mean(x[int(max(a, 0) * SR):int(b * SR)] ** 2) + 1e-12)
        env = np.array([seg(n["s"] + k / 100, n["s"] + k / 100 + 0.02) for k in range(int((n["e"] - n["s"]) * 70))])
        onset = 10 * int(np.argmax(env > 0.4 * np.median(env)))
        rows.append((n["x"], cents, 20 * np.log10(seg(n["s"] + 0.03, n["s"] + 0.2)), onset))
    return sid, rows


if __name__ == "__main__":
    bad = 0
    with ProcessPoolExecutor(3) as pool:
        for sid, rows in pool.map(check, json.loads((ROOT / "src/data/songs.gen.json").read_text("utf8"))):
            c = np.array([r[1] for r in rows]); v = np.array([r[2] for r in rows])
            print(f"{sid}: {len(rows)} notes, median |error| {np.nanmedian(abs(c)):.0f} cents, max {np.nanmax(abs(c)):.0f}, unvoiced {np.isnan(c).sum()}, loudness {v.min():.0f}..{v.max():.0f} dB, latest vowel {max(r[3] for r in rows)} ms")
            off = [f"{x} {e:.0f}c {d:.0f}dB {o}ms" for x, e, d, o in rows if not abs(e) < 50 or d < np.median(v) - 7 or o > 60]
            if off: bad += len(off); print("   check:", ", ".join(off))
    sys.exit(bad > 0)
