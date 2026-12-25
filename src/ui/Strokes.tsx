import { useEffect, useMemo, useRef, useState } from 'react'
import strokeFile from '../data/strokes.gen.json'
import { enlarge, kanaOf } from '../data/course'
import { GRID, judge, unpack, type Level, type Pt, type Verdict } from '../lib/stroke'

const STROKES = strokeFile as Record<string, { d: string; p: number[] }[]>
const length = (p: number[]) => {
  let s = 0
  for (let i = 2; i < p.length; i += 2) s += Math.hypot(p[i]! - p[i - 2]!, p[i + 1]! - p[i - 1]!)
  return s
}

function Guides() {
  return (
    <g className="guides">
      <path d="M54.5 2v105M2 54.5h105" />
    </g>
  )
}

/** Draws the kana stroke by stroke, over the kanji it came from. Change `run` to play it again. */
export function StrokeAnim({ ch, origin, onto, run = 0 }: { ch: string; origin?: string; /** Starts from this kana, so only the dots are drawn. */ onto?: string; run?: number }) {
  let at = origin ? 1.1 : onto ? 0.6 : 0.2
  const ready = onto ? STROKES[onto]!.length : 0
  return (
    <svg viewBox={`0 0 ${GRID} ${GRID}`} className="strokes" key={`${ch}${run}`} role="img" aria-label={`${ch} 的筆順`}>
      <Guides />
      {origin && (
        <text x="54.5" y="87" textAnchor="middle" fontSize="92" className="kana origin">
          {origin}
        </text>
      )}
      {STROKES[ch]!.map((s, i) => {
        if (i < ready) return <path key={i} d={s.d} className="ink" />
        const time = 0.25 + length(s.p) / 130
        // Strokes that share a starting point (ワ, ロ) would print their numbers on top of each other.
        const crowded = STROKES[ch]!.slice(0, i).some((o) => Math.hypot(o.p[0]! - s.p[0]!, o.p[1]! - s.p[1]!) < 7)
        const style = { animationDuration: `${time}s`, animationDelay: `${at}s` }
        at += time + 0.2
        return (
          <g key={i}>
            <path d={s.d} pathLength={1} className={`ink drawn ${onto ? 'mark' : ''}`} style={style} />
            <text x={s.p[0]! + (crowded ? 3 : -7)} y={s.p[1]! - (crowded ? 6 : 3)} className="number" style={{ animationDelay: style.animationDelay }}>
              {i + 1}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

/** Two letters become one beat: the second shrinks and moves in, and the two sounds melt together. */
export function Blend({ ch, run = 0 }: { ch: string; run?: number }) {
  const k = kanaOf(ch)
  const small = ch[1]!
  return (
    <svg viewBox="0 0 200 200" className="blend" key={`${ch}${run}`} role="img" aria-label={`${k.from} 加 ${small}，變成 ${ch}`}>
      <text x="6" y="122" className="kana">
        {k.from}
      </text>
      <text x="98" y="122" className="kana blend-small">
        {small}
      </text>
      <text x="53" y="176" className="blend-part">
        {kanaOf(k.from!).romaji}
      </text>
      <text x="147" y="176" className="blend-part">
        {kanaOf(enlarge(small)).romaji}
      </text>
      <text x="100" y="178" className="blend-whole">
        {k.romaji}
      </text>
    </svg>
  )
}

const SAY: Record<Exclude<Verdict, { ok: true }>['why'], string> = {
  short: '再寫長一點',
  reversed: '方向反了，從圓點開始寫',
  order: '筆順不對，先寫圓點那一筆',
  shape: '形狀再像一點，看看示範',
  place: '位置偏了，從圓點開始寫',
  big: '再小一點，這是小字',
}

/** Where the second letter of きゃ stands, and the view (scale, x, y) while writing each letter and once both are done. */
const GAP = 92
const VIEWS = { first: [1, 0, 0], second: [0.8, -38, 14], both: [0.58, 2, 23] } as const

/**
 * Writing one kana. Accepted strokes snap to the model, so an early wobble does not spoil the rest.
 * For きゃ the page moves on to the small letter, keeping き in sight to compare sizes.
 */
export function WritePad({ ch, level, onDone }: { ch: string; level: Level; onDone: (ok: boolean) => void }) {
  const letters = useMemo(() => [...ch].map((c) => ({ strokes: STROKES[c]!, refs: STROKES[c]!.map((s) => unpack(s.p)) })), [ch])
  const [letter, setLetter] = useState(0)
  const { strokes, refs } = letters[letter]!
  const [at, setAt] = useState(0)
  const [misses, setMisses] = useState(0)
  const [total, setTotal] = useState(0)
  const [note, setNote] = useState('')
  const [shown, setShown] = useState(0)
  const svg = useRef<SVGSVGElement>(null)
  const line = useRef<SVGPolylineElement>(null)
  const points = useRef<Pt[]>([])
  const pointer = useRef<number | null>(null)
  /** How far off the accepted strokes of this letter were. */
  const offs = useRef<Pt[]>([])
  const done = at >= strokes.length
  const [scale, left, top] = VIEWS[letters.length === 1 ? 'first' : done ? 'both' : letter ? 'second' : 'first']
  const helped = shown > 0

  useEffect(() => {
    if (done) onDone(level === 0 || (!helped && total <= letters.length))
    // Only when the last stroke lands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done])

  const add = (e: React.PointerEvent) => {
    const box = svg.current!.getBoundingClientRect()
    const events = e.nativeEvent.getCoalescedEvents?.() ?? []
    for (const p of events.length ? events : [e.nativeEvent]) points.current.push([(((p.clientX - box.left) / box.width) * GRID - left) / scale - letter * GAP, (((p.clientY - box.top) / box.height) * GRID - top) / scale])
    line.current?.setAttribute('points', points.current.map((p) => p.map((v) => v.toFixed(1)).join()).join(' '))
  }
  const clear = () => {
    points.current = []
    pointer.current = null
    line.current?.setAttribute('points', '')
  }
  const up = (e: React.PointerEvent) => {
    if (pointer.current !== e.pointerId || done) return
    const verdict = judge(points.current, refs, at, level, letter > 0, offs.current)
    clear()
    if (verdict.ok) {
      offs.current.push(verdict.off)
      if (at + 1 === strokes.length && letter + 1 < letters.length) {
        offs.current = []
        setLetter(letter + 1)
        setAt(0)
      } else setAt(at + 1)
      setMisses(0)
      setNote('')
      return
    }
    setNote(SAY[verdict.why])
    if (verdict.why === 'short') return
    setMisses(misses + 1)
    // Well written, only elsewhere: the dot shows where, and it is no mistake.
    if (verdict.why === 'place') return
    setTotal(total + 1)
    // Two misses on one stroke: show it.
    if (misses >= 1) setShown(shown + 1)
  }
  const next = strokes[at]
  const dot = next && (level < 2 || misses > 0 || helped)

  return (
    <div className="write">
      <svg
        ref={svg}
        viewBox={`0 0 ${GRID} ${GRID}`}
        className={`pad ${done ? 'pad-done' : ''}`}
        role="img"
        aria-label={`手寫區：${kanaOf(ch).romaji}`}
        onPointerDown={(e) => {
          if (done || pointer.current !== null) return
          e.currentTarget.setPointerCapture(e.pointerId)
          pointer.current = e.pointerId
          add(e)
        }}
        onPointerMove={(e) => pointer.current === e.pointerId && add(e)}
        onPointerUp={up}
        onPointerCancel={clear}
      >
        <g className="page" style={{ transform: `translate(${left}px, ${top}px) scale(${scale})` }}>
          {letters.map((l, n) => {
            const written = n < letter ? l.strokes.length : n === letter ? at : 0
            return (
              <g key={n} transform={`translate(${n * GAP} 0)`} className={n === letter ? 'now' : ''}>
                {(letters.length === 1 || !done) && n === letter && <Guides />}
                {level === 0 && l.strokes.map((s, i) => i >= written && <path key={i} d={s.d} className="ink model" />)}
                {l.strokes.slice(0, written).map((s, i) => (
                  <path key={i} d={s.d} className="ink" />
                ))}
                {n === letter && (
                  <>
                    {next && shown > 0 && <path key={`h${at}-${shown}`} d={next.d} pathLength={1} className="ink hint" />}
                    {dot && (
                      <g key={`d${at}`} className="start">
                        <circle cx={next.p[0]} cy={next.p[1]} r="4.6" />
                        <text x={next.p[0]} y={next.p[1]! + 2.1} textAnchor="middle">
                          {at + 1}
                        </text>
                      </g>
                    )}
                    <polyline ref={line} className="ink live" />
                  </>
                )}
              </g>
            )
          })}
        </g>
      </svg>
      <div className="write-foot">
        <p aria-live="polite">{note || (done ? '寫好了' : `${letters.length === 1 ? '' : letter ? '後面的小字，' : '第一個字，'}第 ${at + 1} 筆，共 ${strokes.length} 筆`)}</p>
        <button className="quiet" disabled={done} onClick={() => setShown(shown + 1)}>
          示範這一筆
        </button>
      </div>
    </div>
  )
}
