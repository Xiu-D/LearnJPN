import { describe, expect, it } from 'vitest'
import strokes from '../src/data/strokes.gen.json'
import { judge, pathLength, resample, unpack, type Level, type Pt } from '../src/lib/stroke'
import { KANA } from '../src/data/course'

const refs = Object.fromEntries(Object.entries(strokes as Record<string, { p: number[] }[]>).map(([c, s]) => [c, s.map((x) => unpack(x.p))]))

/** A person's version of a stroke: shifted, slightly scaled and wobbly. */
function byHand(p: Pt[], seed: number, shift: number, wobble: number): Pt[] {
  const a = seed * 2.4
  const cx = p.reduce((s, q) => s + q[0], 0) / p.length
  const cy = p.reduce((s, q) => s + q[1], 0) / p.length
  const k = 1 + 0.12 * Math.sin(seed * 5.1)
  wobble *= Math.min(1, pathLength(p) / 30)
  return resample(p, 40).map(([x, y], i) => [
    cx + (x - cx) * k + shift * Math.cos(a) + wobble * Math.sin(i * 0.7 + seed),
    cy + (y - cy) * k + shift * Math.sin(a) + wobble * Math.cos(i * 0.9 + seed * 2),
  ])
}

const isCircle = (p: Pt[]) => Math.hypot(p[0]![0] - p.at(-1)![0], p[0]![1] - p.at(-1)![1]) < 4
const circle = (x: number, y: number, r: number, from: number, turn: number): Pt[] => Array.from({ length: 30 }, (_, i) => [x + r * Math.cos(from + (turn * i) / 29), y + r * Math.sin(from + (turn * i) / 29)])

describe('handwriting', () => {
  it.each([[0, 6, 1.2], [1, 9, 1.5], [2, 12, 2]] as [Level, number, number][])('accepts an ordinary hand at level %i', (level, shift, wobble) => {
    const failed: string[] = []
    let n = 0
    for (const [ch, list] of Object.entries(refs))
      list.forEach((ref, i) => {
        for (let seed = 1; seed <= 6; seed++) {
          n++
          const v = judge(byHand(ref, seed, shift, wobble), list, i, level)
          if (!v.ok) failed.push(`${ch}${i + 1}:${v.why}`)
        }
      })
    expect(failed.length / n, failed.join(' ')).toBeLessThan(0.01)
  })

  /** A whole letter by one hand; the first complaint, or nothing. */
  const letter = (ch: string, level: Level, hand: (p: Pt, stroke: number) => Pt, order = refs[ch]!.map((_, i) => i)) => {
    const offs: Pt[] = []
    for (const [n, i] of order.entries()) {
      const v = judge(refs[ch]![i]!.map((p) => hand(p, i)), refs[ch]!, n, level, false, offs)
      if (!v.ok) return `${ch}${n + 1}:${v.why}`
      offs.push(v.off)
    }
  }
  const all = (f: (ch: string) => string | undefined) => Object.keys(refs).map(f).filter((x) => x !== undefined)
  it('takes a letter written beside its place, or smaller or larger than the model', () => {
    for (const level of [0, 1, 2] as Level[]) {
      const [n, bad] = [Object.keys(refs).length * 8, [] as string[]]
      for (const turn of [0, 1, 2, 3, 4, 5, 6, 7]) bad.push(...all((ch) => letter(ch, level, ([x, y], i) => [x + 15 * Math.cos(turn * 0.785) + Math.sin(i * 4), y + 15 * Math.sin(turn * 0.785) + Math.cos(i * 7)])))
      expect(bad.length / n, bad.join(' ')).toBeLessThan(0.015)
      expect(all((ch) => letter(ch, level, ([x, y]) => [54 + (x - 54) * 1.25, 54 + (y - 54) * 1.25]))).toEqual([])
      expect(all((ch) => letter(ch, level, ([x, y]) => [54 + (x - 54) * 0.7, 54 + (y - 54) * 0.7])).length).toBeLessThan(8)
    }
  })
  it('still wants every stroke in its place among the others', () => {
    // The lower line of き first, and the last stroke of た where the third belongs.
    expect(letter('き', 1, (p) => p, [1, 0, 2, 3])).toBe('き1:order')
    expect(letter('た', 1, (p) => p, [0, 1, 3, 2])).toBe('た3:order')
    // One stroke of い on the far side of the box.
    expect(letter('い', 2, ([x, y], i) => [i ? x - 52 : x, y])).toBe('い2:place')
  })

  it('rejects strokes written backwards', () => {
    const wrong: string[] = []
    for (const [ch, list] of Object.entries(refs))
      list.forEach((ref, i) => {
        // The circle of ぱ may turn either way.
        if (isCircle(ref)) return
        const v = judge([...ref].reverse(), list, i, 2)
        if (v.ok || v.why !== 'reversed') wrong.push(`${ch}${i + 1}`)
      })
    expect(wrong).toEqual([])
  })

  it('spots a stroke written out of order', () => {
    expect(judge(refs['あ']![2]!, refs['あ']!, 0, 2)).toEqual({ ok: false, why: 'order', expected: 1 })
    expect(judge(refs['た']![1]!, refs['た']!, 0, 2)).toEqual({ ok: false, why: 'order', expected: 1 })
  })

  it('rejects dots, scribbles and the lookalike with the other direction', () => {
    expect(judge([[50, 50], [51, 51]], refs['く']!, 0, 2)).toMatchObject({ ok: false, why: 'short' })
    const scribble: Pt[] = Array.from({ length: 60 }, (_, i) => [54 + 30 * Math.cos(i), 54 + 30 * Math.sin(i * 1.3)])
    expect(judge(scribble, refs['し']!, 0, 2).ok).toBe(false)
    // シ sweeps up, ツ sweeps down.
    expect(judge(refs['ツ']![2]!, refs['シ']!, 2, 2).ok).toBe(false)
    expect(judge(refs['ソ']![1]!, refs['ン']!, 1, 2).ok).toBe(false)
  })

  it('does not take one single-stroke kana for another', () => {
    const single = Object.keys(refs).filter((c) => refs[c]!.length === 1 && c !== 'ー')
    const same = new Set(['へヘ', 'ヘへ', 'くノ', 'そて'])
    const wrong = single.flatMap((a) => single.filter((b) => a !== b && !same.has(a + b) && judge(refs[a]![0]!, refs[b]!, 0, 2).ok).map((b) => a + b))
    expect(wrong).toEqual([])
  })

  it('has strokes for every kana', () => {
    for (const ch of [...KANA.keys()].join('') + 'ー') expect(refs[ch]?.length, ch).toBeGreaterThan(0)
  })

  it('takes the circle of ぱ from any start and in either direction, but not a line or a big loop', () => {
    const list = refs['ぱ']!
    const ring = list.at(-1)!
    const [x, y] = [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length]
    for (const from of [0, 1.6, 3.1, 4.7]) for (const turn of [5.7, 6.4, -6]) for (const r of [5, 7, 11]) expect(judge(circle(x + 4, y - 3, r, from, turn), list, 3, 2).ok, `${from} ${turn} ${r}`).toBe(true)
    expect(judge([[x - 6, y], [x + 8, y + 6]], list, 3, 2).ok).toBe(false)
    expect(judge(circle(x, y, 22, 0, 6.2), list, 3, 2).ok).toBe(false)
    expect(judge(circle(x - 40, y + 30, 7, 0, 6.2), list, 3, 2).ok).toBe(false)
  })

  it('forgives the length of the dots of が', () => {
    const list = refs['が']!
    const dot = list[3]!
    const [a, b] = [dot[0]!, dot.at(-1)!]
    for (const k of [0.7, 1.5, 2]) expect(judge([a, [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]], list, 3, 1).ok, `${k}`).toBe(true)
  })

  it('asks for a smaller letter when ゃ fills the box', () => {
    const grown = (k: number) => refs['ゃ']![0]!.map(([x, y]): Pt => [54 + (x - 54) * k, 60 + (y - 60) * k])
    expect(judge(grown(1.1), refs['ゃ']!, 0, 2, true).ok).toBe(true)
    expect(judge(grown(1.6), refs['ゃ']!, 0, 2, true)).toMatchObject({ ok: false, why: 'big' })
  })
})
