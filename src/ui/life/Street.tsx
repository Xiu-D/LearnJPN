import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { lifeProgress } from '../../lib/study/life'
import type { Study } from '../../lib/study/state'
import type { Scene } from '../../lib/study/types'
import { Fox } from '../Fox'
import { GateShape } from '../shrine'
import { Shop, Stall } from './Shop'

/** The street in front of the shrine: shops on both sides, from the stall at its start up to the first gate of the mountain. */
const W = 390
const STEP = 104
const TOP = 330
const placeOf = (i: number, n: number) => ({ x: Math.abs(i % 2) ? 302 : 88, y: TOP + 178 + (n - 1 - i) * STEP })
const heightOf = (n: number) => TOP + 178 + (n - 1) * STEP + 196
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

const CEDAR = 'M0-54C5-40 13-22 11-8 5-3-5-3-11-8-13-22-5-40 0-54zM-2.500-6h5V4h-5z'
const Ground = memo(({ n, lit }: { n: number; lit: string }) => {
  const h = heightOf(n)
  const full = new Set(lit.split(','))
  return (
    <>
      <circle cx="302" cy="76" r="26" className="sun" />
      <g className="stars">
        {[[30, 40], [74, 92], [128, 26], [176, 70], [226, 34], [262, 118], [352, 40], [368, 130], [14, 128]].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={i % 3 ? 1.1 : 1.9} />
        ))}
      </g>
      <path d="M-700 330V260Q20 220 92 132q24-26 46-26 28 0 60 44 60 82 200 116h700v64z" className="hill-5" />
      <g className="mist">
        <rect x="-700" y="226" width="790" height="13" rx="6.500" />
        <rect x="292" y="206" width="800" height="13" rx="6.500" />
      </g>
      <path d="M-700 420V300Q60 220 150 236t240 50h700v140z" className="hill-3" />
      <path d={`M-700 ${h + 900}V322Q-60 300 80 304t310 8h710V${h + 900}z`} className="hill-1" />
      {[[22, 318, 1.1], [58, 312, 0.85], [94, 310, 1], [282, 312, 0.9], [318, 316, 1.15], [360, 316, 0.95]].map(([x, y, k]) => (
        <path key={x} d={CEDAR} className="cedar" transform={`translate(${x} ${y}) scale(${k})`} />
      ))}
      <path d={`M188 322h14l24 60v${h}h-62V382z`} className="lf-road" />
      {/* Two more stretches lead past the stall. */}
      {Array.from({ length: n + 2 }, (_, j) => {
        const i = j - 2
        const { x, y } = placeOf(i, n)
        return (
          <g key={i} className={full.has(String(i)) ? 'lf-way lf-way-lit' : 'lf-way'}>
            {i > -2 && <path d={`M${x} ${y + 2}H195`} className="lf-porch" />}
            <path d={`M164 ${y - 34}h62v${STEP - 12}h-62z`} className="lf-slab" />
            <path d={`M164 ${y - 12}h62M164 ${y + 14}h62M164 ${y + 40}h62M186 ${y - 34}v22M206 ${y - 12}v26M182 ${y + 14}v26`} className="lf-joint" />
          </g>
        )
      })}
      <g transform="translate(135 212)">
        <GateShape crest="山" color="#c8361d" on="#fff" />
      </g>
      {Array.from({ length: Math.ceil(n / 4) }, (_, i) => {
        const { x, y } = placeOf(i * 4 + (i % 2), n)
        const side = x < 195 ? 1 : -1
        return i % 2 ? (
          // A stone lantern
          <path key={i} transform={`translate(${195 + side * 46} ${y - 52})`} d="M-9 0h18v-5H4v-20h6v-4H6v-11h6L0-51-12-40h6v11h-4v4h6v20h-5z" className="lf-stone" />
        ) : (
          // A pillar box
          <g key={i} transform={`translate(${195 + side * 46} ${y - 50})`}>
            <path d="M-9 0h18v-7H-9zM-7.500-7h15v-28h-15zM-10-35Q0-46 10-35z" className="gate-red" />
            <path d="M-5-30H5v3H-5z" className="gate-roof" />
          </g>
        )
      })}
    </>
  )
})

const spot = (x: number, y: number, h: number) => ({ left: `${(x / W) * 100}%`, top: `${(y / h) * 100}%` })
/** Where the street was last left. */
let left: number | null = null

export function Street({ scenes, study, next, onOpen }: { scenes: Scene[]; study: Study; next: Scene; onOpen: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [away, setAway] = useState(false)
  const n = scenes.length
  const h = heightOf(n)
  const at = placeOf(scenes.indexOf(next), n)
  const lit = useMemo(() => scenes.map((s) => lifeProgress(study, s).lit), [scenes, study])
  const fox = () => {
    const el = box.current!
    return (at.y / h) * el.querySelector('.lf-map')!.clientHeight
  }
  const go = (way: ScrollBehavior) => box.current!.scrollTo({ top: fox() - box.current!.clientHeight * 0.62, behavior: calm() ? 'instant' : way })
  const look = () => {
    const el = box.current!
    left = el.scrollTop
    const y = fox() - el.scrollTop
    setAway(y < 30 || y > el.clientHeight + 40)
  }
  useLayoutEffect(() => {
    if (left === null) go('instant')
    else box.current!.scrollTop = left
    look()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="climb">
      <div className="screen mountain" ref={box} onScroll={look}>
        <div className="map lf-map">
          <svg viewBox={`0 0 ${W} ${h}`} aria-hidden="true">
            <Ground n={n} lit={lit.flatMap((l, i) => (l.every(Boolean) ? [i] : [])).join()} />
          </svg>
          <ul>
            {scenes.map((s, i) => {
              const { x, y } = placeOf(i, n)
              const count = lit[i]!.filter(Boolean).length
              return (
                <li key={s.id} style={spot(x, y, h)}>
                  <button data-shop={s.id} aria-label={`${s.title}，亮了 ${count} 盞燈，共五盞`} onClick={() => onOpen(s.id)}>
                    <Shop scene={s} lit={lit[i]!} />
                    <span className="lf-name">{s.title}</span>
                  </button>
                </li>
              )
            })}
            <li style={spot(302, h - 80, h)}>
              <button data-shop="numbers" onClick={() => onOpen('numbers')}>
                <Stall />
                <span className="lf-name">聽數字</span>
              </button>
            </li>
          </ul>
          <div className="walker lf-walker" style={spot(195, at.y + 12, h)}>
            <Fox />
          </div>
        </div>
      </div>
      {away && (
        <button className="round find-fox" aria-label="回到小狐狸" onClick={() => go('smooth')}>
          <Fox face />
        </button>
      )}
    </div>
  )
}
