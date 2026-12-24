/** The pieces the app is built from: the gate of a row, its lanterns, and the fox's fire that lights them. */

const SEGMENTS = 'M7 21h26M5.500 28.500h29M7 36h26'

/** A paper lantern, drawn in a 40 by 56 box. */
export const LanternShape = ({ lit }: { lit: boolean }) => (
  <g className={lit ? 'lamp lamp-lit' : 'lamp'}>
    <path d="M20 0v9" className="lamp-cord" />
    <rect x="4" y="11" width="32" height="35" rx="14" className="lamp-paper" />
    {lit && <ellipse cx="20" cy="29" rx="9.500" ry="12" className="lamp-heart" />}
    <path d={SEGMENTS} className="lamp-rib" />
    <rect x="11" y="7" width="18" height="5.500" rx="1.500" className="lamp-cap" />
    <rect x="11" y="45" width="18" height="5.500" rx="1.500" className="lamp-cap" />
  </g>
)

export const Lantern = ({ lit }: { lit: boolean }) => (
  <span className={`lantern ${lit ? 'lantern-lit' : ''}`} aria-hidden="true">
    <svg viewBox="0 0 40 56">
      <LanternShape lit={lit} />
    </svg>
  </span>
)

const FLAME = 'M12.500 0c1 7 9 10 9 19.500a9.500 9.500 0 01-19 0C2.500 13 7.500 11.500 8 6.500c1.500 2 1.500 3.500 1.500 5C12 9 12.800 5 12.500 0z'
/** Foxfire, the flame Japanese foxes are said to breathe. */
export const FlameShape = () => (
  <>
    <path d={FLAME} className="fire" />
    <path d="M12 13.500c.5 3.500 4.500 4.500 4.500 9a4.500 4.500 0 01-9 0c0-3 3.500-4.500 4.500-9z" className="fire-heart" />
  </>
)
export const Flame = ({ style }: { style?: React.CSSProperties }) => (
  <svg viewBox="0 0 24 30" className="flame" style={style} aria-hidden="true">
    <FlameShape />
  </svg>
)

/** Sparks from a place that was just answered right. */
export const Burst = () => (
  <span className="burst" aria-hidden="true">
    {Array.from({ length: 10 }, (_, i) => (
      <i key={i} style={{ '--turn': `${i * 36 + 12}deg`, '--far': i % 2 ? '58px' : '78px' } as React.CSSProperties} />
    ))}
  </span>
)

/** Where a gate's three lanterns hang from its lower beam, and their size, in the gate's own units. */
const HUNG = { x: [43, 60, 77], size: 0.43 }
/** Larger, for the moment one is lit. */
export const HUNG_BIG = { x: [31, 60, 89], size: 0.62 }

interface GateProps {
  /** First kana of the row, on the plaque between the beams. */
  crest: string
  color: string
  on: string
  /** Lanterns lit, 0 to 3. */
  lit?: number
  /** Not reached yet: seen through mist, without lanterns. */
  far?: boolean
  /** Draws the lanterns large; `lighting` is the one being lit right now, if any. */
  big?: boolean
  lighting?: number
}

/** A torii for one row, in a 120 by 116 box with its feet at the bottom. */
export const GateShape = ({ crest, color, on, lit = 0, far, big, lighting }: GateProps) => {
  const hung = big ? HUNG_BIG : HUNG
  return (
    <g className={far ? 'gate gate-far' : 'gate'}>
      <path d="M27.500 24h10l-3 91h-13zM92.500 24h-10l3 91h13z" className="gate-red" />
      <path d="M22.200 101h12.800l-.4 14H21.500zM97.800 101H85l.4 14h13.100z" className="gate-roof" />
      <path d="M10 41h100v9.500H10z" className="gate-red" />
      <path d="M2.500 12Q60 25 117.500 12L113 24.500Q60 33 7 24.500z" className="gate-red" />
      <path d="M7 24.500Q60 33 113 24.500l-1 3Q60 36 8 27.500z" className="gate-shade" />
      <path d="M0 2.500Q60 17 120 2.500l-2.800 10.500Q60 26 2.800 13z" className="gate-roof" />
      {!far &&
        hung.x.map((x, i) => (
          <g key={x} transform={`translate(${x - 20 * hung.size} ${big ? 50 : 56}) scale(${hung.size})`} className={lighting === i ? 'lighting' : undefined}>
            <LanternShape lit={i < lit} />
          </g>
        ))}
      <rect x={crest.length > 1 ? 34 : 40} y="19" width={crest.length > 1 ? 52 : 40} height="37" rx="6" className="gate-plaque" fill={far ? undefined : color} />
      <text x="60" y={crest.length > 1 ? 45.5 : 47.5} textAnchor="middle" className="kana" fontSize={crest.length > 1 ? 23 : 28} fill={far ? undefined : on}>
        {crest}
      </text>
    </g>
  )
}

export const Gate = (props: GateProps) => (
  <svg viewBox="0 0 120 116" className="gate-svg" aria-hidden="true">
    <GateShape {...props} />
  </svg>
)

/** The view behind a lesson: hills, cedars and a path of small gates. The row's colour tints the sky. */
export const View = ({ gates = true }: { gates?: boolean }) => (
  <svg viewBox="0 0 390 420" preserveAspectRatio="xMidYMax slice" className="view" aria-hidden="true">
    <g className="stars">
      {[
        [40, 60],
        [96, 24],
        [150, 92],
        [214, 40],
        [262, 108],
        [318, 22],
        [352, 84],
        [20, 140],
        [188, 150],
        [300, 160],
      ].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i % 3 ? 1.1 : 1.8} />
      ))}
    </g>
    <path d="M-10 236C40 196 86 214 128 184s76-22 112 6 74 6 160 40v200H-10z" className="hill-5" />
    <g className="mist">
      <rect x="-40" y="232" width="190" height="13" rx="6.500" />
      <rect x="-60" y="243" width="150" height="13" rx="6.500" />
      <rect x="262" y="214" width="190" height="13" rx="6.500" />
      <rect x="300" y="225" width="190" height="13" rx="6.500" />
    </g>
    <path d="M-10 292C50 246 110 262 176 276s120-46 224-18v170H-10z" className="hill-3" />
    <path d="M-10 336C60 292 130 318 200 322s120-34 200-14v130H-10z" className="hill-1" />
    <g>
      {[
        [22, 322, 1.2],
        [52, 316, 0.9],
        [330, 312, 1],
        [362, 310, 1.35],
        [300, 318, 0.75],
      ].map(([x, y, k]) => (
        <path key={x} d="M0-54C5-40 13-22 11-8 5-3-5-3-11-8-13-22-5-40 0-54zM-2.500-6h5V3h-5z" className="cedar" transform={`translate(${x} ${y}) scale(${k})`} />
      ))}
    </g>
    {gates && (
      <g className="gate-red">
        {[
          [122, 318, 0.55],
          [126, 326, 0.68],
          [133, 336, 0.84],
          [143, 348, 1.02],
          [156, 362, 1.24],
        ].map(([x, y, k]) => (
          <path
            key={x}
            d="M-13 0l1.500-19h-5v-3h5l.3-3.500q-4-.4-7.300-1.200v-3q15 3 37 0v3q-3.300.8-7.300 1.200l.3 3.500h5v3h-5L7 0H3.500L2.500-19h-11L-9.500 0z"
            transform={`translate(${x} ${y}) scale(${k})`}
          />
        ))}
      </g>
    )}
    <path d="M-10 376C80 346 150 372 230 366s120-18 170-6v70H-10z" className="hill-0" />
  </svg>
)
