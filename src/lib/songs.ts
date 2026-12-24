import file from '../../content/tracks.json'
import { KANA, UNITS, kanaIn, soundOf, toKatakana, type Script } from '../data/course'
import { options, shuffle, type Exercise, type Rng } from './lesson'
import { mastery, type Cards } from './srs'

export interface SongWord {
  kana: string
  /** Usual Japanese spelling. */
  jp: string
  zh: string
  pic?: string
  /** What singing or grammar changes. */
  note?: string
}
export interface TitlePart {
  text: string
  kana: string
  zh: string
}
export interface Track {
  id: string
  /** YouTube's id of the official video. */
  video: string
  title: string
  /** The title in kana. */
  read: string
  zh: string
  artist: string
  /** The anime, film or occasion it is known from. */
  from: string
  year: number
  /** Which recording the video shows. */
  cut: string
  level: number
  why: string
  look: { field: string; on: string; accent: string }
  parts: TitlePart[]
  grammar: { point: string; text: string; examples: { jp: string; zh: string }[] }
  /** In the order they are first sung. */
  words: SongWord[]
}

/** Easiest first: slow, clear singing before fast. */
export const TRACKS: Track[] = file.tracks.map((t) => ({
  ...t,
  look: { field: t.look[0]!, on: t.look[1]!, accent: t.look[2]! },
  parts: t.parts.map(([text, kana, zh]) => ({ text: text!, kana: kana!, zh: zh! })),
  grammar: { ...t.grammar, examples: t.grammar.examples.map(([jp, zh]) => ({ jp: jp!, zh: zh! })) },
  words: t.words.map(([kana, jp, zh, pic, note]) => ({ kana: kana!, jp: jp!, zh: zh!, pic, note })),
}))
export const trackOf = (id: string) => TRACKS.find((t) => t.id === id)!
export const LEVELS = ['慢歌，先從這裡開始', '中速，字唱得清楚', '快歌，挑戰抓字'] as const

/** What lessons do not teach yet. Shown where a song first needs it. */
const SMALL: [RegExp, (c: string) => string][] = [
  [/[っッ]/, (c) => `小小的「${c}」不發音，停一拍再唸後面的字。`],
  [/.[ぁぃぅぇぉァィゥェォ]/, (c) => `「${c}」的小字和前面的字合成一拍，只留小字的母音。`],
  [/ー/, () => '「ー」把前面的母音拉長一拍。'],
]
/** Notes on letters the lessons skip, each at the first word of the song that has one. */
export function letterNotes(t: Track): Map<string, string> {
  const out = new Map<string, string>()
  for (const [find, say] of SMALL) {
    const w = t.words.find((x) => find.test(x.kana))
    if (w) out.set(w.kana, [out.get(w.kana), say(find.exec(w.kana)![0])].filter(Boolean).join(''))
  }
  return out
}

/** Kana of the song that lessons teach, each once, in the order they come up. */
export const kanaOfSong = (t: Track) => [...new Set(t.words.flatMap((w) => kanaIn(w.kana)))].filter((c) => KANA.has(c))
export const isKnown = (cards: Cards, ch: string) => !KANA.has(ch) || mastery(cards, ch) !== null

export const LEARN_SIZE = 5
/** A short lesson on the kana this song needs most among those not met yet; plain ones first. */
export function missingLesson(t: Track, cards: Cards, rng: Rng): Exercise[] {
  const times = new Map<string, number>()
  for (const c of t.words.flatMap((w) => kanaIn(w.kana))) if (!isKnown(cards, c)) times.set(c, (times.get(c) ?? 0) + 1)
  const plain = (c: string) => Number(!!KANA.get(c)!.from)
  const list = [...times.keys()].sort((a, b) => plain(a) - plain(b) || times.get(b)! - times.get(a)!).slice(0, LEARN_SIZE)
  const ask = (ch: string, mode: 'kana-romaji' | 'sound-kana'): Exercise => {
    const script = KANA.get(ch)!.script
    const known = [...new Set([...list, ...Object.keys(cards).map((id) => id.split(':')[0]!), ...UNITS.find((u) => u.script === script)!.kana.map((k) => k.ch)])].filter((c) => KANA.get(c)?.script === script)
    return { t: 'choice', mode, answer: ch, options: options(ch, known, 4, rng) }
  }
  return [
    ...list.flatMap((ch): Exercise[] => [KANA.get(ch)!.from ? { t: 'rule', list: [ch] } : { t: 'meet', ch }, ask(ch, 'kana-romaji')]),
    ...shuffle(list, rng).map((ch) => ask(ch, 'sound-kana')),
  ]
}

/** Cards on screen at once while listening. More than six cannot be watched. */
const HAND = 6
export function hands(words: SongWord[]): SongWord[][] {
  const n = Math.ceil(words.length / HAND)
  return Array.from({ length: n }, (_, i) => words.slice(Math.round((i * words.length) / n), Math.round(((i + 1) * words.length) / n)))
}
/** The moment around a tap: people tap after they have heard the word. */
export const moment = (tap: number) => ({ from: Math.max(0, tap - 2.2), to: tap + 0.9 })
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export type Question =
  /** See the word, pick the meaning. */
  | { t: 'mean'; word: SongWord; options: SongWord[] }
  /** Hear the word, pick the kana. */
  | { t: 'sound'; word: SongWord; options: SongWord[] }
  /** Put the kana together. */
  | { t: 'spell'; word: SongWord; answer: string[]; tiles: string[] }

const soundsOf = (kana: string) => kanaIn(kana).map((c) => (KANA.has(c) ? soundOf(c) : toKatakana(c))).join('-')
/** `weak`: words that were missed before; they come first. */
export function buildQuiz(t: Track, weak: Set<string>, rng: Rng, size = 10): Question[] {
  const words = shuffle(t.words, rng).sort((a, b) => Number(weak.has(b.kana)) - Number(weak.has(a.kana))).slice(0, size)
  const others = (w: SongWord, clash: (a: SongWord) => boolean) => shuffle([w, ...shuffle(t.words.filter((x) => x !== w && !clash(x)), rng).slice(0, 3)], rng)
  return shuffle(words, rng).map((word, i): Question => {
    const answer = kanaIn(word.kana)
    if (i % 3 === 2 && answer.length > 1 && answer.length < 7) {
      const sounds = new Set(answer.map(soundsOf))
      const pool = kanaOfSong(t).filter((c) => !sounds.has(soundsOf(c)) && /[ァ-\u30fa]/.test(c) === /[ァ-\u30fa]/.test(word.kana))
      const extra = shuffle(pool, rng).slice(0, answer.length > 4 ? 2 : 3)
      return { t: 'spell', word, answer, tiles: shuffle([...answer, ...extra], rng) }
    }
    if (i % 3 === 1) return { t: 'sound', word, options: others(word, (x) => soundsOf(x.kana) === soundsOf(word.kana)) }
    return { t: 'mean', word, options: others(word, (x) => x.zh === word.zh) }
  })
}

/** Tiles that make the title: its words, or its kana when those are too few to put in order. */
export function titleTiles(t: Track): string[] {
  return t.parts.length > 2 && new Set(t.parts.map((p) => p.text)).size === t.parts.length ? t.parts.map((p) => p.text) : kanaIn(t.read)
}

/* For lessons: which songs a word or a row turns up in. */

export const songsWithWord = (kana: string): Track[] => TRACKS.filter((t) => t.words.some((w) => w.kana === kana))
/** Songs that use a row, those with the most such words first. */
export function songsForRow(row: string, script: Script = 'h'): { track: Track; words: SongWord[] }[] {
  const own = new Set(UNITS.find((u) => u.script === script && u.row === row)?.kana.map((k) => k.ch))
  return TRACKS.map((track) => ({ track, words: track.words.filter((w) => kanaIn(w.kana).some((c) => own.has(c))) }))
    .filter((x) => x.words.length)
    .sort((a, b) => b.words.length - a.words.length)
}
