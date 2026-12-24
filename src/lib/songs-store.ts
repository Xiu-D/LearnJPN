import { useSyncExternalStore } from 'react'
import { SONG_KEY, keepCopy } from './keep'

/** What the learner made for one song. Stays on this device. */
export interface SongNotes {
  /** When each word was heard, in seconds, by kana. */
  taps: Record<string, number>
  /** Lyrics the learner pasted, as they came. */
  text: string
  /** Where each line of them starts, in seconds, as far as marked. */
  marks: number[]
}
export type AllNotes = Record<string, SongNotes>

const EMPTY: SongNotes = { taps: {}, text: '', marks: [] }
export const MOST_TEXT = 12000
/** No song here is close to an hour long, so anything beyond is damage. */
const isTime = (x: unknown): x is number => typeof x === 'number' && x >= 0 && x < 3600
export const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

/** Reads saved notes, keeping every part that is sound. */
export function parseNotes(text: string | null): AllNotes {
  try {
    const raw: unknown = JSON.parse(text ?? '')
    if (!isRecord(raw) || raw.v !== 1 || !isRecord(raw.songs)) return {}
    return Object.fromEntries(
      Object.entries(raw.songs).flatMap(([id, n]) => {
        if (!isRecord(n)) return []
        const taps = Object.fromEntries(Object.entries(isRecord(n.taps) ? n.taps : {}).filter((e): e is [string, number] => isTime(e[1])))
        const marks = Array.isArray(n.marks) ? n.marks : []
        // Marks belong to lines by position, so everything after a bad one is lost.
        const bad = marks.findIndex((m, i) => !isTime(m) || (i > 0 && m < marks[i - 1]))
        return [[id, { taps, text: typeof n.text === 'string' ? n.text.slice(0, MOST_TEXT) : '', marks: bad < 0 ? marks : marks.slice(0, bad) }]]
      }),
    )
  } catch {
    return {}
  }
}

function read() {
  try {
    return localStorage.getItem(SONG_KEY)
  } catch {
    return null
  }
}

let all = parseNotes(read())
const listeners = new Set<() => void>()

/** False when the phone has no room left: the change then lasts until the app closes. */
function save(next: AllNotes): boolean {
  all = next
  let kept = true
  try {
    const text = JSON.stringify({ v: 1, songs: all })
    keepCopy(text, SONG_KEY)
    localStorage.setItem(SONG_KEY, text)
  } catch {
    kept = false
  }
  listeners.forEach((f) => f())
  return kept
}
export const setNotes = (id: string, change: Partial<SongNotes>) => save({ ...all, [id]: { ...notesOf(id), ...change } })
export const clearTaps = () => save(Object.fromEntries(Object.entries(all).map(([id, n]) => [id, { ...n, taps: {} }])))
export const notesOf = (id: string) => all[id] ?? EMPTY
export const useNotes = (id: string) => useSyncExternalStore((f) => (listeners.add(f), () => listeners.delete(f)), () => notesOf(id))
