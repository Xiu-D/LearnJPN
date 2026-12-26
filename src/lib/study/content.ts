import planFile from '../../../content/exam/plan.json'
import { plain, reading } from './ruby'
import type { ExamKanji, ExamWord, GrammarPoint, Level, Listening, Mock, Numbers, Reading, Scene, UnitPlan } from './types'

export const LEVELS: Level[] = ['n5', 'n4']
export const PLAN = planFile as Record<Level, UnitPlan[]>
export const unitPlan = (id: string) => LEVELS.flatMap((l) => PLAN[l]).find((u) => u.id === id)

/** Everything there is to learn at one level, by unit. */
export interface LevelData {
  level: Level
  words: Record<string, ExamWord[]>
  kanji: Record<string, ExamKanji[]>
  grammar: Record<string, GrammarPoint[]>
  reading: Record<string, Reading[]>
  listening: Record<string, Listening[]>
}

// Loaded when first needed: together these are larger than the rest of the app.
const examFiles = import.meta.glob<Record<string, unknown>>('../../../content/exam/n*/*.json', { import: 'default' })
const lifeFiles = import.meta.glob<Scene | Numbers>('../../../content/life/*.json', { import: 'default' })
const once = <K, T>(f: (key: K) => Promise<T>) => {
  const kept = new Map<K, Promise<T>>()
  return (key: K) => {
    let p = kept.get(key)
    // A chunk that failed to load, offline, may be asked for again.
    if (!p) kept.set(key, (p = f(key))), p.catch(() => kept.delete(key))
    return p
  }
}
const group = <T extends { unit?: string }>(list: T[]) => {
  const out: Record<string, T[]> = {}
  for (const x of list) (out[x.unit!] ??= []).push(x)
  return out
}

export const loadLevel = once(async (level: Level): Promise<LevelData> => {
  const files = await Promise.all(Object.entries(examFiles).filter(([p]) => p.includes(`/${level}/`) && !p.includes('/mock-')).map(async ([p, get]) => [p.split('/').at(-1)!, await get()] as const))
  const all = (start: string) => files.filter(([n]) => n.startsWith(start)).map(([, d]) => d)
  return {
    level,
    words: Object.assign({}, ...all('words').map((d) => d.units)),
    kanji: Object.assign({}, ...all('kanji').map((d) => d.units)),
    grammar: group(all('grammar').flatMap((d) => d.points as GrammarPoint[])),
    reading: group(all('practice').flatMap((d) => (d.reading ?? []) as Reading[])),
    listening: group(all('practice').flatMap((d) => (d.listening ?? []) as Listening[])),
  }
})

/** Ids of the mock exams of a level: "n5-mock-1". */
export const mocksOf = (level: Level) => Object.keys(examFiles).flatMap((p) => (p.includes(`/${level}/mock-`) ? [`${level}-${p.split('/').at(-1)!.replace('.json', '')}`] : [])).sort()
export const loadMock = once(async (id: string) => (await examFiles[`../../../content/exam/${id.slice(0, 2)}/${id.slice(3)}.json`]!()) as unknown as Mock)

export const loadScenes = once(async (_: 'all') => (await Promise.all(Object.entries(lifeFiles).filter(([p]) => !p.endsWith('/numbers.json')).map(([, get]) => get() as Promise<Scene>))).sort((a, b) => a.order - b.order))
export const loadNumbers = once(async (_: 'all') => (await lifeFiles['../../../content/life/numbers.json']!()) as Numbers)

/** Ids for review cards; see Study.cards. */
export const wordItem = (level: Level | 'life', w: { jp: string }) => `${level}|${plain(w.jp)}|${reading(w.jp)}`
export const kanjiItem = (level: Level, k: ExamKanji) => `${level}|字|${k.ch}`
export const grammarItem = (p: GrammarPoint) => `${p.unit.slice(0, 2)}|文|${p.id}`

/** Names for stars. A word has one name, wherever it comes up. */
export const wordKey = (jp: string) => `詞|${plain(jp)}|${reading(jp)}`
export const kanjiKey = (k: { ch: string }) => `字|${k.ch}`
export const grammarKey = (p: { id: string }) => `文|${p.id}`
export const phraseKey = (jp: string) => `句|${plain(jp)}|${reading(jp)}`
