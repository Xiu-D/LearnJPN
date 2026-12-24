import kanaFile from '../../content/kana.json'
import wordFile from '../../content/words.json'

export type Script = 'h' | 'k'
export type Stage = 0 | 1 | 2

/** Plain kana; the same with two dots or a circle (が, ぱ); or two letters said as one beat (きゃ). */
export type Kind = 'plain' | 'voiced' | 'blend'

export interface Kana {
  ch: string
  /** Unique, and the name of its sound clip. */
  id: string
  romaji: string
  script: Script
  row: string
  /** The kanji it was simplified from; only for plain kana. */
  origin?: string
  /** The kana it is made from: か for が, き for きゃ. */
  from?: string
  tip: string
  sound?: string
}

export interface Word {
  kana: string
  /** Usual Japanese spelling. */
  jp: string
  zh: string
  pic: string
}

export interface Unit {
  id: string
  script: Script
  row: string
  kind: Kind
  /** "か行" */
  name: string
  /** What turns the kana already known into these. */
  rule?: string
  /** The unit that has to be met and written first. */
  after?: string
  color: string
  /** Text colour that reads on `color`. */
  on: string
  kana: Kana[]
  words: Word[]
}

export const STAGES = ['認識', '手寫', '活用'] as const

type Entry = { h: string; k: string; s?: string } & ({ oh: string; ok: string; th: string; tk: string; from?: undefined } | { from: string; romaji?: string })
type Row = { id: string; color: string; on: string; kana: string[]; kind?: Kind; rule?: string }
const entries = kanaFile.kana as Record<string, Entry>
const rows = kanaFile.rows as Row[]
const LAST_PLAIN = rows.findLast((r) => !r.kind)!.id
export const toKatakana = (s: string) => s.replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 96))
const wordRows = wordFile as unknown as Record<Script, Record<string, [string, string, string, string][]>>

export const UNITS: Unit[] = (['h', 'k'] as const).flatMap((script) =>
  rows.map((row, i) => {
    const kind = row.kind ?? 'plain'
    const kana = row.kana.map((id): Kana => {
      const e = entries[id]!
      const same = { id, script, row: row.id, ch: e[script], sound: e.s }
      if (e.from === undefined) return { ...same, romaji: id, origin: script === 'h' ? e.oh : e.ok, tip: script === 'h' ? e.th : e.tk }
      const from = entries[e.from]![script]
      const tip = kind === 'blend' ? `「${from}」加上小小的「${same.ch[1]}」，合成一拍。` : `「${from}」加上${row.id === 'p' ? '圈圈' : '兩點'}。`
      return { ...same, romaji: e.romaji ?? id, from, tip }
    })
    // Dots and small letters open together with katakana, once every plain hiragana is known.
    const after = i ? `${script}-${rows[i - 1]!.id}` : script === 'k' ? `h-${LAST_PLAIN}` : undefined
    return {
      id: `${script}-${row.id}`,
      script,
      row: row.id,
      kind,
      after,
      rule: script === 'h' ? row.rule : row.rule && toKatakana(row.rule),
      name: `${kana[0]!.ch}行`,
      color: row.color,
      on: row.on,
      kana,
      words: wordRows[script][row.id]!.map(([k, jp, zh, pic]) => ({ kana: k, jp, zh, pic })),
    }
  }),
)

export const KANA = new Map(UNITS.flatMap((u) => u.kana.map((k) => [k.ch, k] as const)))
export const WORDS = new Map(UNITS.flatMap((u) => u.words.map((w) => [w.kana, w] as const)))

export const kanaOf = (ch: string): Kana => {
  const k = KANA.get(ch)
  if (!k) throw new Error(`Unknown kana ${ch}`)
  return k
}
export const unitOf = (ch: string): Unit => {
  const k = kanaOf(ch)
  return UNITS.find((u) => u.script === k.script && u.row === k.row)!
}
/** Splits a word into kana as they are taught: a small ゃ belongs to the letter before it. */
export const kanaIn = (word: string): string[] => word.match(/.[ゃゅょャュョ]?/gu) ?? []
const BIG: Record<string, string> = { ゃ: 'や', ゅ: 'ゆ', ょ: 'よ', ャ: 'ヤ', ュ: 'ユ', ョ: 'ヨ' }
export const enlarge = (s: string) => s.replace(/[ゃゅょャュョ]/g, (c) => BIG[c]!)
/** The word that differs only by the size of a letter: びょういん and びよういん. */
export const sizeTwin = (w: Word) => [...WORDS.values()].find((x) => x !== w && enlarge(x.kana) === enlarge(w.kana))

/** Name of a word's sound clip. Plain letters, because tools that sign iPhone apps on Windows can trip over others. */
export const clipId = (word: string) => kanaIn(word).map((c) => KANA.get(c)?.id ?? EXTRA_ID[c] ?? 'long').join('-')
/** Small letters that no row teaches yet, but that words in songs use. */
const EXTRA_ID: Record<string, string> = { っ: 'q', ッ: 'q', ぁ: 'xa', ァ: 'xa', ぃ: 'xi', ィ: 'xi', ぅ: 'xu', ゥ: 'xu', ぇ: 'xe', ェ: 'xe', ぉ: 'xo', ォ: 'xo' }

const SAME_SOUND: Record<string, string> = { wo: 'o', di: 'ji', du: 'zu' }
/** を sounds exactly like お, ぢ like じ and づ like ず, so they never compete in a listening question. */
export const soundOf = (ch: string) => SAME_SOUND[kanaOf(ch).id] ?? kanaOf(ch).id
export const hasTwin = (ch: string) => [...KANA.values()].some((k) => k.ch !== ch && k.script === kanaOf(ch).script && soundOf(k.ch) === soundOf(ch))

/** か and が, or ひゃ, びゃ and ぴゃ, share a root. */
const rootOf = (ch: string): string => (ch.length > 1 ? rootOf(ch[0]!) + ch[1] : (KANA.get(ch)?.from ?? ch))
export const lookalikes = (ch: string) => [
  ...new Set([...kanaFile.lookalikes.filter((g) => g.includes(ch)).join(''), ...[...KANA.keys()].filter((c) => rootOf(c) === rootOf(ch))]),
].filter((c) => c !== ch)
