/** Judges one handwritten stroke at a time against the reference strokes, on KanjiVG's 109 x 109 grid. */

export type Pt = readonly [number, number]
export type Level = 0 | 1 | 2
/** `off`: how far from the model the stroke was, for judging the next one. */
export type Verdict = { ok: true; off: Pt } | { ok: false; why: 'short' | 'reversed' | 'order' | 'shape' | 'place' | 'big'; expected?: number }

export const GRID = 109
const N = 24
/**
 * How far from its place a stroke may be: tracing, with a starting dot, from memory. A fingertip covers 15 of the 109,
 * and hides the dot it should start from, so this is generous: what counts is the shape, the direction and the order.
 */
const FIRST = [30, 34, 40] as const
/** The strokes after it, measured from where the letter turned out to be. From 26 on, the two lines of き can change places unnoticed. */
const NEXT = 22

export const unpack = (flat: number[]): Pt[] => Array.from({ length: flat.length / 2 }, (_, i) => [flat[2 * i]!, flat[2 * i + 1]!] as const)

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])
export const pathLength = (p: Pt[]) => p.reduce((s, q, i) => (i ? s + dist(p[i - 1]!, q) : 0), 0)

export function resample(p: Pt[], n = N): Pt[] {
  const total = pathLength(p)
  if (!total) return Array.from({ length: n }, () => p[0]!)
  const out: Pt[] = [p[0]!]
  let walked = 0
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1]!
    const b = p[i]!
    const d = dist(a, b)
    while (out.length < n - 1 && walked + d >= (total * out.length) / (n - 1)) {
      const t = ((total * out.length) / (n - 1) - walked) / d
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
    walked += d
  }
  while (out.length < n) out.push(p[p.length - 1]!)
  return out
}

/** Evens out finger jitter, which would otherwise dominate the direction and length of short strokes. */
function smooth(p: Pt[]): Pt[] {
  let q = resample(p, 48)
  for (let pass = 0; pass < 3; pass++)
    q = q.map((c, i) => {
      const w = Math.min(2, i, q.length - 1 - i)
      const near = q.slice(i - w, i + w + 1)
      return w ? centre(near) : c
    })
  return q
}

const centre = (p: Pt[]): Pt => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length]

const spread = (p: Pt[], c: Pt) => Math.sqrt(p.reduce((s, q) => s + (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2, 0) / p.length)

/**
 * Mean distance between two paths, walked together. One may run up to BAND points ahead: a loop of ぬ drawn a little
 * wider than the model puts everything after it out of step, and yet looks right.
 */
const BAND = 3
function apart(a: Pt[], b: Pt[]) {
  let row = b.map(() => Infinity)
  a.forEach((p, i) => {
    const now = b.map(() => Infinity)
    for (let j = Math.max(0, i - BAND); j <= Math.min(b.length - 1, i + BAND); j++) now[j] = dist(p, b[j]!) + (i || j ? Math.min(row[j]!, now[j - 1] ?? Infinity, row[j - 1] ?? Infinity) : 0)
    row = now
  })
  return row.at(-1)! / a.length
}

function compare(drawn: Pt[], ref: Pt[]) {
  const a = resample(smooth(drawn))
  const b = resample(ref)
  const [ca, cb] = [centre(a), centre(b)]
  // A letter written smaller or larger is still the same letter.
  const size = Math.min(1.5, Math.max(0.6, spread(a, ca) / (spread(b, cb) || 1)))
  const shape = apart(a.map((p) => [(p[0] - ca[0]) / size, (p[1] - ca[1]) / size]), b.map((q) => [q[0] - cb[0], q[1] - cb[1]]))
  let along = 0
  const STEP = 4
  for (let i = 0; i < N; i++) {
    const [p, q] = [a[i]!, b[i]!]
    if (i >= STEP) {
      const u: Pt = [p[0] - a[i - STEP]![0], p[1] - a[i - STEP]![1]]
      const v: Pt = [q[0] - b[i - STEP]![0], q[1] - b[i - STEP]![1]]
      along += (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1)
    }
  }
  const off: Pt = [ca[0] - cb[0], ca[1] - cb[1]]
  return { off, shape, along: along / (N - STEP), ratio: pathLength(a) / pathLength(ref), extra: pathLength(a) - pathLength(ref) }
}

/** Of every hundred strokes by a careless hand, 99 stay below 6. つ written for フ comes to 7.1, ひ for レ to 7.7. */
const SHAPE = 7
const ALONG = 0.7
/** Dots such as those of が are a few millimetres long; a finger easily makes one twice that. */
const SLACK = 14
/** How much a small ゃ may outgrow its model. や is a quarter larger, and someone filling the box goes further. */
const TOO_BIG = 1.45
const fits = (c: ReturnType<typeof compare>) => c.shape < SHAPE && c.along > ALONG && c.ratio > 0.4 && (c.ratio < 1.9 || c.extra < SLACK)

/** How far a stroke is from its place. The strokes before it were drawn `drift` away from the model and then moved onto it, so the learner may go by either, or by something in between. */
function away(off: Pt, drift: Pt) {
  const t = Math.min(1, Math.max(0, (off[0] * drift[0] + off[1] * drift[1]) / (drift[0] ** 2 + drift[1] ** 2 || 1)))
  return Math.hypot(off[0] - t * drift[0], off[1] - t * drift[1])
}

/** The circle of ぱ: where it starts and which way it turns makes no difference to the reader. */
const isRing = (p: Pt[]) => dist(p[0]!, p.at(-1)!) < 4 && pathLength(p) < 60
const isRound = (drawn: Pt[], ref: Pt[]) => {
  const a = resample(smooth(drawn))
  const [c, r] = [centre(a), pathLength(ref) / (2 * Math.PI)]
  const from = a.map((p) => dist(p, c))
  return dist(a[0]!, a.at(-1)!) < r * 1.5 && Math.min(...from) > r * 0.35 && Math.max(...from) < r * 2.4
}

/** The place of a later stroke is taken for a mix-up only when this much nearer: two lines of き are 17 apart. */
const NEARER = 9

/** `small`: the letter is a small ゃ, ゅ or ょ, so its size matters. `offs`: how far off the strokes before this one were. */
export function judge(drawn: Pt[], refs: Pt[][], index: number, level: Level, small = false, offs: readonly Pt[] = []): Verdict {
  const drift = offs.length ? centre([...offs]) : ([0, 0] as const)
  const reach = offs.length ? NEXT : FIRST[level]
  const ref = refs[index]!
  if (drawn.length < 2 || pathLength(drawn) < Math.min(6, pathLength(ref) * 0.4)) return { ok: false, why: 'short' }
  if (isRing(ref)) {
    if (!isRound(drawn, ref)) return { ok: false, why: 'shape' }
    const [c, m] = [centre(resample(drawn)), centre(ref)]
    const off: Pt = [c[0] - m[0], c[1] - m[1]]
    return away(off, drift) < reach ? { ok: true, off } : { ok: false, why: 'place' }
  }
  const c = compare(drawn, ref)
  if (small && c.ratio > TOO_BIG && c.along > ALONG) return { ok: false, why: 'big' }
  const here = fits(c) ? away(c.off, drift) : Infinity
  const mixed = refs.some((r, i) => {
    if (i <= index || isRing(r)) return false
    const d = compare(drawn, r)
    return fits(d) && away(d.off, drift) < Math.min(here - NEARER, reach / 2)
  })
  if (mixed) return { ok: false, why: 'order', expected: index + 1 }
  if (here < reach) return { ok: true, off: c.off }
  if (here < Infinity) return { ok: false, why: 'place' }
  return { ok: false, why: fits(compare([...drawn].reverse(), ref)) ? 'reversed' : 'shape' }
}
