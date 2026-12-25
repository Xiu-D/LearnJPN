import { describe, expect, it } from 'vitest'
import { marked, pieces, plain, reading, sayId } from '../src/lib/study/ruby'
import { parseStudy } from '../src/lib/study/state'
// @ts-expect-error a tool without types
import { checkStudy } from '../tools/check_study.mjs'

describe('text with readings', () => {
  const s = '{私|わたし}は[{食|た}べて]います。'
  it('splits into writing, reading and mark', () => {
    expect(plain(s)).toBe('私は食べています。')
    expect(reading(s)).toBe('わたしはたべています。')
    expect(marked(s)).toBe('{食|た}べて')
    expect(pieces(s).filter((p) => p.mark).map((p) => p.text)).toEqual(['食', 'べて'])
  })
  it('names clips as tools/study.py does', () => {
    expect(sayId(s)).toBe(sayId(s.replace(/[[\]]/g, '')))
    expect(sayId('あ')).not.toBe(sayId('あ', 'b'))
  })
})

it('content keeps to its format (node tools/check_study.mjs lists every problem)', () => {
  expect(checkStudy().slice(0, 10)).toEqual([])
})

it('reads damaged progress without losing the rest', () => {
  const s = parseStudy({ level: 'n9', exam: 'soon', done: { a: 300, b: 'x' }, cards: { 'n5|家|いえ:read': { box: 9, due: 3 }, 'あ:read': { box: 1, due: 1 } }, ruby: 0 })
  expect(s).toMatchObject({ level: null, exam: null, done: { a: 100, b: 0 }, cards: { 'n5|家|いえ:read': { box: 6, due: 3 } }, ruby: true })
  expect(Object.keys(s.cards)).toHaveLength(1)
})
