export type Mouth = 'a' | 'i' | 'u' | 'e' | 'o' | 'n' | ''
export type Mood = 'still' | 'sing' | 'happy' | 'fall'

const DARK = '#3a2420'
const LINE = { fill: 'none', stroke: DARK, strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
const OPEN = { fill: '#9c2f2a', stroke: DARK, strokeWidth: 2 } as const
const MOUTHS: Record<Mouth, React.ReactNode> = {
  '': <path d="M100 119v3q-5 6-11 1M100 122q5 6 11 1" {...LINE} />,
  a: <path d="M88 121h24q0 16-12 16t-12-16z" {...OPEN} />,
  i: <rect x="86" y="121" width="28" height="7" rx="3.5" {...OPEN} />,
  u: <ellipse cx="100" cy="126" rx="4.5" ry="4.5" {...OPEN} />,
  e: <path d="M87 121h26q-3 10-13 10t-13-10z" {...OPEN} />,
  o: <ellipse cx="100" cy="129" rx="7" ry="8.5" {...OPEN} />,
  n: <path d="M92 124h16" {...LINE} />,
}
const EYES: Record<'open' | 'happy' | 'fall' | 'stone', React.ReactNode> = {
  open: [67, 133].map((x) => (
    <g key={x} className="f-eye">
      <ellipse cx={x} cy="94" rx="7.5" ry="9.2" fill={DARK} />
      <circle cx={x + 2.4} cy="90.5" r="2.7" fill="#fff" />
      <circle cx={x - 2.2} cy="97.5" r="1.4" fill="#fff" />
    </g>
  )),
  happy: <path d="M58 97q9-12 18 0M124 97q9-12 18 0" {...LINE} strokeWidth={4} />,
  fall: <path d="M60 88l13 6-13 6M140 88l-13 6 13 6" {...LINE} strokeWidth={4} />,
  stone: <path d="M58 97q9-7 18-3M142 97q-9-7-18-3" {...LINE} stroke="var(--stone-dark)" strokeWidth={4} />,
}
/** Angle and length of each tail, in the order they grow. */
const TAILS = [
  [76, 0.9],
  [-76, 0.9],
  [44, 1.1],
  [-44, 1.1],
  [14, 1.2],
  [-14, 1.2],
  [60, 1.04],
  [-60, 1.04],
  [29, 1.18],
] as const
const FUR = { coat: '#f08a35', tail: '#e67d2c', rim: '#c9641b', pale: '#fff6e8', dark: '#5a332a' }
const STONE = { coat: 'var(--stone)', tail: 'var(--stone)', rim: 'var(--stone-dark)', pale: 'var(--stone-pale)', dark: 'var(--stone-dark)' }
const GOLD = '#ffd34d'

interface Props {
  /** The bib, in the row's colour. */
  color?: string
  /** Text on the bib. */
  on?: string
  /** Stages finished, 0 to 3: one more tail each, and gold tips with a bell at the end. */
  stage?: number
  /** Tails, 1 to 9, for the fox that climbs the mountain. Nine turn gold. */
  tails?: number
  crest?: string
  mouth?: Mouth
  mood?: Mood
  /** A shrine's stone fox. */
  stone?: boolean
  /** This tail (0 for the first) grows in. */
  growing?: number
  /** Head only, for small places. */
  face?: boolean
  label?: string
}

/** The guide. Japanese stories give a fox another tail as it grows wiser, nine at most. */
export function Fox({ color = '#d63a24', on = '#fff', stage = 0, tails = stage + 1, crest = '', mouth = '', mood = 'still', stone, growing, face, label }: Props) {
  const c = stone ? STONE : FUR
  const gold = stage >= 3 || tails >= TAILS.length
  const tip = gold ? GOLD : c.pale
  const eyes = stone ? 'stone' : mood === 'happy' || mood === 'fall' ? mood : 'open'
  return (
    <svg viewBox={face ? '22 -2 156 152' : '-24 -8 248 220'} className={`fox is-${mood}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {!face && <ellipse cx="100" cy="201" rx="64" ry="7" className="f-shadow" opacity="0.14" />}
      <g className="f-body">
        {!face && (
          <>
            {TAILS.slice(0, tails)
              .map(([angle, long], i) => (
                <g key={i} transform={`translate(100 188) rotate(${angle}) scale(1 ${long})`}>
                  <g className={growing === i ? 'f-grow' : undefined}>
                    <path d={TAIL} fill={c.tail} stroke={c.rim} strokeWidth="1.8" />
                    <path d={TIP} fill={tip} />
                  </g>
                </g>
              ))
              .reverse()}
            <path d={BODY} fill={c.coat} />
            <path d="M100 150c18 0 26 18 26 34 0 10-10 14-26 14s-26-4-26-14c0-16 8-34 26-34z" fill={c.pale} />
            <ellipse cx="80" cy="195" rx="14" ry="7.5" fill={c.dark} />
            <ellipse cx="120" cy="195" rx="14" ry="7.5" fill={c.dark} />
            <path d="M64 139q36 15 72 0l5 14q-7 33-41 34-34-1-41-34z" fill={color} stroke={c.pale} strokeWidth="3" />
            <path d="M64 139q36 15 72 0l2.5 7q-38 15-77 0z" opacity="0.16" />
            <text x="100" y="179" textAnchor="middle" className="kana" fontSize={crest.length > 1 ? 22 : 26} fill={on}>
              {crest}
            </text>
          </>
        )}
        {[undefined, 'matrix(-1 0 0 1 200 0)'].map((side) => (
          <g key={side ?? ''} transform={side}>
            <g className="f-ear">
              <path d="M36 78C26 48 28 18 38 6q4-4 9-1C64 14 82 32 88 50z" fill={c.coat} />
              <path d="M45 62C40 44 41 28 45 20 56 27 67 38 72 50z" fill={c.dark} />
            </g>
          </g>
        ))}
        <path d={HEAD} fill={c.coat} />
        <path d="M29.5 97C48 80 82 88 100 108c18-20 52-28 70.5-11C166 126 132 143 100 143S34 126 29.5 97z" fill={c.pale} />
        <ellipse cx="80" cy="66" rx="5" ry="7" fill={c.pale} transform="rotate(14 80 66)" />
        <ellipse cx="120" cy="66" rx="5" ry="7" fill={c.pale} transform="rotate(-14 120 66)" />
        {EYES[eyes]}
        {!stone && (
          <g fill="#ff9d8f" opacity="0.6">
            <ellipse cx="49" cy="112" rx="9" ry="5.5" />
            <ellipse cx="151" cy="112" rx="9" ry="5.5" />
          </g>
        )}
        <path d="M94 111q6-3.5 12 0q-1 6-6 7q-5-1-6-7z" fill={stone ? c.dark : DARK} />
        {stone ? <path d="M100 119v3q-5 6-11 1M100 122q5 6 11 1" {...LINE} stroke={c.dark} /> : MOUTHS[mouth || (mood === 'happy' ? 'a' : '')]}
        {stage >= 3 && !face && (
          <g className={growing === 3 ? 'f-grow f-bell' : undefined}>
            <circle cx="100" cy="149" r="8" fill={GOLD} stroke="#b27a00" strokeWidth="1.5" />
            <path d="M100 150v6M93 148h14" stroke="#7a5200" strokeWidth="1.6" />
          </g>
        )}
      </g>
    </svg>
  )
}

const HEAD = 'M100 143C66 143 30 124 29 91 28 58 60 42 100 42s72 16 71 49c-1 33-37 52-71 52z'
const BODY = 'M100 128c30 0 45 28 45 52 0 16-16 20-45 20s-45-4-45-20c0-24 15-52 45-52z'
const TAIL = 'M0 4C-14-14-30-52-24-92-20-112-8-124 0-130 8-124 20-112 24-92 30-52 14-14 0 4z'
const TIP = 'M-24-92C-20-112-8-124 0-130 8-124 20-112 24-92q-6-6-12 1-6-8-12 1-6-9-12-1-6-7-12-1z'
