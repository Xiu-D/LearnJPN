import type { LevelData } from './content'
import { levelSteps, minutesOf, type Step } from './exam'
import type { Study } from './state'

const DAY = 864e5
/** "2027-07-04" and back, as the local day number of srs.ts. */
export const dayOf = (date: string) => Math.round(Date.parse(date) / DAY)
export const dateOf = (day: number) => new Date(day * DAY).toISOString().slice(0, 10)

const WEEK = ['日', '一', '二', '三', '四', '五', '六']
export const dateText = (date: string, year = false) => {
  const d = new Date(Date.parse(date))
  return `${year ? `${d.getUTCFullYear()} 年 ` : ''}${d.getUTCMonth() + 1} 月 ${d.getUTCDate()} 日（${WEEK[d.getUTCDay()]}）`
}

/** The next exam days after today. The exam is held on the first Sunday of July and of December. */
export function examDays(today: number, n = 2): string[] {
  const year = new Date(today * DAY).getUTCFullYear()
  return [0, 1, 2, 3]
    .flatMap((y) => [6, 11].map((month) => Date.UTC(year + y, month, 1 + ((7 - new Date(Date.UTC(year + y, month, 1)).getUTCDay()) % 7)) / DAY))
    .filter((d) => d > today)
    .slice(0, n)
    .map(dateOf)
}

/** Without an exam day: a pace that gets through a level in about half a year. */
const EASY = 2
/** A little over a whole number of steps is not worth another one a day. */
const SLACK = 0.15
/** Review and the odd listening that come on top of the day's steps. */
const REVIEW_MINUTES = 5

export interface Pace {
  /** Steps left, and what was planned and done today. */
  left: number
  share: number
  today: number
  /** Minutes a day, to the next five. */
  minutes: number
  /** Null while no exam day has been chosen. */
  days: number | null
  /** Days until nothing but mock exams and review is left on the plan; 0 once that has begun. */
  learn: number | null
  /** Steps ahead of the plan, or behind when below 0. */
  ahead: number
  phase: 'free' | 'learn' | 'mock' | 'past'
}
/** Whether counting the day's steps helps: not in the weeks kept for mock exams, nor when there are more than anyone could do. */
export const counts = (p: Pace) => (p.phase === 'free' || p.phase === 'learn') && p.minutes <= 120 && p.left + p.today > 0 && p.share > 0

/** Steps left over days left. The last 3 weeks are kept for mock exams, or a quarter of the time when it is short. */
export function pace(study: Study, today: number, data: LevelData): Pace {
  const steps = levelSteps(data)
  const isDone = (s: Step) => s.id in study.done
  const since = Math.min(today, study.since ?? today)
  // A step whose day is not known was done before the plan began.
  const before = (day: number) => steps.filter((s) => isDone(s) && (study.when[s.id] ?? 0) < day).length
  const done = steps.filter(isDone).length
  const early = before(today)
  const open = steps.filter((s) => !isDone(s))
  const left = open.length
  const each = left ? open.reduce((n, s) => n + minutesOf(s), 0) / left : 0
  const base = { left, today: done - early }
  const minutes = (rate: number) => (left ? Math.ceil((rate * each + REVIEW_MINUTES) / 5) * 5 : REVIEW_MINUTES)
  if (!study.exam) return { ...base, share: Math.min(EASY, steps.length - early), minutes: minutes(Math.min(EASY, left)), days: null, learn: null, ahead: 0, phase: 'free' }
  const days = dayOf(study.exam) - today
  if (days < 0) return { ...base, share: 0, minutes: 0, days, learn: 0, ahead: 0, phase: 'past' }
  const end = dayOf(study.exam) - Math.min(21, Math.floor((dayOf(study.exam) - since) / 4))
  const toLearn = steps.length - early
  // Whatever is left after the plan's last day of learning still has to fit in before the exam.
  const rate = toLearn / Math.max(1, end > today ? end - today : days)
  const start = before(since)
  const due = (day: number) => start + (steps.length - start) * Math.min(1, (day - since) / Math.max(1, end - since))
  // Whoever did each day's share is never behind, though it was rounded down a little.
  const late = Math.floor(due(today) - done - SLACK * (today - since))
  const extra = Math.floor(done - due(today + 1))
  return {
    ...base,
    share: Math.max(toLearn ? 1 : 0, Math.ceil(rate - SLACK)),
    minutes: minutes(Math.min(rate, left)),
    days,
    learn: Math.max(0, end - today),
    ahead: late > 0 ? -late : Math.max(0, extra),
    phase: end > today && left ? 'learn' : 'mock',
  }
}
