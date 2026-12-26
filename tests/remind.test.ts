import { expect, test } from 'vitest'
import { DAYS, reminders } from '../src/lib/remind'
import { dayNumber } from '../src/lib/srs'
import { freshStudy } from '../src/lib/study/state'

const now = new Date(2027, 0, 30, 12, 0)
const today = dayNumber(now)
const state = (over: Partial<Parameters<typeof reminders>[0]> = {}) => ({
  remind: '20:30',
  cards: { 'あ:read': { box: 1, due: today }, 'い:read': { box: 1, due: today + 2 } },
  study: { ...freshStudy(), cards: { 'n5|家|いえ:read': { box: 2, due: today - 3 } } },
  days: {},
  ...over,
})

test('each day at the chosen time, with what is due by then', () => {
  const list = reminders(state(), now)
  expect(list.length).toBe(DAYS)
  expect(list.map((r) => r.title).slice(0, 4)).toEqual(['今天有 2 題要複習', '今天有 2 題要複習', '今天有 3 題要複習', '今天有 3 題要複習'])
  // Over the end of the month, and never at another hour.
  expect(list.map((r) => [r.at.getMonth(), r.at.getDate(), r.at.getHours(), r.at.getMinutes()]).slice(0, 3)).toEqual([[0, 30, 20, 30], [0, 31, 20, 30], [1, 1, 20, 30]])
  expect(new Set(list.map((r) => r.id)).size).toBe(DAYS)
  expect(list.at(-1)!.body).toContain('先不吵你')
})
test('nothing for today when it is late, or when all is done', () => {
  expect(reminders(state(), new Date(2027, 0, 30, 20, 30)).map((r) => r.id)[0]).toBe(2)
  const done = { cards: {}, study: freshStudy(), days: { [today]: 12 } }
  expect(reminders(state(done), now)[0]!.at.getDate()).toBe(31)
  // Something was done, but not everything.
  expect(reminders(state({ days: { [today]: 12 } }), now)[0]!.title).toBe('今天有 2 題要複習')
  // Nothing done and nothing due: learn something new.
  expect(reminders(state({ ...done, days: {} }), now)[0]!.title).toBe('今天也來學一點日文吧')
})
test('off means none', () => expect(reminders(state({ remind: null }), now)).toEqual([]))
