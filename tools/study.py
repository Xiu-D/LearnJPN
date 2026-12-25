"""Everything that is said aloud in content/exam and content/life, and the name of its clip.

    python tools/study.py            counts it
    python tools/study.py --json     prints it: [{"id", "voice", "text", "kind", "at"}]

`kind` decides how it is said: "word" slowly, "line" at an easy pace, "exam" as in a listening test.
Text with readings is explained in src/lib/study/ruby.ts; tests/lines.test.ts collects the same list from the app's side.
Set CONTENT to read another content folder.
"""
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTENT = Path(os.environ.get("CONTENT", ROOT / "content"))
BRACES = re.compile(r"\{([^|}]+)\|([^}]+)\}")
SLOWEST = ["word", "line", "exam"]


def unmark(s):
    return re.sub(r"[\[\]]", "", s)


def plain(s):
    """As it is written."""
    return BRACES.sub(r"\1", unmark(s))


def reading(s):
    """All in kana."""
    return BRACES.sub(r"\2", unmark(s))


def say_id(text, voice="a"):
    """Same as sayId in src/lib/study/ruby.ts."""
    h = 0x811C9DC5
    for b in f"{voice}|{reading(text)}|{plain(text)}".encode():
        h = (h ^ b) * 0x01000193 & 0xFFFFFFFF
    return f"{h:08x}"


def voice_of(who):
    return "b" if who == "b" else "a"


def option_voice(listening):
    """Whoever did not speak last gives the reply. Same as optionVoice in src/lib/study/spoken.ts."""
    lines = listening.get("lines") or []
    return "b" if listening["kind"] == "reply" and lines and voice_of(lines[-1]["who"]) == "a" else "a"


def said_in_passage(r):
    for jp, _ in r["text"]:
        yield jp, "a", "line"


def said_in_listening(x):
    for l in x.get("lines") or []:
        yield l["jp"], voice_of(l["who"]), "exam"
    yield x.get("q", ""), "a", "exam"
    if x["kind"] in ("say", "reply"):
        for o in x["options"]:
            yield o, option_voice(x), "exam"


def said_in_exam(name, d):
    if name.startswith(("words", "kanji")):
        for w in (w for unit in d["units"].values() for w in unit):
            if name.startswith("words"):
                yield w["jp"], "a", "word"
                yield w["ex"][0], "a", "line"
            else:
                yield from ((e[0], "a", "word") for e in w["words"])
    elif name.startswith("grammar"):
        for p in d["points"]:
            yield from ((e[0], "a", "line") for e in p["ex"])
            yield from ((q["q"].replace("＿", unmark(q["options"][q["answer"]])), "a", "line") for q in p["quiz"])
            yield from (("".join(o["parts"]), "a", "line") for o in p["order"])
    elif name.startswith("practice"):
        for r in d.get("reading", []):
            yield from said_in_passage(r)
        for x in d.get("listening", []):
            yield from said_in_listening(x)
    elif name.startswith("mock"):
        for part in (p for s in d["sections"] for p in s["parts"]):
            for r in part.get("read") or []:
                yield from said_in_passage(r)
            for x in part.get("listen") or []:
                yield from said_in_listening(x)


def said_in_life(name, d):
    if name == "numbers":
        yield from ((x["jp"], "a", "word") for s in d["sets"] for x in s["items"])
        return
    yield d["sign"], "a", "word"
    yield from ((w["jp"], "a", "word") for w in d["words"])
    for p in d["phrases"]:
        yield p["jp"], "a", "line"
        for jp, _ in p.get("swap") or []:
            yield re.sub(r"\[[^\]]*\]", lambda _: unmark(jp), p["jp"]), "a", "line"
    yield from ((l["jp"], voice_of(l["who"]), "line") for t in d["talks"] for l in t["lines"])
    for r in d["replies"]:
        yield r["hear"][0], "b", "line"
        yield from ((o["jp"], "a", "line") for o in r["options"])
    yield from ((s["jp"], "a", "word") for s in d["signs"])


def spoken():
    """{id: {"voice", "text", "kind", "at"}}. What is said in two places is said the slower way."""
    out = {}
    files = [(f, said_in_exam) for f in sorted(CONTENT.glob("exam/n*/*.json"))] + [(f, said_in_life) for f in sorted(CONTENT.glob("life/*.json"))]
    for f, said in files:
        for text, voice, kind in said(f.stem, json.loads(f.read_text("utf8"))):
            text = unmark(text)
            if not text:
                continue
            old = out.setdefault(say_id(text, voice), {"voice": voice, "text": text, "kind": kind, "at": f"{f.parent.name}/{f.stem}"})
            if (old["voice"], reading(old["text"]), plain(old["text"])) != (voice, reading(text), plain(text)):
                sys.exit(f"{text} and {old['text']} would share the clip {say_id(text, voice)}: change one of them a little")
            old["kind"] = min(old["kind"], kind, key=SLOWEST.index)
    return out


if __name__ == "__main__":
    every = spoken()
    if "--json" in sys.argv:
        print(json.dumps([{"id": i, **s} for i, s in every.items()], ensure_ascii=False, indent=0))
    else:
        for key in ("kind", "voice", "at"):
            for value in sorted({s[key] for s in every.values()}):
                print(f"{value:18s} {sum(s[key] == value for s in every.values())}")
        print(f"{'together':18s} {len(every)} clips, {sum(len(reading(s['text'])) for s in every.values())} kana")
