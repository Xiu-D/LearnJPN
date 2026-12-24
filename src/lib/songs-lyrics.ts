import { Capacitor, registerPlugin } from '@capacitor/core'
import { shuffle, type Rng } from './lesson'

/** Lyrics are never part of the app: the learner pastes them, and they stay on the device. */
export interface Line {
  text: string
  /** A Chinese line that stood below it. */
  zh?: string
  /** Start in seconds, when the text came with times ([01:23.45], the LRC format). */
  at?: number
  /** Readings written in brackets behind kanji. */
  ruby?: [string, string][]
}
export interface Token {
  text: string
  /** In hiragana; absent when unknown or not needed. */
  read?: string
}

const KANA = /[ぁ-\u3096ァ-\u30faー]/
const HAN = /[\u3400-\u9fff々]/
const CREDIT = /^[\s【\[(（]*(作詞|作曲|編曲|作\u8bcd|\u7f16曲|詞|曲|唄|歌手?|歌名|演唱|翻譯|翻訳|中譯|lyrics?|music|vocals?)\s*[/・]?\s*[^:：]{0,8}[:：]/i
const STAMP = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g
const RUBY = /([\u3400-\u9fff々ヶ]+)[(（《]([ぁ-\u3096ァ-\u30faー]+)[)）》]/g
const MOST_LINES = 160
const LONGEST = 100

export function parseLyrics(raw: string): Line[] {
  const lines: Line[] = []
  for (const row of raw.normalize('NFC').replace(/[\u200b-\u200d\ufeff]/g, '').split(/\r\n?|\n/)) {
    const times = [...row.matchAll(STAMP)].map((m) => Number(m[1]) * 60 + Number(m[2]) + Number(`0.${m[3] ?? 0}`))
    const plain = row.replace(STAMP, '').replace(/\s+/g, ' ').trim()
    // What is left in square brackets is [ti:…], [Chorus] and the like.
    if (!plain || /^\[[^\]]*\]$/.test(plain) || CREDIT.test(plain)) continue
    const ruby = [...plain.matchAll(RUBY)].map((m): [string, string] => [m[1]!, m[2]!])
    const text = plain.replace(RUBY, '$1').slice(0, LONGEST)
    for (const at of times.length ? times : [undefined]) lines.push({ text, ...(at === undefined ? {} : { at }), ...(ruby.length ? { ruby } : {}) })
  }
  if (lines.some((l) => l.at !== undefined)) lines.sort((a, b) => (a.at ?? 0) - (b.at ?? 0))
  // Text with a translation has a Chinese line below most Japanese ones. A few lines of kanji alone are Japanese.
  const chinese = (l: Line) => HAN.test(l.text) && !KANA.test(l.text)
  const kana = lines.filter((l) => KANA.test(l.text)).length
  if (kana > 1 && lines.filter(chinese).length * 2 >= kana) {
    const out: Line[] = []
    for (const l of lines) {
      const above = out.at(-1)
      if (above && chinese(l) && !above.zh && !chinese(above)) above.zh = l.text
      else out.push(l)
    }
    return out.slice(0, MOST_LINES)
  }
  return lines.slice(0, MOST_LINES)
}

/** Start of each line when the text brought all of them, else null. */
export const givenMarks = (lines: Line[]) => (lines.length && lines.every((l) => l.at !== undefined) ? lines.map((l) => l.at!) : null)

/** The part of the song a line covers. Bars without singing are not repeated: a line never lasts longer than this. */
const LONGEST_LINE = 14
export const lineSpan = (marks: number[], i: number) => {
  const from = marks[i]!
  return { from: Math.max(0, from), to: Math.min(from + LONGEST_LINE, Math.max(from + 1, marks[i + 1] ?? from + 8)) }
}
/** Marks line `i` as starting now. Going back and marking again drops what came after. */
export const mark = (marks: number[], i: number, time: number) => [...marks.slice(0, i), Math.max(marks[i - 1] ?? 0, Math.round(time * 10) / 10)]

export const isWord = (t: Token) => /[\p{L}\p{N}]/u.test(t.text)

/** Cuts a line into words, without readings. */
export function cut(text: string): Token[] {
  const parts = 'Segmenter' in Intl ? [...new Intl.Segmenter('ja', { granularity: 'word' }).segment(text)].map((s) => s.segment) : (text.match(/[\u3400-\u9fff々]+[ぁ-\u3096]*|[ァ-\u30faー]+|[ぁ-\u3096]+|[A-Za-z0-9'’]+|\s+|[^\s]/gu) ?? [])
  return parts.map((t) => ({ text: t }))
}

/** ios/App/App/ReadingPlugin.swift */
const native = registerPlugin<{ split(o: { lines: string[] }): Promise<{ lines: { text: string; read: string }[][] }> }>('Readings')
/** The iPhone app knows how kanji are read; the web does not. */
export const canRead = Capacitor.isPluginAvailable('Readings')

export async function tokenize(lines: Line[]): Promise<Token[][]> {
  if (canRead)
    try {
      const { lines: got } = await native.split({ lines: lines.map((l) => l.text) })
      if (got.length === lines.length && got.every((ts, i) => ts.map((t) => t.text).join('') === lines[i]!.text)) return got.map((ts, i) => withRuby(ts.map(({ text, read }) => (HAN.test(text) && read ? { text, read } : { text })), lines[i]!.ruby))
    } catch {
      // Then without readings, as on the web.
    }
  return lines.map((l) => withRuby(cut(l.text), l.ruby))
}
/** A reading the learner's text gave beats a guessed one. */
const withRuby = (tokens: Token[], ruby: Line['ruby']) =>
  tokens.map((t) => {
    const r = ruby?.find(([han]) => t.text === han || (t.text.startsWith(han) && !HAN.test(t.text.slice(han.length))))
    return r ? { text: t.text, read: r[1] + t.text.slice(r[0].length) } : t
  })

const toHiragana = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96))
/** Puts a reading over the kanji only: 駆ける, かける gives 駆 with か, then ける. */
export function furigana({ text, read }: Token): { text: string; read?: string }[] {
  if (!read || !HAN.test(text)) return [{ text }]
  const parts = text.match(/[\u3400-\u9fff々ヶ]+|[^\u3400-\u9fff々ヶ]+/g)!
  const pattern = parts.map((p) => (HAN.test(p) ? '(.+?)' : toHiragana(p).replace(/[^\p{L}\p{N}ー]/gu, '\\$&'))).join('')
  const m = toHiragana(read).match(new RegExp(`^${pattern}$`, 'u'))
  if (!m) return [{ text, read }]
  let n = 1
  return parts.map((p) => (HAN.test(p) ? { text: p, read: m[n++]! } : { text: p }))
}

/** Words worth hiding: not particles, punctuation or Latin letters. */
const worthy = (t: Token) => (HAN.test(t.text) || (KANA.test(t.text) && t.text.length > 1)) && isWord(t)

export interface Gaps {
  /** Which tokens are hidden, in order. */
  hidden: number[]
  options: string[]
}
/** Hides up to two words; the other lines supply wrong ones. Null when a line has nothing to hide. */
export function gaps(line: Token[], others: Token[][], rng: Rng): Gaps | null {
  const could = line.flatMap((t, i) => (worthy(t) ? [i] : []))
  if (!could.length) return null
  const hidden = shuffle(could, rng).slice(0, could.length > 3 ? 2 : 1).sort((a, b) => a - b)
  const right = hidden.map((i) => line[i]!.text)
  const inLine = new Set(line.map((t) => t.text))
  const wrong = shuffle([...new Set(others.flat().filter((t) => worthy(t) && !inLine.has(t.text)).map((t) => t.text))], rng).slice(0, 4 - right.length)
  return { hidden, options: shuffle([...right, ...wrong], rng) }
}

/** Cuts a line into at most `most` pieces to put in order: each word with the small words and endings behind it. */
export function pieces(line: Token[], most = 5): string[] {
  const out: string[] = []
  for (const t of line) {
    if (!isWord(t)) {
      if (out.length && !/\s/.test(t.text)) out[out.length - 1] += t.text
      continue
    }
    const small = KANA.test(t.text) && !HAN.test(t.text) && t.text.length < 3 && /^[ぁ-\u3096ー]+$/.test(t.text)
    if (small && out.length) out[out.length - 1] += t.text
    else out.push(t.text)
  }
  // Join the shortest neighbours until few enough are left.
  while (out.length > most) {
    let at = 0
    for (let i = 1; i < out.length - 1; i++) if (out[i]!.length + out[i + 1]!.length < out[at]!.length + out[at + 1]!.length) at = i
    out.splice(at, 2, out[at]! + out[at + 1]!)
  }
  return out
}
