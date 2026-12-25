"""Everything that is said aloud in the exam and everyday areas, and the name of its clip, for build_lines.py and check_lines.py.

    python tools/study.py            counts it

The list comes from the app's own code, src/lib/study/spoken.ts, through tools/spoken.mjs (needs `npm ci`).
"""
import json
import re
import subprocess
import sys
from collections import Counter

from check_audio import ROOT

BRACES = re.compile(r"\{([^|}]+)\|([^}]+)\}")


def plain(s):
    """As it is written."""
    return BRACES.sub(r"\1", s)


def reading(s):
    """All in kana."""
    return BRACES.sub(r"\2", s)


def spoken():
    """{id: {"id", "voice", "text", "kind", "at"}}"""
    run = subprocess.run(["node", "tools/spoken.mjs"], cwd=ROOT, capture_output=True, text=True, encoding="utf8")
    if run.returncode:
        sys.exit(run.stderr)
    return {c["id"]: c for c in json.loads(run.stdout)}


if __name__ == "__main__":
    every = spoken()
    for value, n in sorted(Counter(v for c in every.values() for v in (c["kind"], "voice " + c["voice"], c["at"].split("-")[0].split(" ")[0] + " " + c["at"].split(" ")[-1 if c["at"][0] == "n" else 0])).items()):
        print(f"{value:16s} {n}")
    print(f"{'together':16s} {len(every)} clips, {sum(len(reading(c['text'])) for c in every.values())} kana")
