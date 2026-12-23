/** Judges one handwritten stroke at a time against the reference strokes, on KanjiVG's 109 x 109 grid. */

export type Pt = readonly [number, number]
export type Level = 0 | 1 | 2
export type Verdict = { ok: true } | { ok: false; why: 'short' | 'reversed' | 'order' | 'shape' | 'place' | 'big'; expected?: number }

export const GRID = 109
const N = 24
/** How far off the stroke may be on average: tracing, with a starting dot, from memory. */
const TOLERANCE = [13, 17, 21] as const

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

function compare(drawn: Pt[], ref: Pt[]) {
  const a = resample(smooth(drawn))
  const b = resample(ref)
  const [ca, cb] = [centre(a), centre(b)]
  let place = 0
  let shape = 0
  let along = 0
  const STEP = 4
  for (let i = 0; i < N; i++) {
    const [p, q] = [a[i]!, b[i]!]
    place += dist(p, q)
    shape += Math.hypot(p[0] - ca[0] - q[0] + cb[0], p[1] - ca[1] - q[1] + cb[1])
    if (i >= STEP) {
      const u: Pt = [p[0] - a[i - STEP]![0], p[1] - a[i - STEP]![1]]
      const v: Pt = [q[0] - b[i - STEP]![0], q[1] - b[i - STEP]![1]]
      along += (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1)
    }
  }
  return { place: place / N, shape: shape / N, along: along / (N - STEP), ratio: pathLength(a) / pathLength(ref), extra: pathLength(a) - pathLength(ref) }
}

/** Mean distance once both strokes are centred. Ordinary handwriting stays below; る written for そ does not. */
const SHAPE = 10.6
const ALONG = 0.7
/** Dots such as those of が are a few millimetres long; a finger easily makes one twice that. */
const SLACK = 14
/** How much a small ゃ may outgrow its model. や is a quarter larger, and someone filling the box goes further. */
const TOO_BIG = 1.45
const fits = (c: ReturnType<typeof compare>, tol: number) => c.place < tol && c.shape < SHAPE && c.along > ALONG && c.ratio > 0.5 && (c.ratio < 1.75 || c.extra < SLACK)

/** The circle of ぱ: where it starts and which way it turns makes no difference to the reader. */
const isRing = (p: Pt[]) => dist(p[0]!, p.at(-1)!) < 4 && pathLength(p) < 60
const isRound = (drawn: Pt[], ref: Pt[], tol: number) => {
  const a = resample(smooth(drawn))
  const [c, r] = [centre(a), pathLength(ref) / (2 * Math.PI)]
  const away = a.map((p) => dist(p, c))
  return dist(c, centre(ref)) < tol && dist(a[0]!, a.at(-1)!) < r * 1.5 && Math.min(...away) > r * 0.35 && Math.max(...away) < r * 2.4
}

/** `small`: the letter is a small ゃ, ゅ or ょ, so its size matters. */
export function judge(drawn: Pt[], refs: Pt[][], index: number, level: Level, small = false): Verdict {
  const tol = TOLERANCE[level]
  const ref = refs[index]!
  if (drawn.length < 2 || pathLength(drawn) < Math.min(6, pathLength(ref) * 0.4)) return { ok: false, why: 'short' }
  if (isRing(ref)) return isRound(drawn, ref, tol) ? { ok: true } : { ok: false, why: 'shape' }
  const c = compare(drawn, ref)
  if (small && c.ratio > TOO_BIG && c.along > ALONG) return { ok: false, why: 'big' }
  if (fits(c, tol)) return { ok: true }
  if (fits(compare([...drawn].reverse(), ref), tol)) return { ok: false, why: 'reversed' }
  const later = refs.findIndex((r, i) => i > index && fits(compare(drawn, r), tol))
  if (later > 0) return { ok: false, why: 'order', expected: index + 1 }
  return { ok: false, why: c.shape < SHAPE && c.along > ALONG ? 'place' : 'shape' }
}
