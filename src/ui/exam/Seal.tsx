/** Outlines in a 100 by 100 box, taken in turn, so that a page of the book is told apart at a glance. */
const PLUM = 'M29 23A22 22 0 0 1 71 23A22 22 0 0 1 83 62A22 22 0 0 1 50 86A22 22 0 0 1 17 62A22 22 0 0 1 29 23z'
const SHAPES = [
  <path d="M13 9Q50 6 88 10 94 11 92 18 95 50 91 86 90 93 83 91 50 95 16 92 8 92 9 84 6 48 8 15 8 9 13 9z" />,
  <ellipse cx="50" cy="50" rx="44" ry="43" />,
  <path d="M31 7Q50 5 69 7L93 31Q95 50 93 69L69 93Q50 95 31 93L7 69Q5 50 7 31z" />,
  <path d={PLUM} />,
]
/** Where the ink did not take. */
const SPECKS = [
  [22, 20, 1.6],
  [79, 30, 1.2],
  [30, 82, 1.9],
  [72, 78, 1.1],
  [17, 58, 1],
]

/** The stamp of a unit: a faint outline before, red lines once begun, and pressed down in full when the unit is done. */
export const Seal = ({ ch, n, state }: { ch: string; n: number; state: 'none' | 'part' | 'done' }) => (
  <svg viewBox="0 0 100 100" className={`seal seal-${state}`} aria-hidden="true">
    <g className="seal-edge">{SHAPES[n % SHAPES.length]}</g>
    <text x="50" y="68" textAnchor="middle" className="kana" fontSize="52">
      {ch}
    </text>
    {state === 'done' && SPECKS.map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} className="seal-speck" />)}
  </svg>
)
