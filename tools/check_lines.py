"""Measures the clips in public/audio/say (tools/build_lines.py) and lists the bad ones: missing, not used, too short or long,
cut at either end, clipped, whispered, hoarse at the end, louder or softer than the rest, or read otherwise than written.

    python tools/check_lines.py [-v]        (-v prints the numbers of every clip)

OUT names another folder; then what is missing there is only counted.
"""
import json
import os
import re
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np

from build_lines import OUT, RECORD, VOICES, recipe
from check_audio import MB, SR, cycles, decode, kana_in, loudness
from study import plain, reading, spoken

MOST = 95  # MB
CREAK = 2  # dB of tone over noise in the last vowel; without the trick with the breath more than half of the clips are near this
STEP = SR // 200


def measure(path, who):
    x = decode(path)
    if not len(x) or np.abs(x).max() < 0.01:
        return None
    top = np.abs(x).max()
    env = np.sqrt(np.mean(x[: len(x) // STEP * STEP].reshape(-1, STEP) ** 2, axis=1))
    heard = np.flatnonzero(env > env.max() * 0.03)
    pitch, clean = cycles(x, **VOICES[who][2])
    n = min(len(env), len(pitch))
    env, pitch, clean = env[:n], pitch[:n], clean[:n]
    voiced = np.flatnonzero((pitch > 0) & (env > env.max() * 0.1))
    # The last 60 ms of voice, without the dying away; a creak covers all of it.
    last = np.arange(max(0, voiced[-1] - 16), max(1, voiced[-1] - 4)) if len(voiced) else [0]
    return {"peak": top, "flat": int((np.abs(x) > 0.985 * top).sum()), "loud": loudness(x), "length": (heard[-1] - heard[0] + 1) * 0.005, "all": len(x) / SR,
            "start": env[0] / env.max(), "end": env[-1] / env.max(), "voiced": len(voiced) * 0.005, "pitch": float(np.median(pitch[voiced])) if len(voiced) else 0,
            "clean": float(np.mean(clean[voiced])) if len(voiced) else 0, "last": float(np.median(clean[last]))}


def check():
    clips = spoken()
    record = json.loads(RECORD.read_text("utf8")) if RECORD.exists() else {}
    files = {p.stem: p for p in OUT.glob("*.mp3")}
    missing = [i for i in clips if i not in files]
    problems = [f"{i}: nothing uses it" for i in files if i not in clips]
    if "OUT" in os.environ:
        print(f"{len(missing)} not there")
    else:
        problems += [f"{i} {clips[i]['at']}: missing, {plain(clips[i]['text'])}" for i in missing]
    names = [i for i in clips if i in files]
    if not names:
        sys.exit(f"No clips in {OUT}")
    if record:
        problems += [f"{i}: out of date, run tools/build_lines.py" for i in names if record.get(i, [""])[0] != recipe(clips[i])]
    with ThreadPoolExecutor(4) as pool:
        found = dict(zip(names, pool.map(lambda i: measure(files[i], clips[i]["voice"]), names)))
    good = {i: m for i, m in found.items() if m}
    usual = float(np.median([m["loud"] for m in good.values()]))
    for i, m in found.items():
        clip = clips[i]
        bad = []
        if not m:
            bad = ["silent"]
        else:
            kana = reading(clip["text"])
            n = len(kana_in("".join(re.findall("[ぁ-ゖァ-ヺー]", kana))))
            stops = len(re.findall("[、。！？…：・\n\u3000]+", kana))
            low, high = 0.085 * n + 0.05, 0.24 * n + 0.45 + 0.6 * stops + (2 if re.search(r"\d-\d", clip["text"]) else 0)
            if not low <= m["length"] <= high:
                bad.append(f"lasts {m['length']:.2f} s, expected {low:.2f} to {high:.2f}")
            if m["peak"] > 0.99 or m["flat"] > 60:
                bad.append(f"clipped ({m['flat']} samples at {m['peak']:.2f})")
            if m["start"] > 0.03:
                bad.append("cut at the start")
            if m["end"] > 0.03:
                bad.append("cut at the end")
            if abs(m["loud"] - usual) > 3:
                bad.append(f"{m['loud'] - usual:+.1f} dB against the others")
            if m["voiced"] < 0.03 * n:
                bad.append(f"whispered (voice for {m['voiced']:.2f} s)")
            if m["last"] < CREAK:
                bad.append(f"hoarse at the end ({m['last']:.1f} dB of tone over noise)")
        problems += [f"{i} {clip['at']}: {b}, {plain(clip['text'])}" for b in bad]
        if "-v" in sys.argv and m:
            print(i, " ".join(f"{k} {v:.2f}" for k, v in m.items()), plain(clip["text"]))
    for who in VOICES:
        group = [m for i, m in good.items() if clips[i]["voice"] == who]
        if group:
            span = lambda k: "{:.1f} to {:.1f}, middle {:.1f}".format(*np.percentile([m[k] for m in group], [0, 100, 50]))
            print(f"voice {who}: {len(group)} clips, {sum(m['all'] for m in group) / 60:.0f} minutes, {span('length')} s, loudness {span('loud')} dB, {np.median([m['pitch'] for m in group]):.0f} Hz")
            last = [m["last"] for m in group]
            print(f"  tone over noise {np.median([m['clean'] for m in group]):.1f} dB, at the end {np.median(last):.1f}; below 8 there: {np.mean(np.array(last) < 8):.1%}")
    size = sum(p.stat().st_size for p in files.values()) / MB
    print(f"{size:.1f} MB, {size * 1000 / len(files):.1f} kB a clip")
    if size > MOST:
        problems.append(f"together over {MOST} MB")
    print(f"\n{len(problems)} problems", *problems, sep="\n- ") if problems else print("\nAll good")
    return not problems


if __name__ == "__main__":
    sys.exit(0 if check() else 1)
