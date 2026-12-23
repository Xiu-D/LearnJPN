import { describe, expect, it } from 'vitest'
import { loudness } from '../src/lib/recorder'
import { isOpen, parse, type State } from '../src/lib/store'
import { UNITS } from '../src/data/course'

describe('saved data', () => {
  it('survives a round trip and drops damaged parts', () => {
    const s = parse(JSON.stringify({ v: 1, done: { 'h-a': 2, x: 'no' }, cards: { 'あ:read': { box: 3, due: 9 }, bad: 5, 'い:write': { box: 99, due: 1 }, 'が:read': { box: 1, due: 1 } }, voice: 'app' }))!
    expect(s.done).toEqual({ 'h-a': 2 })
    expect(s.cards).toEqual({ 'あ:read': { box: 3, due: 9 }, 'い:write': { box: 6, due: 1 } })
    expect(s.voice).toBe('app')
    expect(parse(JSON.stringify(s))).toEqual(s)
  })
  it('refuses foreign files', () => {
    for (const t of [null, '', '{', '[]', '{"v":2}', 'null']) expect(parse(t)).toBeNull()
  })
  it('opens a row after the previous one was met and written', () => {
    const at = (n: number) => ({ ...parse('{"v":1}')!, done: { 'h-a': n } }) as State
    expect([0, 1, 2, 3].map((n) => isOpen(at(n), UNITS[1]!))).toEqual([false, false, true, true])
  })
})

describe('recording', () => {
  it('trims silence and scales to the peak', () => {
    const x = new Float32Array(16000)
    for (let i = 4000; i < 8000; i++) x[i] = 0.3 * Math.sin(i)
    const r = loudness(x, 16000, 10)
    expect(r.from).toBeCloseTo(0.25, 1)
    expect(r.to).toBeCloseTo(0.5, 1)
    expect(Math.min(...r.bars)).toBeGreaterThan(0.8)
    expect(loudness(new Float32Array(16000), 16000, 10).bars).toEqual([])
  })
})
