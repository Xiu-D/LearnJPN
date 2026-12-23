"""Extracts kana stroke paths from KanjiVG into src/data/strokes.gen.json.

    python tools/build_strokes.py <folder with KanjiVG's kanji/*.svg>

Each stroke keeps its SVG path ("d", for drawing) and 32 evenly spaced points ("p", for judging handwriting).
KanjiVG (c) Ulrich Apel, CC BY-SA 3.0: the generated file carries the same licence.
"""
import json, re, sys
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
POINTS = 32


def points(d):
    tok = re.findall(r"[MmCcSsLl]|-?\d*\.?\d+(?:e-?\d+)?", d)
    i, cmd, cur, ctrl, out = 0, None, np.zeros(2), None, []
    def take(n):
        nonlocal i
        v = np.array([float(t) for t in tok[i : i + 2 * n]]).reshape(n, 2)
        i += 2 * n
        return v
    while i < len(tok):
        if tok[i].isalpha():
            cmd = tok[i]
            i += 1
        base = cur if cmd.islower() else np.zeros(2)
        k = cmd.upper()
        if k == "M":
            cur = take(1)[0] + base
            out.append(cur)
            ctrl = None
            continue
        if k == "L":
            seg = [cur, cur, (end := take(1)[0] + base), end]
        elif k == "C":
            seg = [cur, *(take(3) + base)]
        else:
            seg = [cur, 2 * cur - ctrl if ctrl is not None else cur, *(take(2) + base)]
        t = np.linspace(0, 1, 40)[1:, None]
        p0, p1, p2, p3 = seg
        out.extend((1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t**2 * p2 + t**3 * p3)
        cur, ctrl = p3, p2
    out = np.array(out)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))])
    at = np.linspace(0, s[-1], POINTS)
    return np.stack([np.interp(at, s, out[:, a]) for a in (0, 1)], 1)


def main(folder):
    kana = json.loads((ROOT / "content/kana.json").read_text("utf8"))["kana"].values()
    out = {}
    for ch in dict.fromkeys("".join(k[s] for s in ("h", "k") for k in kana) + "ー"):
        svg = (Path(folder) / f"{ord(ch):05x}.svg").read_text("utf8")
        paths = re.findall(r'<path id="[^"]*-s\d+"[^>]*\sd="([^"]+)"', svg)
        out[ch] = [{"d": d, "p": [round(float(v), 1) for v in points(d).ravel()]} for d in paths]
        assert paths, ch
    target = ROOT / "src/data/strokes.gen.json"
    target.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", "utf8")
    print(len(out), "characters,", sum(map(len, out.values())), "strokes,", target.stat().st_size // 1024, "KB")


main(sys.argv[1])
