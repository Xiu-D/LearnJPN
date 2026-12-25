"""Builds the clips of the exam and everyday areas, public/audio/say/<id>.mp3, with VOICEVOX: sentences, dialogues and words.

    python tools/build_lines.py             what is missing or has changed; removes what is no longer used
    python tools/build_lines.py --all       everything (about 2 hours). It may be stopped and started again: without --all it goes on
    python tools/build_lines.py --only "life cafe"    just what comes from there; tools/spoken.mjs says "n5-03 words", "life cafe talks" and so on
    python tools/build_lines.py --sample 300         a mixed few hundred, for a trial
    python tools/build_lines.py --readings           no clips; lists what the engine would read differently, and what was put right

The list of what is spoken comes from the app itself, through tools/study.py. Start the engine first (tools/voicevox.sh, see build_voice.py) and run
tools/check_lines.py afterwards. OUT names another folder for the clips.

Voice a is the one of the kana and words, VOICEVOX:WhiteCUL. Voice b, the other person, is VOICEVOX:雀松朱司: free and
commercial use with that credit, like the first. Of six men's voices with such terms (玄野武宏, 剣崎雌雄, 麒ヶ島宗麟, 黒沢冴白,
雀松朱司, 離途) it is the calmest and by far the cleanest at the end of a sentence.

Both voices sink into a creak before every silence, at each comma too. Here each pause is therefore preceded by a breath
with the same vowel, which takes the creak, and the breath is then cut out of the sound.
"""
import json
import os
import re
import sys
import time
import urllib.error
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher
from pathlib import Path
from zlib import crc32

import numpy as np

import build_voice as voice
from build_voice import FRAMES, SR, ask, breath, encode, long, sounds, synthesize, tidy, to_katakana
from check_audio import ROOT, cycles, kana_in
from study import BRACES, plain, reading, spoken

OUT = Path(os.environ.get("OUT", ROOT / "public/audio/say"))
RECORD = ROOT / "tools/lines.gen.json" if "OUT" not in os.environ else OUT / "lines.gen.json"
VERSION = 1  # raise it after changing how clips are made, so that all are built again
RATE = "40k"

# Speaker in the engine, how much higher than its own pitch, and the span in which its pitch is looked for.
VOICES = {"a": (voice.VOICE, 0.12, {}), "b": (52, 0.0, {"lowest": 75, "highest": 300, "window": 0.05})}
SPEED = {"word": 0.86, "line": 0.9, "exam": 0.97}

# Words the engine gets wrong even in kana, by spelling and reading, in its own notation: ' is where the pitch falls.
SAID = {("林", "りん"): "リ'ン", ("林", "リン"): "リ'ン", ("陳", "ちん"): "チ'ン", ("黄", "こう"): "コ'オ", ("十分", "じゅっぷん"): "ジュ'ップン", ("何分", "なんぷん"): "ナ'ンプン",
        ("船便", "ふなびん"): "フナビン'", ("両替所", "りょうがえじょ"): "リョオガエジョ'", ("二名様", "にめいさま"): "ニ'メエサマ", ("38", "さんはち"): "サンハ'チ",
        ("101号室", "いちまるいちごうしつ"): "イチマルイチゴ'オシツ", ("203号室", "にまるさんごうしつ"): "ニイマルサンゴ'オシツ",
        ("305号室", "さんまるごごうしつ"): "サンマルゴゴ'オシツ", ("407号室", "よんまるななごうしつ"): "ヨンマルナナゴ'オシツ"}
# Accents only: after which mora the pitch falls, 0 for not at all.
ACCENT = {("日本人", "にほんじん"): 4, ("搭乗口", "とうじょうぐち"): 5, ("四", "よん"): 1, ("十", "とお"): 1, ("表", "おもて"): 3}


# ---------------------------------------------------------------- what the engine is asked to read

def split(text):
    """[(as written, reading, whether it stands in braces)]"""
    return [(a or c, b or c, bool(a)) for a, b, c in re.findall(r"\{([^|}]+)\|([^}]+)\}|([^{}])", text)]


def tidy_text(text):
    text = re.sub(r"[〜～★♪―]", "", text)
    text = re.sub(r"[：\u3000・（）]", "、", text)
    text = re.sub(r"(?<=[。！？])\n", "", text).replace("\n", "。")
    text = re.sub(r"[、]*([、。！？])[、。]*", r"\1", text).lstrip("、。")
    # In a question without a question mark the voice has to rise as well. そうですか and でしょうか fall.
    return re.sub(r"(?<!そうです)(?<!そう)(?<!でしょう)(?<!だろう)か。", "か？", text)


def digits(read):
    """にいよ'ん/ろくは'ち: numbers read digit by digit go in pairs, the short ones held for two beats."""
    groups = [re.findall("ゼロ|ぜろ|れい|いち|に|さん|よん|ごー?|ろく|なな|はち|きゅう", g) for g in read.split("の")]
    say = {"に": "ニイ", "ご": "ゴオ", "ごー": "ゴオ", "きゅう": "キュウ"}
    out = []
    for g in groups:
        g = [say.get(d, to_katakana(d)) for d in g]
        pairs = [g[i : i + 2] for i in range(0, len(g), 2)] if len(g) != 3 else [g[:2], g[2:]]
        out.append("/".join(p[0] + p[1][:-1] + "'" + p[1][-1] if len(p) == 2 else p[0][:-1] + "'" + p[0][-1] for p in pairs))
    return "ノ、".join(out)


def is_digits(written, read):
    return bool(re.fullmatch(r"[\d-]{4,}", written)) and not re.search("[十百千]|じゅう|ひゃく|びゃく|ぴゃく|せん|まん", read)


def pairs_up(pieces, phrases):
    """The pieces the engine reads differently, empty if it reads all as written above the words."""
    want = [(c, i) for i, (_, read, _) in enumerate(pieces) for c in read if re.match("[ぁ-ゖァ-ヺー]", c)]
    a, b = sounds("".join(c for c, _ in want)), sounds("".join(m["text"] for p in phrases for m in p["moras"]))
    # は and へ outside braces may be particles, and 言う is said yuu.
    fits = lambda x, y, i: x == y or (x + y in ("ハワ", "ヘエ") and not pieces[i][2]) or (x + y == "イユ" and pieces[i][0].startswith("言"))
    if len(a) == len(b) and all(fits(x, y, i) for x, y, (_, i) in zip(a, b, want)):
        return set()
    wrong = set()
    for op, i, j, k, l in SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        for n in range(i, max(j, i + 1)) if op != "equal" else ():
            at = want[min(n, len(want) - 1)][1]
            if not (l - k == j - i and fits(a[n], b[k + n - i], at)):
                wrong.add(at)
    return wrong


def moras_at(phrases):
    """For each sound of the reading: its phrase, and which mora it is in there."""
    return [(p, i) for p in phrases for i, m in enumerate(p["moras"]) for _ in m["text"]]


def set_accents(pieces, phrases):
    changed, at, where = False, 0, moras_at(phrases)
    for p in phrases:
        # 10分 falls after ジュ, not after the silent ッ.
        if 1 < p["accent"] < len(p["moras"]) and p["moras"][p["accent"] - 1]["vowel"] == "cl":
            p["accent"] -= 1
            changed = True
    for written, read, _ in pieces:
        n = len(re.findall("[ぁ-ゖァ-ヺー]", read))
        if (written, read) in ACCENT and at < len(where):
            fall, (phrase, first) = ACCENT[written, read], where[at]
            beats = len(kana_in(read))
            old = phrase["accent"]
            if fall and old > first:
                phrase["accent"] = first + fall
            elif not fall and first < old <= first + beats:
                rest = "".join(m["text"] for m in phrase["moras"][first + beats :])
                phrase["accent"] = first + beats + 1 if rest.startswith("デ") else len(phrase["moras"])
            changed |= phrase["accent"] != old
        at += n
    return changed


def listen(pieces, speaker):
    """What the engine makes of it: its phrases, and the words it had to be given in kana."""
    given, spelt = [], [w for w, _, _ in pieces]
    for turn in range(4):
        text = "".join(spelt)
        phrases = json.loads(ask("accent_phrases", text=text, speaker=speaker))
        wrong = pairs_up(pieces, phrases)
        if not wrong or turn == 3:
            return phrases, given, wrong
        for i in wrong:
            read = pieces[i][1]
            # Then in katakana, then with the words around it, whose spelling it may have been read together with.
            spelt[i] = read if turn == 0 else to_katakana(read)
            if turn == 2:
                spelt[max(0, i - 1) : i + 2] = [r for _, r, _ in pieces[max(0, i - 1) : i + 2]]
            given.append(pieces[i][:2])


def phrases_for(text, speaker):
    """The accent phrases of a text. Returns them, the words that were put right and those that are still read differently."""
    pieces = split(tidy_text(text))
    out, given, wrong, part = [], [], [], []
    numbers = False

    def add(part):
        if not re.search("[ぁ-ゖァ-ヺ一-龥]", "".join(r for _, r, _ in part)):
            if out and re.search("[、。]", "".join(r for _, r, _ in part)):
                out[-1]["pause_mora"] = voice.pause(0.35)
            return
        phrases, g, w = listen(part, speaker)
        nonlocal numbers
        if set_accents(part, phrases):
            numbers = True
        if out and not part[0][2] and part[0][0] not in "、。" and out[-1].pop("number", 0):
            # です or a particle joins the word before it.
            first = phrases.pop(0)
            word, tail = out[-1]["moras"], first["accent"] if len(first["moras"]) > 1 else 1
            if out[-1]["accent"] == len(word):
                out[-1]["accent"] += tail
            out[-1] |= {"moras": out[-1]["moras"] + first["moras"], "pause_mora": first["pause_mora"], "is_interrogative": first["is_interrogative"]}
        out.extend(phrases), given.extend(g), wrong.extend(part[i][:2] for i in w)

    for p in pieces:
        kana = SAID.get(p[:2]) or (digits(p[1]) if is_digits(*p[:2]) else "")
        if kana:
            if part:
                add(part)
                if part[-1][0] in "、。！？" and out and not out[-1]["pause_mora"]:
                    out[-1]["pause_mora"] = voice.pause(0.35)
            part, numbers = [], True
            out.extend(json.loads(ask("accent_phrases", text=kana, is_kana="true", speaker=speaker)))
            out[-1]["number"] = 1
        else:
            part.append(p)
    if part:
        add(part)
    for p in out:
        p.pop("number", 0)
    # Lengths and pitch again, to fit the new accents.
    return json.loads(ask("mora_data", out, speaker=speaker)) if numbers else out, given, wrong


def said(phrases):
    return "/".join("".join(m["text"] + ("'" if i + 1 == p["accent"] < len(p["moras"]) else "") for i, m in enumerate(p["moras"])) + ("、" if p["pause_mora"] else "") for p in phrases)


# ---------------------------------------------------------------- how it sounds

def with_breaths(phrases, higher, speed):
    """The query, and [when a group of words ends, when the sound may come back] in seconds, with the vowels to be judged."""
    frames = lambda seconds: round((seconds or 0) / speed * FRAMES) / FRAMES
    now, cuts, vowels, out = frames(0.1), [], [], []
    for n, p in enumerate(phrases):
        moras = [m | {"pitch": m["pitch"] + higher if m["pitch"] > 0 else 0} for m in p["moras"]]
        last = moras[-1]
        ends = bool(p["pause_mora"]) or n + 1 == len(phrases)
        if p["is_interrogative"] and last["pitch"] > 0:
            moras.append({"text": last["text"], "consonant": None, "consonant_length": None, "vowel": last["vowel"], "vowel_length": 0.15, "pitch": min(last["pitch"] + 0.3, 6.6)})
        for i, m in enumerate(moras):
            now += frames(m["consonant_length"])
            if m["vowel"] in "aiueoN":
                vowels.append((now, now + frames(m["vowel_length"]), ends and i + 1 == len(moras)))
            now += frames(m["vowel_length"])
        rest = p["pause_mora"]
        if ends and last["vowel"] in "aiueoN":
            sigh = breath(moras[-1], speed)
            moras.append(sigh)
            end = now
            now += frames(sigh["consonant_length"]) + frames(sigh["vowel_length"])
            if rest:
                rest = rest | {"vowel_length": max(0.15, rest["vowel_length"] - 0.2 * speed)}
            cuts.append((end, now + frames(rest and rest["vowel_length"])))
        now += frames(rest and rest["vowel_length"])
        out.append(p | {"moras": moras, "pause_mora": rest, "is_interrogative": False})
    return out, cuts, vowels


def without_breaths(x, cuts):
    x = x.copy()
    for end, back in cuts:
        a, b, n, m = int(end * SR), int((back - 0.04) * SR), int(0.07 * SR), int(0.02 * SR)
        x[a - n : a] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
        x[a:b] = 0
        x[b : b + m] *= np.linspace(0, 1, len(x[b : b + m]))
    return x


def tones(x, vowels, span):
    """Clean tone over noise, in dB, of each vowel: those before a pause and the others."""
    clean = cycles(x, **span)[1]
    ends, inside = [], []
    for a, b, end in vowels:
        part = clean[int(a * 200) + 3 : int(b * 200) - 2]
        if len(part):
            (ends if end else inside).append(float(part.mean()))
    return ends, inside


def say_line(phrases, who, speed):
    speaker, higher, span = VOICES[who]
    query = {"speedScale": speed, "pitchScale": 0, "intonationScale": 1, "volumeScale": 1, "prePhonemeLength": 0.1 * speed, "postPhonemeLength": 0.1 * speed, "kana": ""}
    best = None
    for more in (0, 0.06, -0.06):
        moras, cuts, vowels = with_breaths(phrases, higher + more, speed)
        x = synthesize(query | {"accent_phrases": moras}, speaker)
        ends, inside = tones(x, vowels, span)
        worst = min(ends, default=20)
        if best is None or worst > best[1] + 2:
            best = without_breaths(x, cuts), worst, inside
        if worst >= GOOD[who]:
            break
    return best


# The end of a line below this is tried again a little higher and lower.
GOOD = {"a": 10, "b": 8}


def say(job):
    """The sound, what was said, the tone of its worst end, and what is odd about it."""
    kana, who, kind = reading(job["text"]), job["voice"], job["kind"]
    beats = kana_in("".join(re.findall("[ぁ-ゖァ-ヺー]", kana)))
    if who == "a" and kind == "word" and len(beats) == 1:
        x, read, note = voice.say_kana(beats[0])
        return x, read, None, note
    phrases, given, wrong = phrases_for(job["text"], VOICES[who][0])
    note = f"still read {said(phrases)}" if wrong else ""
    speed = SPEED[kind] if kind != "word" else {2: 0.72, 3: 0.8}.get(len(beats), SPEED["word"])
    if who == "a" and kind == "word" and not any(p["pause_mora"] or p["is_interrogative"] for p in phrases):
        if len(phrases) == 1 and "".join(beats) in voice.ACCENT:
            phrases[0]["accent"] = voice.ACCENT["".join(beats)] or len(phrases[0]["moras"])
            phrases = json.loads(ask("mora_data", phrases))
        query = {"accent_phrases": phrases, "speedScale": speed, "pitchScale": 0, "intonationScale": 1, "volumeScale": 1, "prePhonemeLength": 0.08, "postPhonemeLength": 0.14, "kana": ""}
        return voice.say_word("".join(beats), query), said(phrases), None, note
    x, worst, _ = say_line(phrases, who, speed)
    return x, said(phrases), worst, note


# ---------------------------------------------------------------- files

def recipe(job):
    """Changes when the clip would come out differently."""
    fixed = [f"{k}{v}" for k, v in [*ACCENT.items(), *SAID.items()] if f"{{{k[0]}|{k[1]}}}" in job["text"]]
    return f"{crc32(repr((VERSION, RATE, job['voice'], job['kind'], job['text'], fixed)).encode()):08x}"


def readings(todo):
    def one(job):
        phrases, given, wrong = phrases_for(job["text"], VOICES[job["voice"]][0])
        return job, said(phrases), given, wrong

    with ThreadPoolExecutor(4) as pool:
        found = [f for f in pool.map(one, todo.values()) if f[2] or f[3]]
    for job, read, given, wrong in found:
        print("WRONG" if wrong else "given", " ".join(f"{a}={b}" for a, b in wrong or dict.fromkeys(given)), "|", plain(job["text"]).replace("\n", " "), "|", read)
    print(f"{len(todo)} texts, {sum(bool(f[2]) for f in found)} given a word in kana, {sum(bool(f[3]) for f in found)} still read differently")


def save(record):
    part = RECORD.with_suffix(".part")
    part.write_text("{\n" + ",\n".join(f"{json.dumps(i)}: {json.dumps(r, ensure_ascii=False)}" for i, r in sorted(record.items())) + "\n}\n", "utf8")
    part.replace(RECORD)


def main(args):
    everything = spoken()
    todo = everything
    if "--only" in args:
        todo = {i: j for i, j in todo.items() if args[args.index("--only") + 1] in j["at"]}
    if "--sample" in args:
        n = int(args[args.index("--sample") + 1])
        todo = dict(sorted(todo.items())[:: max(1, len(todo) // n)])
    if "--readings" in args:
        return readings(todo)
    OUT.mkdir(parents=True, exist_ok=True)
    record = json.loads(RECORD.read_text("utf8")) if RECORD.exists() else {}
    if "--all" not in args:
        todo = {i: j for i, j in todo.items() if not (OUT / f"{i}.mp3").exists() or record.get(i, [""])[0] != recipe(j)}
    began = saved = time.time()

    def one(item):
        clip, job = item
        x, read, worst, note = say(job)
        part = OUT / f"{clip}.part.mp3"
        encode(tidy(x), part, RATE)
        part.replace(OUT / f"{clip}.mp3")
        return clip, [recipe(job), read, *([] if worst is None else [round(worst, 1)])], note and f"{plain(job['text'])}: {note}"

    notes = []
    with ThreadPoolExecutor(2) as pool:
        try:
            for n, (clip, made, note) in enumerate(pool.map(one, todo.items()), 1):
                record[clip] = made
                if note:
                    notes.append(note)
                if time.time() > saved + 30:
                    save(record)
                    saved = time.time()
                    print(f"{n} of {len(todo)}, {(saved - began) / n * (len(todo) - n) / 60:.0f} minutes left", flush=True)
        except (KeyboardInterrupt, urllib.error.URLError) as e:
            pool.shutdown(cancel_futures=True)
            sys.exit(f"Stopped: {e or 'interrupted'}. Run it again to go on; the engine is started with tools/voicevox.sh.")
        finally:
            save(record)
    for old in OUT.glob("*.mp3"):
        if old.stem not in everything:
            old.unlink()
    save({i: r for i, r in record.items() if i in everything})
    print(f"built {len(todo)} of {len(everything)} clips in {(time.time() - began) / 60:.0f} minutes", *notes, sep="\n  ")


if __name__ == "__main__":
    main(sys.argv[1:])
