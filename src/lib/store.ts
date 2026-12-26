import { useSyncExternalStore } from 'react'
import { KANA, UNITS, type Unit } from '../data/course'
import { KEY, keepCopy } from './keep'
import { clearTaps, isRecord } from './songs-store'
import { freshStudy, parseStudy, type Study } from './study/state'
import { SKILLS, cardId, dayNumber, grade, type Cards, type Skill } from './srs'

/** What was done with one song. Tap times and lyrics are in songs-store.ts. */
export interface SongProgress {
  /** The title was taken apart. */
  title: boolean
  /** Words caught in the last round, and in the best one. */
  last: number
  best: number
  /** Best quiz result, in percent. */
  quiz: number
}

export interface State {
  v: 1
  /** Stages finished per unit, 0 to 3. */
  done: Record<string, number>
  cards: Cards
  /** How often each word came up. */
  words: Record<string, number>
  /** Answers given per local day number. */
  days: Record<string, number>
  songs: Record<string, SongProgress>
  study: Study
  /** What was starred in the dictionary or on a card, and when; keys from study/content.ts. */
  stars: Record<string, number>
  /** Time of the daily reminder, "20:00"; null when there is none. */
  remind: string | null
  voice: 'phone' | 'app'
  /** Sound effects, and taps in the hand in the iPhone app. */
  effects: boolean
  openAll: boolean
  hideInstall: boolean
}

const fresh = (): State => ({ v: 1, done: {}, cards: {}, words: {}, days: {}, songs: {}, study: freshStudy(), stars: {}, remind: null, voice: 'app', effects: true, openAll: false, hideInstall: false })

const isCard = (id: string) => {
  const [ch, skill] = id.split(':')
  return KANA.has(ch!) && (SKILLS as string[]).includes(skill!)
}

/** Reads saved or imported data; null when it is not ours. */
export function parse(text: string | null): State | null {
  if (!text) return null
  try {
    const raw: unknown = JSON.parse(text)
    if (!isRecord(raw) || raw.v !== 1) return null
    const numbers = (x: unknown) => Object.fromEntries(Object.entries(isRecord(x) ? x : {}).filter((e): e is [string, number] => Number.isFinite(e[1])))
    const cards = Object.fromEntries(
      Object.entries(isRecord(raw.cards) ? raw.cards : {}).flatMap(([id, c]) =>
        isCard(id) && isRecord(c) && Number.isInteger(c.box) && Number.isInteger(c.due) ? [[id, { box: Math.min(6, Math.max(0, c.box as number)), due: c.due as number }]] : [],
      ),
    )
    // Before there were effects, 'phone' was saved for everyone, chosen or not: those move to the new voice once.
    const voice = raw.voice === 'phone' && typeof raw.effects === 'boolean' ? 'phone' : 'app'
    const count = (x: unknown, most: number) => (Number.isFinite(x) ? Math.min(most, Math.max(0, Math.round(x as number))) : 0)
    const songs = Object.fromEntries(
      Object.entries(isRecord(raw.songs) ? raw.songs : {}).flatMap(([id, p]) => (isRecord(p) ? [[id, { title: p.title === true, last: count(p.last, 99), best: count(p.best, 99), quiz: count(p.quiz, 100) }]] : [])),
    )
    const stars = Object.fromEntries(Object.entries(numbers(raw.stars)).filter(([key]) => /^[詞字文句]\|./.test(key)))
    const remind = typeof raw.remind === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.remind) ? raw.remind : null
    return { ...fresh(), songs, study: parseStudy(raw.study), stars, remind, done: numbers(raw.done), words: numbers(raw.words), days: numbers(raw.days), cards, voice, effects: raw.effects !== false, openAll: raw.openAll === true, hideInstall: raw.hideInstall === true }
  } catch {
    return null
  }
}

/** What a backup file brings back. One from before there were songs, the exam area or stars says nothing about those: they stay as they are. The reminder belongs to the phone. */
export function fromBackup(text: string, now: State): State | null {
  const file = parse(text)
  const raw = file && (JSON.parse(text) as Partial<State>)
  return file && { ...file, remind: now.remind, ...(raw!.songs ? {} : { songs: now.songs }), ...(raw!.study ? {} : { study: now.study }), ...(raw!.stars ? {} : { stars: now.stars }) }
}

function read() {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

let state = parse(read()) ?? fresh()
const listeners = new Set<() => void>()

export const getState = () => state
export function setState(change: Partial<State> | ((s: State) => Partial<State>)) {
  state = { ...state, ...(typeof change === 'function' ? change(state) : change) }
  try {
    const text = JSON.stringify(state)
    keepCopy(text)
    localStorage.setItem(KEY, text)
  } catch {
    // Storage is full or blocked: the session still works, it just is not kept.
  }
  listeners.forEach((f) => f())
}
/** Calls `f` after every change, until the result is called. */
export const onState = (f: () => void) => (listeners.add(f), () => void listeners.delete(f))
export const useStore = () => useSyncExternalStore(onState, getState)
/** Lyrics stay: the learner put them there, and each can be deleted in its song. */
export const reset = () => (clearTaps(), setState(fresh()))

/** Records one answer; `card` is null for exercises that grade nothing. */
export function answered(card: string | null, ok: boolean) {
  const today = dayNumber()
  setState((s) => ({
    days: { ...s.days, [today]: (s.days[today] ?? 0) + 1 },
    ...(card ? { cards: { ...s.cards, [card]: grade(s.cards[card], ok, today) } } : {}),
  }))
}
export const answeredKana = (ch: string, skill: Skill, ok: boolean) => answered(cardId(ch, skill), ok)
export const sawWord = (w: string) => setState((s) => ({ words: { ...s.words, [w]: (s.words[w] ?? 0) + 1 } }))
export const finish = (unit: string, stage: number) => setState((s) => ({ done: { ...s.done, [unit]: Math.max(s.done[unit] ?? 0, stage + 1) } }))

/** Puts a star or takes it away. `keys` are the names of one thing, wherever it comes up. */
export const star = (keys: string[], on: boolean) =>
  setState((s) => {
    const others = Object.entries(s.stars).filter(([k]) => !keys.includes(k))
    return { stars: Object.fromEntries(on ? [...others, ...keys.map((k) => [k, Date.now()] as const)] : others) }
  })

export const NO_SONG: SongProgress = { title: false, last: 0, best: 0, quiz: 0 }
export const songDone = (id: string, change: (p: SongProgress) => Partial<SongProgress>) =>
  setState((s) => {
    const now = s.songs[id] ?? NO_SONG
    return { songs: { ...s.songs, [id]: { ...now, ...change(now) } } }
  })

export const stagesDone = (s: State, u: Unit) => Math.min(3, s.done[u.id] ?? 0)
/** A row opens once the one before it has been met and written. After plain hiragana, both its dots and katakana open. */
export const isOpen = (s: State, u: Unit) => {
  return !u.after || s.openAll || stagesDone(s, u) > 0 || (s.done[u.after] ?? 0) >= 2
}
/** A row already begun, else the one after the furthest row reached, else whatever is left. */
export const nextUnit = (s: State) => {
  const open = UNITS.filter((u) => isOpen(s, u) && stagesDone(s, u) < 3)
  const furthest = UNITS.findLastIndex((u) => stagesDone(s, u) > 0)
  return open.find((u) => stagesDone(s, u) > 0) ?? open.find((u) => UNITS.indexOf(u) > furthest) ?? open[0] ?? UNITS[0]!
}
/** One tail to begin with and one more for every five rows completed: nine, as in the stories, when all 40 are. */
export const tailsOf = (s: State) => 1 + Math.floor(UNITS.filter((u) => stagesDone(s, u) === 3).length / 5)
