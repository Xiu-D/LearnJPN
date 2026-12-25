import type { Cards } from '../srs'
import type { Level } from './types'

/** Progress in the exam and everyday areas. Part of the saved state, so it is in the backup file too. */
export interface Study {
  /** The level being prepared, and the exam day as 2027-07-04. */
  level: Level | null
  exam: string | null
  /** Steps finished, by step id, with the best share of right answers in percent. */
  done: Record<string, number>
  /** By item id and skill: "n5|家族|かぞく:read". The part before the first | is the level, or "life". */
  cards: Cards
  /** Local day number of the last mock exam, and its points. */
  mocks: Record<string, { day: number; best: number; last: number }>
  /** Readings above the kanji. */
  ruby: boolean
}
export const freshStudy = (): Study => ({ level: null, exam: null, done: {}, cards: {}, mocks: {}, ruby: true })

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const entries = (x: unknown) => Object.entries(isRecord(x) ? x : {})
const between = (x: unknown, most: number) => (Number.isFinite(x) ? Math.min(most, Math.max(0, Math.round(x as number))) : 0)

export const STUDY_SKILLS = ['read', 'listen'] as const
export type StudySkill = (typeof STUDY_SKILLS)[number]
export const studyCard = (item: string, skill: StudySkill) => `${item}:${skill}`

export function parseStudy(raw: unknown): Study {
  if (!isRecord(raw)) return freshStudy()
  return {
    level: raw.level === 'n5' || raw.level === 'n4' ? raw.level : null,
    exam: typeof raw.exam === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.exam) && !Number.isNaN(Date.parse(raw.exam)) ? raw.exam : null,
    done: Object.fromEntries(entries(raw.done).map(([k, v]) => [k, between(v, 100)])),
    cards: Object.fromEntries(
      entries(raw.cards).flatMap(([id, c]) => (/^(n5|n4|life)\|.+:(read|listen)$/.test(id) && isRecord(c) && Number.isInteger(c.box) && Number.isInteger(c.due) ? [[id, { box: between(c.box, 6), due: c.due as number }]] : [])),
    ),
    mocks: Object.fromEntries(entries(raw.mocks).flatMap(([id, m]) => (isRecord(m) ? [[id, { day: between(m.day, 1e6), best: between(m.best, 180), last: between(m.last, 180) }]] : []))),
    ruby: raw.ruby !== false,
  }
}
