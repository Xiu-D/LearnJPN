import kanaFile from '../../content/kana.json'
import wordFile from '../../content/words.json'

export type Script = 'h' | 'k'
export type Stage = 0 | 1 | 2

export interface Kana {
  ch: string
  /** Romaji, and the name of its sound clip. */
  id: string
  script: Script
  row: string
  /** The kanji it was simplified from. */
  origin: string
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
  /** "か行" */
  name: string
  color: string
  /** Text colour that reads on `color`. */
  on: string
  kana: Kana[]
  words: Word[]
}

export const STAGES = ['認識', '手寫', '活用'] as const

type Entry = { h: string; k: string; oh: string; ok: string; th: string; tk: string; s?: string }
const entries = kanaFile.kana as Record<string, Entry>
const wordRows = wordFile as unknown as Record<Script, Record<string, [string, string, string, string][]>>

export const UNITS: Unit[] = (['h', 'k'] as const).flatMap((script) =>
  kanaFile.rows.map((row) => {
    const kana = row.kana.map((id): Kana => {
      const e = entries[id]!
      return { id, script, row: row.id, ch: e[script], origin: script === 'h' ? e.oh : e.ok, tip: script === 'h' ? e.th : e.tk, sound: e.s }
    })
    return {
      id: `${script}-${row.id}`,
      script,
      row: row.id,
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
/** Name of a word's sound clip. Plain letters, because tools that sign iPhone apps on Windows can trip over others. */
export const clipId = (word: string) => [...word].map((c) => KANA.get(c)?.id ?? 'long').join('-')

/** を sounds exactly like お, so the two never compete in a listening question. */
export const soundOf = (ch: string) => (kanaOf(ch).id === 'wo' ? 'o' : kanaOf(ch).id)

export const lookalikes = (ch: string) => [...new Set(kanaFile.lookalikes.filter((g) => g.includes(ch)).join(''))].filter((c) => c !== ch)
