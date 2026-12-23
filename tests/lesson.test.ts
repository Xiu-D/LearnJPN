import { describe, expect, it } from 'vitest'
import { UNITS, WORDS, soundOf, type Stage } from '../src/data/course'
import { buildLesson, buildReview, cardFor, options, REVIEW_SIZE, type Exercise } from '../src/lib/lesson'
import { cardId, dayNumber, grade, mastery, type Cards } from '../src/lib/srs'

function rngFrom(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}
const plans = UNITS.flatMap((u, i) => ([0, 1, 2] as Stage[]).flatMap((stage) => [1, 2, 3].map((seed) => ({ u, i, stage, ex: buildLesson(u, stage, {}, rngFrom(seed * 97 + i)) }))))
const learnt = (u: (typeof UNITS)[number], i: number) => new Set([...UNITS.slice(0, i + 1).filter((x) => x.script === u.script).flatMap((x) => x.kana.map((k) => k.ch)), 'ー'])

describe('course content', () => {
  it('spells every word with kana already taught', () => {
    UNITS.forEach((u, i) => {
      const known = learnt(u, i)
      for (const w of u.words) expect([...w.kana].filter((c) => !known.has(c)), w.kana).toEqual([])
    })
  })
  it('uses every kana of a row in its own words, except where Japanese has none', () => {
    const missing = UNITS.flatMap((u) => u.kana.map((k) => k.ch).filter((c) => !u.words.some((w) => w.kana.includes(c))))
    expect(missing.join('')).toBe('イウホヲ')
  })
  it('gives every word its own picture', () => {
    const pics = [...WORDS.values()].map((w) => w.pic)
    expect(pics.filter((p, i) => pics.indexOf(p) !== i)).toEqual([])
  })
  it('has 46 kana in each script', () => {
    for (const s of ['h', 'k']) expect(UNITS.filter((u) => u.script === s).flatMap((u) => u.kana)).toHaveLength(46)
  })
})

describe('lessons', () => {
  it('stay a few minutes long', () => {
    for (const p of plans) expect(p.ex.length, `${p.u.id} ${p.stage}`).toSatisfy((n: number) => n >= 10 && n <= 20)
  })
  it('never show a kana before it is taught', () => {
    for (const { u, i, ex } of plans) {
      const known = learnt(u, i)
      const shown = ex.flatMap((e) => (e.t === 'karuta' ? e.board : e.t === 'order' ? e.tiles : e.t === 'write' || e.t === 'meet' ? [e.ch] : e.t === 'choice' && !WORDS.has(e.answer) ? e.options : []))
      expect(shown.filter((c) => !known.has(c)), u.id).toEqual([])
    }
  })
  it('always offer the answer once, with no second right answer', () => {
    for (const { ex, u } of plans)
      for (const e of ex) {
        if (e.t === 'choice') {
          expect(e.options.filter((o) => o === e.answer)).toHaveLength(1)
          expect(new Set(e.options).size).toBe(e.options.length)
          expect(e.options.length, `${u.id} ${e.mode}`).toBeGreaterThanOrEqual(e.mode.includes('picture') ? 4 : 2)
          if (e.mode === 'sound-kana') expect(new Set(e.options.map(soundOf)).size).toBe(e.options.length)
        }
        if (e.t === 'karuta') {
          expect(new Set(e.board.map(soundOf)).size).toBe(e.board.length)
          expect(e.calls.every((c) => e.board.includes(c))).toBe(true)
        }
        if (e.t === 'order') {
          const left = [...e.tiles]
          for (const c of e.answer) expect(left.splice(left.indexOf(c), 1)).toEqual([c])
          expect(e.tiles.join('')).not.toBe(e.answer.join(''))
        }
      }
  })
  it('brings up words not practised yet first', () => {
    const u = UNITS[1]!
    const seen = Object.fromEntries(u.words.slice(0, 4).map((w) => [w.kana, 1]))
    const words = buildLesson(u, 2, seen, rngFrom(5)).filter((e): e is Extract<Exercise, { t: 'word' }> => e.t === 'word').map((e) => e.word)
    expect(words.sort()).toEqual(u.words.slice(4).map((w) => w.kana).sort())
  })
  it('puts lookalikes among the options', () => {
    expect(options('ぬ', ['め', 'の', 'ね', 'に', 'な', 'た', 'あ', 'い'], 4, rngFrom(3))).toContain('め')
    expect(options('お', ['を', 'あ', 'う'], 4, rngFrom(3))).not.toContain('を')
  })
})

describe('spelling', () => {
  it('never offers a tile that sounds like a kana in the word', () => {
    for (const u of UNITS.filter((x) => x.row === 'w'))
      for (let seed = 1; seed <= 200; seed++)
        for (const e of buildLesson(u, 2, {}, rngFrom(seed * 7919)))
          if (e.t === 'order') {
            const extra = [...e.tiles]
            for (const c of e.answer) extra.splice(extra.indexOf(c), 1)
            const sounds = e.answer.filter((c) => c !== 'ー').map(soundOf)
            expect(extra.filter((c) => sounds.includes(soundOf(c))), e.word).toEqual([])
          }
  })
})

describe('spaced repetition', () => {
  it('spreads right answers out and pulls mistakes back', () => {
    let c = grade(undefined, true, 100)
    expect(c).toEqual({ box: 1, due: 101 })
    expect(grade(c, true, 100)).toBe(c)
    c = grade(grade(c, true, 101), true, 103)
    expect(c).toEqual({ box: 3, due: 107 })
    expect(grade(c, false, 107)).toEqual({ box: 1, due: 107 })
  })
  it('reports what is remembered per skill', () => {
    const cards: Cards = { [cardId('あ', 'read')]: { box: 3, due: 1 }, [cardId('あ', 'listen')]: { box: 1, due: 1 } }
    expect(mastery(cards, 'あ')).toEqual({ read: true, listen: false, write: false })
    expect(mastery(cards, 'い')).toBeNull()
  })
  it('reviews only what is due, and only studied kana', () => {
    const cards: Cards = {}
    for (const ch of 'あいうえおかきくけこ') for (const s of ['read', 'listen'] as const) cards[cardId(ch, s)] = { box: 1, due: ch < 'か' ? 10 : 20 }
    const due = buildReview(cards, 10, rngFrom(1))
    expect(due).toHaveLength(10)
    expect(due.every((e) => 'あいうえお'.includes(cardFor(e)![0]!))).toBe(true)
    expect(buildReview(cards, 5, rngFrom(1))).toEqual([])
    expect(buildReview(cards, 5, rngFrom(1), true)).toHaveLength(REVIEW_SIZE)
  })
  it('still offers a choice when a single kana was studied', () => {
    const [e] = buildReview({ [cardId('い', 'read')]: { box: 0, due: 1 } }, 1, rngFrom(1))
    expect(e?.t === 'choice' && e.options.length).toBe(4)
  })
  it('counts days by the local calendar', () => {
    expect(dayNumber(new Date(2026, 11, 24, 0, 5)) - dayNumber(new Date(2026, 11, 23, 23, 55))).toBe(1)
  })
})
