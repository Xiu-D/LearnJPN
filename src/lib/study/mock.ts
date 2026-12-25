import { useSyncExternalStore } from 'react'
import { MOCK_KEY, keepCopy } from '../keep'
import { marked, pieces, plain, reading, sayId, type Voice } from './ruby'
import type { Level, Listening, Mock, MockPart, Question, Reading } from './types'

export type Section = Mock['sections'][number]
export type SectionId = Section['id']
/** The same names at every level, whatever the paper says. */
export const NAMES: Record<SectionId, string> = { vocab: '文字、語彙', grammar: '文法、讀解', listening: '聽解' }

/** What a part tests, as the result calls it, and what to do about it. */
export const SKILLS = {
  read: ['漢字讀音', '複習單字時遮住讀音，先自己唸一次再看答案。'],
  write: ['漢字寫法', '看著假名想漢字，特別留意日文和中文寫法不同的字。'],
  fill: ['選詞填空', '背單字時連例句一起記，記住它常和哪些詞一起出現。'],
  same: ['相近的說法', '遇到單字時，試著用學過的詞換一句話說。'],
  use: ['單字用法', '回頭看單字的例句，留意中文意思一樣、用法卻不同的詞。'],
  grammar: ['文法', '回到各單元的文法練習，先練助詞和動詞變化。'],
  order: ['句子重組', '先找出助詞前後能接的詞，再把整句排好唸一次。'],
  text: ['文章裡的文法', '讀短文時留意接續詞，以及「これ」「それ」指的是什麼。'],
  passage: ['讀解', '先看題目問什麼，再回文章找，每天讀一篇短文。'],
  task: ['聽解：接下來做什麼', '聽的時候記下順序，留意「まず」「そのあとで」這類詞。'],
  point: ['聽解：抓重點', '先看選項，再專心聽問到的那一點，留意說到一半改變的地方。'],
  say: ['聽解：這時怎麼說', '到「生活」的店裡練習各種場合的說法，記住誰該說哪一句。'],
  reply: ['聽解：怎麼回應', '練習一問一答，聽清楚開頭的疑問詞。'],
} as const
export type Skill = keyof typeof SKILLS

export interface Item {
  key: string
  /** Its number on the paper: through the whole section, but in listening from 1 in every part. */
  no: number
  section: SectionId
  part: MockPart
  skill: Skill
  q: Question | Listening
  /** Asks how a word is read or written: readings on it or on the options would tell. */
  bare: boolean
  star: boolean
  read?: Reading
  listen?: Listening
}
/** One question, or a passage with its questions. */
export interface Page {
  part: MockPart
  /** The part starts here. */
  first: boolean
  items: Item[]
  read?: Reading
}

/** A numbered gap in a text. */
export const GAP = /（\d）/
const hasKanji = (s: string) => pieces(s).some((p) => p.read)
const gives = (q: Question) => marked(q.q) !== '' && reading(marked(q.q)) === reading(q.options[q.answer]!)

function skillOf(section: SectionId, part: MockPart, bare: boolean): Skill {
  if (part.kind === 'listen') return part.listen![0]!.kind
  if (part.kind === 'star') return 'order'
  if (part.kind === 'read') return part.read!.some((r) => r.text.some(([jp]) => GAP.test(plain(jp)))) ? 'text' : 'passage'
  if (section === 'grammar') return 'grammar'
  const q = part.pick![0]!
  if (bare) return hasKanji(marked(q.q)) ? 'read' : 'write'
  return q.q.includes('＿') ? 'fill' : plain(q.q).length < 8 ? 'use' : 'same'
}

export function pagesOf(section: Section): Page[] {
  let no = 0
  return section.parts.flatMap((part, p) => {
    if (part.kind === 'listen') no = 0
    const bare = part.kind === 'pick' && section.id === 'vocab' && part.pick!.filter(gives).length * 2 > part.pick!.length
    const item = (key: string, q: Question | Listening, more: Partial<Item> = {}): Item => ({
      key: `${section.id}-${p}-${key}`,
      no: ++no,
      section: section.id,
      part,
      skill: skillOf(section.id, part, bare),
      q,
      bare,
      star: part.kind === 'star',
      ...more,
    })
    const pages: Omit<Page, 'part' | 'first'>[] = [
      ...(part.pick ?? []).map((q, i) => ({ items: [item(`${i}`, q)] })),
      ...(part.read ?? []).map((read, i) => ({ read, items: read.qs.map((q, j) => item(`${i}-${j}`, q, { read })) })),
      ...(part.listen ?? []).map((listen, i) => ({ items: [item(`${i}`, listen, { listen })] })),
    ]
    return pages.map((page, i) => ({ ...page, part, first: i === 0 }))
  })
}
export const itemsOf = (section: Section) => pagesOf(section).flatMap((p) => p.items)
/** Changes when the questions do, for answers belong to them by position. */
export const printOf = (mock: Mock) => sayId(mock.sections.flatMap(itemsOf).map(({ key, q }) => `${key}${q.q}${q.options.join()}${q.answer}`).join())

/** Which of the four slots of a sentence in pieces has the star. */
export const starSlot = (q: string) => [...q.replace(/[^＿★]/g, '')].indexOf('★')

export interface Spoken {
  jp: string
  voice: Voice
  /** Which option this belongs to. */
  option?: number
  /** Silence after it, in ms. */
  rest: number
}
const DIGITS = ['{1|いち}', '{2|に}', '{3|さん}', '{4|よん}']
/** Who says the options of say and reply: whoever is spoken to answers. */
export const answerVoice = (l: Listening): Voice => (l.kind === 'reply' && l.lines.length > 0 && l.lines.at(-1)!.who !== 'b' ? 'b' : 'a')
/**
 * What is heard, in order. The narrator's first line already asks what a conversation is played for; the question
 * comes again after it. The options of say and reply are only spoken.
 */
export function scriptOf(l: Listening): Spoken[] {
  const aloud = l.kind === 'say' || l.kind === 'reply'
  const lines = l.lines.map((x): Spoken => ({ jp: x.jp, voice: x.who === 'b' ? 'b' : 'a', rest: 500 }))
  const q: Spoken[] = l.q ? [{ jp: l.q, voice: 'a', rest: 1200 }] : []
  if (!aloud) return [...lines, ...q]
  const voice = answerVoice(l)
  return [
    ...lines,
    ...q,
    ...l.options.flatMap((jp, option): Spoken[] => [
      { jp: DIGITS[option]!, voice, option, rest: 250 },
      { jp, voice, option, rest: 700 },
    ]),
  ]
}

export type Answers = Record<string, number>
export const FULL: Record<'language' | 'listening', number> = { language: 120, listening: 60 }
/** Every scale has its own least points. */
export const LEAST = { language: 38, listening: 19 }
export const PASS: Record<Level, number> = { n5: 80, n4: 90 }

export interface Share {
  right: number
  all: number
}
const share = (items: Item[], answers: Answers): Share => ({ right: items.filter((x) => answers[x.key] === x.q.answer).length, all: items.length })
export const percent = ({ right, all }: Share) => (all ? Math.round((100 * right) / all) : 0)

export interface Score {
  /** Null when not all of it was taken. */
  language: number | null
  listening: number | null
  total: number | null
  passed: boolean | null
  /** Of everything taken. */
  sum: Share
  skills: (Share & { skill: Skill })[]
}
export function scoreOf(mock: Mock, taken: SectionId[], answers: Answers): Score {
  const items = mock.sections.filter((s) => taken.includes(s.id)).flatMap(itemsOf)
  const has = (...ids: SectionId[]) => ids.every((id) => taken.includes(id))
  const points = (scale: keyof typeof FULL) => {
    const { right, all } = share(items.filter((x) => (x.section === 'listening') === (scale === 'listening')), answers)
    return all ? Math.round((FULL[scale] * right) / all) : 0
  }
  const language = has('vocab', 'grammar') ? points('language') : null
  const listening = has('listening') ? points('listening') : null
  const total = language !== null && listening !== null ? language + listening : null
  return {
    language,
    listening,
    total,
    passed: total === null ? null : total >= PASS[mock.level] && language! >= LEAST.language && listening! >= LEAST.listening,
    sum: share(items, answers),
    skills: [...new Set(items.map((x) => x.skill))].map((skill) => ({ skill, ...share(items.filter((x) => x.skill === skill), answers) })),
  }
}
/** The weakest parts, two at most. */
export const toPractise = (score: Score) => score.skills.filter((s) => percent(s) < 80).sort((a, b) => a.right / a.all - b.right / b.all).slice(0, 2)

/** An exam under way. */
export interface Run {
  print: string
  /** Sections to take, and which one is up. */
  todo: SectionId[]
  at: number
  /** Between two sections: `at` is up next. */
  rest: boolean
  timed: boolean
  page: number
  /** Seconds left in this section. */
  left: number
  answers: Answers
  flags: string[]
  /** Pieces laid out in the slots of a sentence; -1 is an empty slot. */
  orders: Record<string, number[]>
}
/** The last one handed in, to look through again. */
export type Taken = Pick<Run, 'print' | 'todo' | 'timed' | 'answers'>
interface Saved {
  runs: Record<string, Run>
  last: Record<string, Taken>
}

export const startRun = (mock: Mock, todo: SectionId[], timed: boolean): Run => ({
  print: printOf(mock),
  todo,
  at: 0,
  rest: false,
  timed,
  page: 0,
  left: secondsOf(mock, todo[0]!),
  answers: {},
  flags: [],
  orders: {},
})
export const sectionOf = (mock: Mock, id: SectionId) => mock.sections.find((s) => s.id === id)!
const secondsOf = (mock: Mock, id: SectionId) => sectionOf(mock, id).minutes * 60
/** After a section is handed in: the break before the next one, or null at the end. */
export const nextSection = (mock: Mock, run: Run): Run | null => {
  const id = run.todo[run.at + 1]
  return id ? { ...run, at: run.at + 1, rest: true, page: 0, left: secondsOf(mock, id) } : null
}

/** An option for a question. For a sentence in pieces it is the one at the star, and any other layout is undone. */
export function choose(run: Run, item: Item, option: number): Run {
  const { [item.key]: _, ...orders } = run.orders
  return { ...run, orders, answers: { ...run.answers, [item.key]: option } }
}
/** Lays a piece in the first empty slot, or takes it out when it is in one. */
export function place(run: Run, item: Item, option: number): Run {
  const star = starSlot(item.q.q)
  const order = [...(run.orders[item.key] ?? [-1, -1, -1, -1])]
  const at = order.indexOf(option)
  const free = order.indexOf(-1)
  if (at >= 0) order[at] = -1
  else if (free >= 0) order[free] = option
  const { [item.key]: _, ...answers } = run.answers
  const now = order[star]!
  return { ...run, orders: { ...run.orders, [item.key]: order }, answers: now >= 0 ? { ...answers, [item.key]: now } : answers }
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isIndex = (x: unknown, below: number): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) < below
const IDS: SectionId[] = ['vocab', 'grammar', 'listening']

/** Reads what was saved, leaving out whatever is damaged. */
export function parseMocks(text: string | null): Saved {
  const out: Saved = { runs: {}, last: {} }
  let raw: unknown
  try {
    raw = JSON.parse(text ?? '')
  } catch {
    return out
  }
  if (!isRecord(raw) || raw.v !== 1) return out
  const taken = (x: Record<string, unknown>): Taken | null => {
    if (typeof x.print !== 'string' || !Array.isArray(x.todo) || !x.todo.length || !x.todo.every((s) => IDS.includes(s))) return null
    const answers = Object.fromEntries(Object.entries(isRecord(x.answers) ? x.answers : {}).filter((e): e is [string, number] => isIndex(e[1], 4)))
    return { print: x.print, todo: x.todo as SectionId[], timed: x.timed !== false, answers }
  }
  for (const [id, x] of Object.entries(isRecord(raw.last) ? raw.last : {})) {
    const t = isRecord(x) && taken(x)
    if (t) out.last[id] = t
  }
  for (const [id, x] of Object.entries(isRecord(raw.runs) ? raw.runs : {})) {
    const t = isRecord(x) && taken(x)
    if (!t || !isRecord(x) || !isIndex(x.at, t.todo.length) || !isIndex(x.page, 1000) || typeof x.left !== 'number' || !(x.left >= 0)) continue
    out.runs[id] = {
      ...t,
      at: x.at,
      rest: x.rest === true,
      page: x.page,
      left: x.left,
      flags: Array.isArray(x.flags) ? x.flags.filter((f) => typeof f === 'string') : [],
      orders: Object.fromEntries(Object.entries(isRecord(x.orders) ? x.orders : {}).filter((e): e is [string, number[]] => Array.isArray(e[1]) && e[1].length === 4 && e[1].every((n) => n === -1 || isIndex(n, 4)))),
    }
  }
  return out
}

let saved: Saved = { runs: {}, last: {} }
try {
  saved = parseMocks(localStorage.getItem(MOCK_KEY))
} catch {
  // No storage: an exam then lasts until the app closes.
}
const listeners = new Set<() => void>()
function write() {
  try {
    const text = JSON.stringify({ v: 1, ...saved })
    keepCopy(text, MOCK_KEY)
    localStorage.setItem(MOCK_KEY, text)
  } catch {
    // As above.
  }
}
const without = <T,>(all: Record<string, T>, id: string) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== id))
export function setRun(id: string, run: Run | null, keep = true) {
  saved = { ...saved, runs: run ? { ...saved.runs, [id]: run } : without(saved.runs, id) }
  if (keep) write()
  listeners.forEach((f) => f())
}
/** One second of exam time. Written down now and then only; saveRuns does it when the app goes away. */
export function tick(id: string) {
  const run = saved.runs[id]
  if (run) setRun(id, { ...run, left: Math.max(0, run.left - 1) }, run.left % 10 === 0)
}
export const saveRuns = write
export function handedIn(id: string, { print, todo, timed, answers }: Run) {
  saved = { runs: without(saved.runs, id), last: { ...saved.last, [id]: { print, todo, timed, answers } } }
  write()
  listeners.forEach((f) => f())
}
/** With all other progress. */
export function forgetMocks() {
  saved = { runs: {}, last: {} }
  write()
  listeners.forEach((f) => f())
}
export const runOf = (id: string): Run | undefined => saved.runs[id]
export const useMocks = () => useSyncExternalStore((f) => (listeners.add(f), () => listeners.delete(f)), () => saved)
