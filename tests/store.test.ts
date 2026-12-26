import { describe, expect, it } from 'vitest'
import { loudness } from '../src/lib/recorder'
import { fromBackup, isOpen, nextUnit, parse, tailsOf, type State } from '../src/lib/store'
import { UNITS } from '../src/data/course'
import { freshStudy } from '../src/lib/study/state'

describe('saved data', () => {
  it('survives a round trip and drops damaged parts', () => {
    const s = parse(JSON.stringify({ v: 1, done: { 'h-a': 2, x: 'no' }, cards: { 'あ:read': { box: 3, due: 9 }, bad: 5, 'い:write': { box: 99, due: 1 }, 'っ:read': { box: 1, due: 1 }, 'きゃ:read': { box: 1, due: 2 } }, voice: 'app' }))!
    expect(s.done).toEqual({ 'h-a': 2 })
    expect(s.cards).toEqual({ 'あ:read': { box: 3, due: 9 }, 'い:write': { box: 6, due: 1 }, 'きゃ:read': { box: 1, due: 2 } })
    expect(s.voice).toBe('app')
    expect(parse(JSON.stringify(s))).toEqual(s)
  })
  it('moves everyone to the new voice once, and keeps the phone voice for whoever picks it later', () => {
    const old = parse(JSON.stringify({ v: 1, done: { 'h-a': 3 }, voice: 'phone' }))!
    expect(old).toMatchObject({ done: { 'h-a': 3 }, voice: 'app', effects: true })
    expect(parse(JSON.stringify({ ...old, voice: 'phone' }))!.voice).toBe('phone')
    expect(parse(JSON.stringify({ ...old, voice: 'phone', effects: false }))).toMatchObject({ voice: 'phone', effects: false })
    expect(parse('{"v":1}')).toMatchObject({ voice: 'app', effects: true })
  })
  it('reads data from before there were songs, and drops damaged song progress', () => {
    expect(parse('{"v":1,"done":{"h-a":1}}')!.songs).toEqual({})
    const s = parse(JSON.stringify({ v: 1, songs: { lemon: { title: true, last: 3.4, best: -2, quiz: 900 }, idol: 7, ao: { title: 'yes', best: null } } }))!
    expect(s.songs).toEqual({ lemon: { title: true, last: 3, best: 0, quiz: 100 }, ao: { title: false, last: 0, best: 0, quiz: 0 } })
    expect(parse('{"v":1,"songs":[1,2]}')!.songs).toEqual({})
  })
  it('restores an old backup without losing what it does not know about', () => {
    const now = { ...parse('{"v":1}')!, done: { 'h-a': 3 }, songs: { lemon: { title: true, last: 1, best: 1, quiz: 0 } }, study: { ...freshStudy(), level: 'n4' as const } }
    expect(fromBackup('{"v":1,"done":{"h-ka":1}}', now)).toMatchObject({ done: { 'h-ka': 1 }, songs: now.songs, study: now.study })
    expect(fromBackup(JSON.stringify(parse('{"v":1}')), now)).toMatchObject({ done: {}, songs: {}, study: { level: null } })
    expect(fromBackup('[]', now)).toBeNull()
  })
  it('keeps stars, and drops what is none', () => {
    const s = parse(JSON.stringify({ v: 1, stars: { '詞|桜|さくら': 5, '字|学': 'x', constructor: 3, '句|': 1 }, remind: '07:05' }))!
    expect(s).toMatchObject({ stars: { '詞|桜|さくら': 5 }, remind: '07:05' })
    expect(Object.keys(s.stars)).toEqual(['詞|桜|さくら'])
    for (const remind of ['24:00', '7:05', 5, '20:00:00']) expect(parse(JSON.stringify({ v: 1, remind }))!.remind).toBeNull()
    // A backup from before there were stars takes none away, and the reminder stays as this phone has it.
    expect(fromBackup('{"v":1,"remind":"20:00"}', s)).toMatchObject({ stars: s.stars, remind: '07:05' })
    expect(fromBackup(JSON.stringify(parse('{"v":1}')), s)).toMatchObject({ stars: {}, remind: '07:05' })
  })
  it('refuses foreign files', () => {
    for (const t of [null, '', '{', '[]', '{"v":2}', 'null']) expect(parse(t)).toBeNull()
  })
  it('opens a row after the previous one was met and written', () => {
    const at = (n: number) => ({ ...parse('{"v":1}')!, done: { 'h-a': n } }) as State
    expect([0, 1, 2, 3].map((n) => isOpen(at(n), UNITS[1]!))).toEqual([false, false, true, true])
  })
})

describe('opening order', () => {
  const at = (done: Record<string, number>) => ({ ...parse('{"v":1}')!, done }) as State
  const open = (done: Record<string, number>) => UNITS.filter((u) => isOpen(at(done), u)).map((u) => u.id)
  const plain = Object.fromEntries(UNITS.filter((u) => u.script === 'h' && u.kind === 'plain').map((u) => [u.id, 3]))
  it('opens dots and katakana together after plain hiragana', () => {
    expect(open({ ...plain, 'h-w': 1 })).not.toContain('h-g')
    expect(open(plain)).toEqual([...Object.keys(plain), 'h-g', 'k-a'])
    expect(open({ ...plain, 'h-g': 2 })).toContain('h-z')
  })
  it('suggests the row begun, then the next one on the same path', () => {
    expect(nextUnit(at({})).id).toBe('h-a')
    expect(nextUnit(at(plain)).id).toBe('h-g')
    expect(nextUnit(at({ ...plain, 'k-a': 2 })).id).toBe('k-a')
    // Someone already in katakana is not sent back to hiragana.
    expect(nextUnit(at({ ...plain, 'k-a': 3 })).id).toBe('k-k')
    expect(nextUnit(at(Object.fromEntries(UNITS.map((u) => [u.id, 3])))).id).toBe('h-a')
  })
})

describe('tails', () => {
  it('grow with every five rows completed, to nine at the summit', () => {
    const tails = (rows: number, stages = 3) => tailsOf({ ...parse('{"v":1}')!, done: Object.fromEntries(UNITS.slice(0, rows).map((u) => [u.id, stages])) })
    expect([0, 4, 5, 10, UNITS.length].map((n) => tails(n))).toEqual([1, 1, 2, 3, 9])
    expect(tails(5, 2)).toBe(1)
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
