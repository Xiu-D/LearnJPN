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

  it('rejects strokes written backwards', () => {
    const wrong: string[] = []
    for (const [ch, list] of Object.entries(refs))
      list.forEach((ref, i) => {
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
    for (const ch of [...KANA.keys(), 'ー']) expect(refs[ch]?.length, ch).toBeGreaterThan(0)
  })
})
