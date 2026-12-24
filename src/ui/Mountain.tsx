import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { UNITS, type Kind, type Script, type Unit } from '../data/course'
import { isOpen, stagesDone, type State } from '../lib/store'
import { Fox } from './Fox'
import { Gate, GateShape } from './shrine'

/**
 * The home screen's map: one gate per row, climbing from the foot of a mountain. Where plain hiragana ends the path
 * splits, left to its dots and small letters, right to katakana and the summit. Rows that are complete turn the path
 * after them into a tunnel of small gates, so the mountain shows how far one has come.
 */
type P = [x: number, y: number]
const W = 390
const STEP = 150
const H = 1010 + 28 * STEP
const pathOf = (script: Script, ...kinds: Kind[]) => UNITS.filter((u) => u.script === script && kinds.includes(u.kind))
const trunk = pathOf('h', 'plain')
const west = pathOf('h', 'voiced', 'blend')
const east = pathOf('k', 'plain', 'voiced', 'blend')

const foot: P = [195, H + 40]
const trunkAt = trunk.map((_, i): P => [195 + 86 * Math.sin(i * 1.05 - 0.5), H - 190 - i * STEP])
const fork: P = [195, trunkAt.at(-1)![1] - 170]
const westAt = west.map((_, i): P => [92 + 20 * Math.sin(i * 1.4 + 2), fork[1] - 150 - i * STEP])
const lodge: P = [92, westAt.at(-1)![1] - 124]
const eastAt = east.map((_, i): P => (i < 10 ? [298 + 20 * Math.sin(i * 1.4 + 0.6), fork[1] - 190 - i * STEP] : [195 + 86 * Math.sin((i - 10) * 1.05 + 1.3), fork[1] - 190 - i * STEP]))
const summit: P = [195, eastAt.at(-1)![1] - 190]
const PLACE = new Map<string, P>([...trunk.map((u, i) => [u.id, trunkAt[i]!] as const), ...west.map((u, i) => [u.id, westAt[i]!] as const), ...east.map((u, i) => [u.id, eastAt[i]!] as const)])

/** A smooth line through all points of a path: one Bézier curve per step. */
interface Link {
  /** The row that has to be complete for the gates along this link to stand. */
  after?: string
  curve: [P, P, P, P]
}
function links(before: P, points: P[], after: P, ids: (string | undefined)[]): Link[] {
  const all = [before, ...points, after]
  return points.slice(1).map((to, i): Link => {
    const [p0, p1, p3] = [all[i]!, all[i + 1]!, all[i + 3]!]
    const bend = (a: P, b: P, k: number): P => [(b[0] - a[0]) * k, (b[1] - a[1]) * k]
    const [s, e] = [bend(p0, to, 0.19), bend(p1, p3, 0.19)]
    return { after: ids[i], curve: [p1, [p1[0] + s[0], p1[1] + s[1]], [to[0] - e[0], to[1] - e[1]], to] }
  })
}
const LINKS: Link[] = [
  ...links([195, H + 200], [foot, ...trunkAt, fork], [150, fork[1] - 100], [undefined, ...trunk.map((u) => u.id)]),
  ...links([195, fork[1] + 120], [fork, ...westAt, lodge], [92, lodge[1] - 100], [trunk.at(-1)!.id, ...west.map((u) => u.id)]),
  ...links([195, fork[1] + 120], [fork, ...eastAt, summit], [195, summit[1] - 100], [trunk.at(-1)!.id, ...east.map((u) => u.id)]),
]
const on = ([a, b, c, d]: Link['curve'], t: number): P => {
  const u = 1 - t
  const f = (i: 0 | 1) => u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i]
  return [f(0), f(1)]
}
const dOf = ({ curve: [a, b, c, d] }: Link) =>
  `M${[a, b, c, d]
    .map((p) => p.map((v) => v.toFixed(1)).join(' '))
    .join(' ')
    .replace(/^(\S+ \S+) /, '$1C')}`

/** The same mountain every time. */
function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const CEDAR = 'M0-54C5-40 13-22 11-8 5-3-5-3-11-8-13-22-5-40 0-54z'
const busy: P[] = LINKS.flatMap((l) => [0, 0.2, 0.4, 0.6, 0.8].map((t) => on(l.curve, t)))
const gates = [...PLACE.values()]
/** The fox waits beside a gate, on the side with more room. */
const besideOf = ([x, y]: P): P => [x + (x < 195 ? 68 : -68), y + 9]
const clear = (x: number, y: number) =>
  !busy.some(([a, b]) => Math.hypot(a - x, b - (y - 14)) < 36) &&
  !gates.some((g) => (Math.abs(g[0] - x) < 72 && y > g[1] - 112 && y - 50 < g[1] + 14) || Math.hypot(besideOf(g)[0] - x, besideOf(g)[1] - y) < 48)

const STARS = Array.from({ length: 70 }, ((roll) => (): P => [-300 + roll() * 990, roll() * 330])(dice(3)))

/** Hills from far to near, each with its trees, so nearer ones cover the feet of those behind. */
const RIDGES = (() => {
  const roll = dice(11)
  const out: { d: string; tone: number; trees: [x: number, y: number, k: number, kind: number][]; mist: [x: number, y: number, w: number][] }[] = []
  for (let y = 262, n = 0; y < H + 60; y += 150, n++) {
    const wave = (x: number) => y + 24 * Math.sin(x / 74 + n * 2.1) + 12 * Math.sin(x / 31 + n * 4.7)
    let d = `M-700 ${y + 420}`
    for (let x = -700; x <= 1100; x += 15) d += `L${x} ${wave(x).toFixed(1)}`
    const height = 1 - y / H
    const trees: [number, number, number, number][] = []
    for (let i = 0; i < 22; i++) {
      const x = -190 + roll() * 770
      const at = wave(x) + 8 + roll() * 120
      const k = 0.72 + roll() * 0.6
      const kind = roll() < 0.62 ? 0 : roll() < 0.78 ? 1 : 2
      if (clear(x, at) && !trees.some(([a, b]) => Math.hypot(a - x, (b - at) * 1.3) < 44)) trees.push([x, at, k, height > 0.72 && kind ? 0 : kind])
    }
    const side = n % 2 ? 1 : -1
    const long = 120 + roll() * 90
    out.push({
      d: `${d}L1100 ${y + 420}z`,
      tone: n % 2,
      trees: trees.sort((a, b) => a[1] - b[1]),
      // The bands of mist that painters of picture scrolls used to part one scene from the next.
      mist:
        n % 2 || height > 0.5
          ? [
              [side < 0 ? -700 : W - long, y + 128, 700 + long],
              [side < 0 ? -700 : W - long * 0.62, y + 142, 700 + long * 0.62],
            ]
          : [],
    })
  }
  return out
})()

const Sign = ({ at: [x, y], text, flip }: { at: P; text: string; flip?: boolean }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M-2.500-6h5v26h-5z" className="wood-dark" />
    <path d={flip ? 'M-40-28h72l10 12-10 12h-72z' : 'M40-28h-72l-10 12 10 12h72z'} className="wood" />
    <text x={flip ? -2 : 2} y="-11.200" textAnchor="middle" className="wood-text">
      {text}
    </text>
  </g>
)

const Scenery = memo(() => (
  <>
    <defs>
      <symbol id="tree-0" overflow="visible">
        <path d="M-2.500-6h5V4h-5z" className="trunk" />
        <path d={CEDAR} className="cedar" />
        <path d="M0-54C5-40 13-22 11-8 8-6 4-5 0-4.500z" className="cedar-shade" />
      </symbol>
      <symbol id="tree-1" overflow="visible">
        <path d="M-2-10h4V4h-4z" className="trunk" />
        <path d="M0-42c9 0 12 6 11 11 8 2 9 16-1 18-4 4-16 4-20 0-10-2-9-16-1-18-1-5 2-11 11-11z" className="bush" />
        <path d="M0-42c9 0 12 6 11 11 8 2 9 16-1 18-3 2.500-7 3.300-10 3 9-8 10-22 0-32z" className="cedar-shade" />
      </symbol>
      <symbol id="tree-2" overflow="visible">
        <path d="M-2-10h4V4h-4z" className="trunk" />
        <path d="M0-42c9 0 12 6 11 11 8 2 9 16-1 18-4 4-16 4-20 0-10-2-9-16-1-18-1-5 2-11 11-11z" className="maple" />
      </symbol>
    </defs>
    <circle cx={summit[0]} cy={summit[1] - 70} r="92" className="sun" />
    <g className="stars">
      {STARS.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i % 4 ? 1.1 : 2} />
      ))}
    </g>
    {RIDGES.map((r, i) => (
      <g key={i}>
        <path d={r.d} style={{ fill: `var(--hill-${Math.min(5, Math.floor((1 - i / (RIDGES.length - 1)) * 6))})` }} />
        {r.tone === 1 && <path d={r.d} className="hill-light" />}
        {r.trees.map(([x, y, k, kind], j) => (
          <use key={j} href={`#tree-${kind}`} transform={`translate(${x.toFixed(0)} ${y.toFixed(0)}) scale(${k.toFixed(2)})`} />
        ))}
        <g className="mist">
          {r.mist.map(([x, y, w], j) => (
            <rect key={j} x={x} y={y} width={w} height="15" rx="7.500" />
          ))}
        </g>
      </g>
    ))}
  </>
))

/** A small house to rest at: the end of the left path. */
const Lodge = ({ at: [x, y] }: { at: P }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M-34-34h68V0h-68z" className="house" />
    <path d="M-9-26H9V0H-9z" className="house-door" />
    <path d="M-28-26h13v14h-13zM15-26h13v14H15z" className="house-window" />
    <path d="M-50-30Q-30-40-24-60h48q6 20 26 30l-3 5h-94z" className="gate-roof" />
  </g>
)

const Ways = memo(({ lit }: { lit: string }) => {
  const full = new Set(lit.split(','))
  return (
    <>
      {LINKS.map((l, i) => (
        <path key={i} d={dOf(l)} className="way-edge" />
      ))}
      {LINKS.map((l, i) => (
        <g key={i} className={l.after === undefined || full.has(l.after) ? 'way-lit' : undefined}>
          <path d={dOf(l)} className="way" />
          <path d={dOf(l)} className="way-steps" />
        </g>
      ))}
      <Lodge at={lodge} />
      <g transform={`translate(${summit[0] - 81} ${summit[1] - 140}) scale(1.350)`}>
        <GateShape crest="頂" color="#ffd34d" on="#3a2600" lit={full.size === UNITS.length ? 3 : 0} />
      </g>
      {LINKS.map(
        (l, i) =>
          l.after !== undefined &&
          full.has(l.after) && (
            <g key={i} className="gate-red">
              {[0.78, 0.7, 0.62, 0.54, 0.46, 0.38, 0.3, 0.22, 0.14].map((t) => {
                const [x, y] = on(l.curve, t)
                return <use key={t} href="#small-gate" x={x} y={y} />
              })}
            </g>
          ),
      )}
      <Sign at={[trunkAt[0]![0] - 100, H - 116]} text="平假名" flip />
      <Sign at={[fork[0] - 76, fork[1] + 30]} text="濁音" />
      <Sign at={[fork[0] + 82, fork[1] + 30]} text="片假名" flip />
      <Sign at={[westAt[5]![0] + 88, westAt[5]![1] + 32]} text="拗音" />
      <Sign at={[eastAt[10]![0] - 128, eastAt[10]![1] - 46]} text="濁音" flip />
      <Sign at={[eastAt[15]![0] + (eastAt[15]![0] < 195 ? 120 : -120), eastAt[15]![1] + 24]} text="拗音" flip={eastAt[15]![0] > 195} />
    </>
  )
})

const spot = ([x, y]: P) => ({ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` })
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
/** Where the fox stood when the map was last open, so it can be seen walking on. */
let stood: Unit | null = null

export function Mountain({ s, unit, tails, onPick }: { s: State; unit: Unit; tails: number; onPick: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(stood ?? unit)
  const [away, setAway] = useState(false)
  /** On opening the map, long enough to see the place the fox leaves. */
  const pause = useRef(350)
  const lit = useMemo(
    () =>
      UNITS.filter((u) => stagesDone(s, u) === 3)
        .map((u) => u.id)
        .join(),
    [s],
  )
  const go = (u: Unit, way: ScrollBehavior) => {
    const el = box.current!
    // The gate stands a little below the middle: what lies ahead is above it.
    el.scrollTo({ top: (PLACE.get(u.id)![1] / H) * el.scrollHeight - el.clientHeight * 0.66, behavior: calm() ? 'instant' : way })
  }
  useLayoutEffect(() => go(stood ?? unit, 'instant'), []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (stood === null || stood === unit) return void (stood = unit)
    const t = setTimeout(() => {
      stood = unit
      setAt(unit)
      go(unit, 'smooth')
    }, pause.current)
    return () => clearTimeout(t)
  }, [unit])
  useEffect(() => void (pause.current = 0), [])
  const look = () => {
    const el = box.current!
    const y = (PLACE.get(unit.id)![1] / H) * el.scrollHeight - el.scrollTop
    setAway(y < 40 || y > el.clientHeight + 60)
  }
  return (
    <div className="climb">
      <div className="screen mountain" ref={box} onScroll={look}>
        <div className="map">
          <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
            <defs>
              <symbol id="small-gate" overflow="visible">
                <path d="M-14 0l1.600-23h4L-9.500 0zM14 0l-1.600-23h-4L9.500 0zM-16-20.500h32v3.200h-32z" />
                <path d="M-19-30q19 4.500 38 0l-1.500 6q-17.500 3.500-35 0z" />
                <path d="M-20-32.500q20 5 40 0l-1 4q-19 4-38 0zM-14 0l.3-4h4.400l-.2 4zM14 0l-.3-4H9.300l.2 4z" className="gate-roof" />
              </symbol>
            </defs>
            <Scenery />
            <Ways lit={lit} />
          </svg>
          <ul>
            {UNITS.map((u) => {
              const open = isOpen(s, u)
              const done = stagesDone(s, u)
              return (
                <li key={u.id} style={spot(PLACE.get(u.id)!)} className={done ? `lit-${done}` : undefined}>
                  <button aria-label={`${u.name}，${open ? `亮了 ${done} 盞燈` : '還沒開放'}`} aria-pressed={u === unit} disabled={!open} data-unit={u.id} onClick={() => onPick(u.id)}>
                    <Gate crest={u.kana[0]!.ch} color={u.color} on={u.on} lit={done} far={!open} />
                  </button>
                </li>
              )
            })}
          </ul>
          {[-54, 54].map((x) => (
            <span key={x} className="guard" style={spot([trunkAt[0]![0] + x + 14, H - 96])}>
              <Fox stone />
            </span>
          ))}
          <div className="walker" style={spot(besideOf(PLACE.get(at.id)!))}>
            <span key={at.id}>
              <Fox color={at.color} on={at.on} crest={at.kana[0]!.ch} tails={tails} />
            </span>
          </div>
        </div>
      </div>
      {away && (
        <button className="round find-fox" aria-label="回到小狐狸" onClick={() => go(unit, 'smooth')}>
          <Fox face />
        </button>
      )}
    </div>
  )
}

/** Scrolls the map to a gate without choosing it. */
export const showGate = (id: string) => document.querySelector(`[data-unit="${id}"]`)?.scrollIntoView({ block: 'center', behavior: calm() ? 'instant' : 'smooth' })
