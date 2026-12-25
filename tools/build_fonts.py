"""Subsets the two web fonts to the characters the app uses.

    python tools/build_fonts.py <folder with the unpacked @fontsource/huninn and @fontsource/klee-one>

Huninn (interface) covers every character in src/, content/ and index.html.
Klee One (handwritten-style kana) covers kana, the origin kanji and the Japanese of words, songs, exam and everyday life.
Run it again after adding text; `npm test` fails when a character is missing.
"""
import io, json, re, sys
from pathlib import Path
from fontTools import subset
from fontTools.merge import Merger
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
KANA = "".join(map(chr, [*range(0x3041, 0x3097), *range(0x30A1, 0x30FB), 0x30FC]))


def used_everywhere():
    files = [ROOT / "index.html", *(ROOT / "content").rglob("*.json"), *(p for p in (ROOT / "src").rglob("*") if p.suffix in (".ts", ".tsx"))]
    return "".join(f.read_text("utf8") for f in files)


RUBY = re.compile(r"\{([^|}]+)\|([^}]+)\}")
# Fields whose text is Chinese: only what is written {漢字|かな} in them is Japanese.
CHINESE = {"zh", "why", "note", "tip", "tips", "when", "explain", "watch", "scene", "place", "where", "goal", "about", "title", "seal", "trad", "form"}


def japanese_in(value, key=""):
    """The Japanese of content/exam and content/life. A pair of texts is a sentence and its meaning."""
    if isinstance(value, dict):
        return "".join(japanese_in(v, k) for k, v in value.items())
    if isinstance(value, list):
        pair = key != "tips" and len(value) == 2 and all(isinstance(v, str) for v in value) and key not in ("options", "parts", "on", "kun")
        return "".join(japanese_in(v, "zh" if pair and i else key) for i, v in enumerate(value))
    if not isinstance(value, str):
        return ""
    return "".join(a + b for a, b in RUBY.findall(value)) if key in CHINESE else value


def used_japanese():
    kana = json.loads((ROOT / "content/kana.json").read_text("utf8"))["kana"].values()
    words = json.loads((ROOT / "content/words.json").read_text("utf8"))
    songs = json.loads((ROOT / "content/tracks.json").read_text("utf8"))["tracks"]
    sung = "".join(s["title"] + "".join(p[0] + p[1] for p in s["parts"]) + "".join(w[0] + w[1] for w in s["words"]) + "".join(e[0] for e in s["grammar"]["examples"]) for s in songs)
    studied = "".join(japanese_in(json.loads(f.read_text("utf8"))) for d in ("exam", "life") for f in (ROOT / "content" / d).rglob("*.json"))
    return KANA + "行" + studied + sung + "".join(k.get("oh", "") + k.get("ok", "") for k in kana) + "".join(w[0] + w[1] for s in words.values() for r in s.values() for w in r)


def build(folder, prefix, weight, text, out, name):
    want = {ord(c) for c in text if c.isprintable()} | set(range(0x20, 0x7F))
    parts, have = [], set()
    for f in sorted(Path(folder).glob(f"{prefix}-*-{weight}-normal.woff2")):
        font = TTFont(f)
        keep = (want - have) & set(font.getBestCmap())
        if not keep:
            continue
        have |= keep
        o = subset.Options(layout_features=[], hinting=False, notdef_outline=True, drop_tables=["GSUB", "GPOS", "GDEF", "BASE", "vhea", "vmtx", "VORG", "STAT", "DSIG", "meta"])
        s = subset.Subsetter(o)
        s.populate(unicodes=keep)
        s.subset(font)
        buf = io.BytesIO()
        font.flavor = None
        font.save(buf)
        buf.seek(0)
        parts.append(buf)
    font = Merger().merge(parts)
    font.flavor = "woff2"
    target = ROOT / "src/fonts" / out
    target.with_suffix(".txt").write_text("".join(sorted(map(chr, have))) + "\n", "utf8")
    font.save(target)
    missing = "".join(sorted(chr(c) for c in want - have if c > 0x2E7F and c < 0x1F000 and c != 0xFE0F))
    print(name, len(have), "glyphs", target.stat().st_size // 1024, "KB", "missing:", missing or "none")


src = Path(sys.argv[1])
build(src / "huninn/files", "huninn", 400, used_everywhere(), "huninn.woff2", "Huninn")
build(src / "klee-one/files", "klee-one", 600, used_japanese(), "klee-one.woff2", "Klee One")
