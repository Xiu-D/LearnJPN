import type { Piece } from './ruby'

/** A piece before which a line may break. */
export type Phrase = Piece & { open?: boolean }

const words = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('ja', { granularity: 'word' }) : undefined
const HIRAGANA = /^\p{Script=Hiragana}/u
const CONTENT = /^[\p{Script=Han}\p{Script=Katakana}A-Za-z0-9０-９]/u
/** A line may end after these. Safari has to be told, where a word with its reading follows. */
const STOP = /[、。！？…・／」』）]$/
const CLOSE = /^[、。！？…・／」』）ー〜＿★\s]/
/** Words in kana that can end a phrase, and those that never start one. */
const ENDS = new Set(['は', 'が', 'を', 'に', 'で', 'と', 'も', 'へ', 'から', 'まで', 'より'])
const NEVER = /^(です|でした|でしょ|ます|まし|ませ|から|まで|より|だけ|しか|など|ない|なく|なかっ|しょう|した|して|たら|ても|では|には|とは|ので|のに|けど)/

/** Where a line may break: before a word, never inside one. Safari has no word-break: auto-phrase, which does this in Chrome. */
export function breaks(text: string): number[] {
  const list = words ? [...words.segment(text)].map((s) => ({ at: s.index, word: s.segment })) : [...text].map((word, at) => ({ at, word }))
  return list.flatMap(({ at, word }, i) => {
    const last = list[i - 1]?.word
    if (!last || CLOSE.test(word)) return []
    if (STOP.test(last)) return [at]
    // お and ご belong to what follows: お願い, ご飯.
    if (!HIRAGANA.test(text.charAt(at - 1)) || last === 'お' || last === 'ご') return []
    if (CONTENT.test(word)) return [at]
    return words && ENDS.has(last) && HIRAGANA.test(word) && (word === 'お' || word === 'ご' || (word.length > 1 && !NEVER.test(word))) ? [at] : []
  })
}

/** The same pieces, cut where a line may break. */
export function phrases(list: Piece[]): Phrase[] {
  const at = new Set(breaks(list.map((p) => p.text).join('')))
  const out: Phrase[] = []
  let n = 0
  for (const p of list) {
    if (p.read) {
      out.push(at.has(n) ? { ...p, open: true } : p)
      n += p.text.length
      continue
    }
    let from = 0
    for (let i = 1; i <= p.text.length; i++)
      if (i === p.text.length || at.has(n + i)) {
        const part = { ...p, text: p.text.slice(from, i) }
        out.push(at.has(n + from) ? { ...part, open: true } : part)
        from = i
      }
    n += p.text.length
  }
  return out
}
