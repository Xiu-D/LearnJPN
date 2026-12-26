import { WORDS, clipId } from '../../data/course'
import { lend } from '../audio'
import { shuffle, type Rng } from '../lesson'
import { TRACKS } from '../songs'
import type { Cards } from '../srs'
import { LEVELS, grammarItem, grammarKey, kanjiItem, kanjiKey, loadLevel, loadScenes, phraseKey, unitPlan, wordItem, wordKey, type LevelData } from './content'
import { askItem, askWord, type StudyEx, type StudyWord } from './exam'
import { fromRomaji, loosely } from './kana'
import { plain, reading, unmark } from './ruby'
import { studyCard } from './state'
import type { ExamKanji, GrammarPoint, Jp, Level, Scene, Zh } from './types'

export type Phrase = Scene['phrases'][number]
/** Something to look up. */
export interface Entry {
  /** For stars; the first is its own, the others belong to what was merged into it. */
  keys: string[]
  kind: 'word' | 'kanji' | 'grammar' | 'phrase'
  jp: Jp
  zh: Zh
  pic?: string
  level?: Level
  /** Where it comes up, as the learner knows the places. */
  places: string[]
  word?: StudyWord
  kanji?: ExamKanji
  point?: GrammarPoint
  phrase?: Phrase
  /** Id of its review cards. Words of the kana lessons and of songs have none. */
  item?: string
  find: { jp: string[]; read: string[]; loose: string[]; zh: string[]; within: string }
}

const hiragana = (s: string) => s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96))
/** Only what is compared: no spaces, dots or dashes, and katakana as hiragana. */
const bare = (s: string) => hiragana(s.normalize('NFKC').toLowerCase()).replace(/[\s~〜～、。・,.!?「」『』()[\]…＿_+:;/]/g, '')
/** A meaning such as 家人、家庭（自己的）in its parts. */
const parts = (zh: string) => zh.replace(/[（(][^）)]*[）)]/g, '').split(/[、；，,;/／。？！…\s]+/).map(bare).filter(Boolean)

type Found = Omit<Entry, 'find'>
const findable = (e: Found): Entry => {
  const own = e.kanji
    ? { jp: [e.kanji.ch], read: [...e.kanji.on, ...e.kanji.kun].flatMap((r) => [r.replace('.', ''), r.split('.')[0]!]) }
    : e.point
      ? // 〜てください matches with what stands before 〜 or without.
        { jp: [e.point.title, ...e.point.title.split(/[〜・（）]/)].map(plain), read: [e.point.title, ...e.point.title.split(/[〜・（）]/)].map(reading) }
      : { jp: [plain(e.jp)], read: [reading(e.jp)] }
  const read = [...new Set(own.read.map(bare))].filter(Boolean)
  return { ...e, find: { jp: [...new Set(own.jp.map(bare))].filter(Boolean), read, loose: read.map(loosely), zh: parts(e.zh), within: bare(`${e.zh} ${e.point ? plain(e.point.form) : ''}`) } }
}

export interface Dictionary {
  all: Entry[]
  byKey: Map<string, Entry>
  /** The kanji of Taiwan and the one Japan writes: 氣 to 気. */
  japanese: Map<string, string>
  levels: LevelData[]
  scenes: Scene[]
}

export function buildDictionary(levels: LevelData[], scenes: Scene[]): Dictionary {
  const list: Found[] = []
  const byKey = new Map<string, Found>()
  const byReading = new Map<string, Found[]>()
  const add = (e: Found) => {
    const key = e.keys[0]!
    const read = reading(e.jp)
    // The same word may be written in kana in one place and with kanji in another.
    const same = byKey.get(key) ?? (e.kind === 'word' ? byReading.get(read)?.find((o) => parts(o.zh).some((p) => parts(e.zh).includes(p))) : undefined)
    if (same) {
      if (!same.keys.includes(key)) same.keys.push(key)
      byKey.set(key, same)
      same.pic ??= e.pic
      for (const p of e.places) if (!same.places.includes(p)) same.places.push(p)
      return
    }
    list.push(e)
    byKey.set(key, e)
    if (e.kind === 'word') byReading.set(read, [...(byReading.get(read) ?? []), e])
  }
  const unit = (d: LevelData, id: string) => `${d.level.toUpperCase()} 第 ${Number(id.slice(3))} 單元「${unitPlan(id)?.title}」`
  for (const d of levels) {
    for (const [u, words] of Object.entries(d.words)) for (const word of words) add({ keys: [wordKey(word.jp)], kind: 'word', jp: word.jp, zh: word.zh, level: d.level, places: [unit(d, u)], word, item: wordItem(d.level, word) })
    for (const [u, kanji] of Object.entries(d.kanji)) for (const k of kanji) add({ keys: [kanjiKey(k)], kind: 'kanji', jp: k.ch, zh: k.zh, level: d.level, places: [unit(d, u)], kanji: k, item: kanjiItem(d.level, k) })
    for (const [u, points] of Object.entries(d.grammar)) for (const point of points) add({ keys: [grammarKey(point)], kind: 'grammar', jp: point.title, zh: point.zh, level: d.level, places: [unit(d, u)], point, item: grammarItem(point) })
  }
  for (const s of scenes) {
    const place = `生活「${s.title}」`
    for (const w of s.words) add({ keys: [wordKey(w.jp)], kind: 'word', jp: w.jp, zh: w.zh, pic: w.pic, places: [place], word: w, item: wordItem('life', w) })
    for (const p of s.phrases) add({ keys: [phraseKey(p.jp)], kind: 'phrase', jp: unmark(p.jp), zh: unmark(p.zh), places: [place], phrase: p })
  }
  const spelled = (kana: string, jp: string): Jp => (/[\u3400-\u9fff々]/.test(jp) ? `{${jp}|${kana}}` : kana)
  const plainWord = (w: { kana: string; jp: string; zh: string; pic?: string; note?: string }, place: string) => {
    const jp = spelled(w.kana, w.jp)
    const before = list.length
    add({ keys: [wordKey(jp)], kind: 'word', jp, zh: w.zh, pic: w.pic, places: [place], word: { jp, zh: w.zh, pic: w.pic, note: w.note } })
    // It has no clip of its own among those of the exam and everyday areas.
    if (list.length > before) lend(jp, `words/${clipId(w.kana)}.mp3`)
  }
  for (const w of WORDS.values()) plainWord(w, '假名課')
  for (const t of TRACKS) for (const w of t.words) plainWord(w, `歌曲〈${t.title}〉`)

  const all = list.map(findable)
  const found = new Map(all.flatMap((e) => e.keys.map((k) => [k, e] as const)))
  const japanese = new Map(all.flatMap((e) => (e.kanji?.trad && e.kanji.trad !== e.kanji.ch ? [[e.kanji.trad, e.kanji.ch] as const] : [])))
  return { all, byKey: found, japanese, levels, scenes }
}

let kept: Promise<Dictionary> | null = null
export const loadDictionary = () => {
  kept ??= Promise.all([Promise.all(LEVELS.map(loadLevel)), loadScenes('all')]).then(([levels, scenes]) => buildDictionary(levels, scenes))
  kept.catch(() => (kept = null))
  return kept
}

// ---- Looking up

/** What is typed on the way to a character: the end of 家ㄗㄨ, or of たb. */
const UNFINISHED = /[\u3105-\u312f\u02c9\u02ca\u02c7\u02cb\u02d9]+$|(?<=[\u3041-\u30ff\u3400-\u9fff])[a-z]+$/
export const settled = (typed: string) => typed.normalize('NFKC').trim().toLowerCase().replace(UNFINISHED, '')

const KINDS: Entry['kind'][] = ['word', 'kanji', 'grammar', 'phrase']
const AREAS = ['n5', 'n4', undefined]

/** Best first: the word itself, then what begins with it, then what contains it. Kana, kanji, Chinese and Latin letters all go. */
export function lookUp(d: Dictionary, typed: string): Entry[] {
  const text = settled(typed)
  const q = bare(text)
  if (!q) return []
  const latin = /^[a-z'’\-\sāīūēōâîûêô]+$/.test(text)
  const kana = latin ? bare(fromRomaji(text) ?? '') : /^[\u3041-\u3096ー]+$/.test(q) ? q : ''
  const written = latin ? '' : q
  // 學校 is written 学校 in Japan.
  const japanese = [...written].map((c) => d.japanese.get(c) ?? c).join('')
  const loose = kana.length > 1 ? loosely(kana) : ''
  const rank = (e: Entry): number => {
    const { jp, read, loose: heard, zh, within } = e.find
    const any = (list: string[], test: (s: string) => boolean) => list.some(test)
    if (written) {
      if (e.kind === 'kanji' && jp[0] === japanese) return 0
      if (any(jp, (s) => s === written || s === japanese)) return 1
    }
    if (kana && any(read, (s) => s === kana)) return e.kind === 'kanji' ? 3 : 1
    if (written && !kana && zh.includes(written)) return bare(e.zh) === written ? 2 : 2.5
    if (loose && latin && any(heard, (s) => s === loose)) return 4
    if ((written && any(jp, (s) => s.startsWith(written) || s.startsWith(japanese))) || (kana && any(read, (s) => s.startsWith(kana)))) return 5
    if (written && !kana && any(zh, (s) => s.startsWith(written))) return 6
    if (loose && any(heard, (s) => s === loose || (latin && s.startsWith(loose)))) return 7
    if ((written && any(jp, (s) => s.includes(written) || s.includes(japanese))) || (kana.length > 1 && any(read, (s) => s.includes(kana)))) return 8
    return written && (!kana || e.point) && within.includes(written) ? 9 : 99
  }
  return d.all
    .map((e) => ({ e, at: rank(e) }))
    .filter((x) => x.at < 99)
    .sort((a, b) => a.at - b.at || KINDS.indexOf(a.e.kind) - KINDS.indexOf(b.e.kind) || a.e.find.read[0]!.length - b.e.find.read[0]!.length || AREAS.indexOf(a.e.level) - AREAS.indexOf(b.e.level))
    .map((x) => x.e)
}

/** The kanji of a word that have a page of their own. */
export const kanjiOf = (d: Dictionary, e: Entry): Entry[] => (e.kind === 'kanji' ? [] : [...new Set(plain(e.jp))].flatMap((c) => d.byKey.get(kanjiKey({ ch: c })) ?? []))

// ---- Stars

/** By key, when it was starred. */
export type Stars = Record<string, number>
export const isStarred = (stars: Stars, e: Entry) => e.keys.some((k) => k in stars)
/** Newest first. A star for what is no longer in the app shows nothing. */
export const starred = (d: Dictionary, stars: Stars): Entry[] => {
  const at = (e: Entry) => Math.max(...e.keys.map((k) => stars[k] ?? 0))
  return [...new Set(Object.keys(stars).flatMap((k) => d.byKey.get(k) ?? []))].sort((a, b) => at(b) - at(a))
}

export const PRACTICE = 12
/** A round about starred things: those known least first, each by eye and by ear while there are few. */
export function buildPractice(d: Dictionary, stars: Stars, cards: Cards, rng: Rng = Math.random, size = PRACTICE): StudyEx[] {
  const box = (e: Entry, skill: 'read' | 'listen') => (e.item ? (cards[studyCard(e.item, skill)]?.box ?? 0) : 0)
  const pools = {
    life: d.scenes.flatMap((s) => s.words.map((word) => ({ word: word as StudyWord }))),
    other: d.all.filter((e) => e.kind === 'word' && !e.item).map((e) => ({ word: e.word! })),
    phrase: d.all.filter((e) => e.kind === 'phrase').map((e) => ({ word: { jp: e.jp, zh: e.zh } as StudyWord })),
  }
  const ask = (e: Entry, skill: 'read' | 'listen'): StudyEx[] => {
    const data = d.levels.find((l) => l.level === e.level)
    if (data && e.item) return askItem(data, e.item, skill, box(e, skill), rng)
    const pool = e.kind === 'phrase' ? pools.phrase : e.item ? pools.life : pools.other
    const word = e.kind === 'phrase' ? pool.find((p) => p.word.jp === e.jp)!.word : e.word!
    return [askWord(skill === 'listen' ? 'heard' : 'mean', word, e.item ?? null, pool, rng)].filter((x) => x !== null)
  }
  /** Kanji and grammar are asked by eye only. */
  const skills = (e: Entry) => (e.kind === 'word' || e.kind === 'phrase' ? (['read', 'listen'] as const) : (['read'] as const))
  const least = (e: Entry) => Math.min(...skills(e).map((s) => box(e, s)))
  const chosen = shuffle(starred(d, stars), rng).sort((a, b) => least(a) - least(b)).slice(0, size)
  const first = shuffle(chosen, rng).map((e) => ({ e, skill: shuffle([...skills(e)], rng).sort((a, b) => box(e, a) - box(e, b))[0]! }))
  // The other sense later, and never right after the first.
  const again = chosen.length * 2 <= size ? [...shuffle(first.slice(0, -1), rng), ...first.slice(-1)] : []
  return [...first, ...again.flatMap(({ e, skill }) => skills(e).filter((s) => s !== skill).map((s) => ({ e, skill: s })))].flatMap(({ e, skill }) => ask(e, skill))
}
