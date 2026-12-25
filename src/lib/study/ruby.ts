/**
 * Japanese text in content/exam and content/life. {家族|かぞく} is a word with its reading; [ ] marks the part an
 * example is about: "[{食|た}べて]います". Everything outside braces is kana or punctuation.
 */
export interface Piece {
  text: string
  /** Kana above it. */
  read?: string
  /** Inside [ ]. */
  mark: boolean
}

export function pieces(s: string): Piece[] {
  const out: Piece[] = []
  let mark = false
  for (const [, text, read, edge, rest] of s.matchAll(/\{([^|}]+)\|([^}]+)\}|([[\]])|([^{}[\]]+)/g)) {
    if (edge) mark = edge === '['
    else out.push(text ? { text, read, mark } : { text: rest!, mark })
  }
  return out
}
/** As it is written. */
export const plain = (s: string) => pieces(s).map((p) => p.text).join('')
/** All in kana. */
export const reading = (s: string) => pieces(s).map((p) => p.read ?? p.text).join('')
/** The marked part, still with its readings. */
export const marked = (s: string) => /\[([^\]]*)\]/.exec(s)?.[1] ?? ''
/** Without the marks. */
export const unmark = (s: string) => s.replace(/[[\]]/g, '')

/** The learner's side and narration, or the other person. */
export type Voice = 'a' | 'b'
/** Name of the clip in public/audio/say: FNV-1a over the voice, the reading and the spelling. tools/study.py does the same. */
export function sayId(text: string, voice: Voice = 'a'): string {
  let h = 0x811c9dc5
  for (const b of new TextEncoder().encode(`${voice}|${reading(text)}|${plain(text)}`)) h = Math.imul(h ^ b, 0x01000193) >>> 0
  return h.toString(16).padStart(8, '0')
}
