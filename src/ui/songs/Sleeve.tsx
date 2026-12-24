import type { Track } from '../../lib/songs'

/** Our own drawing for each song: one plain shape after a word in it. Never the artwork of a release. */
const ring = (n: number, draw: (angle: number, i: number) => React.ReactNode) => Array.from({ length: n }, (_, i) => draw((360 / n) * i, i))
const MOTIFS: Record<string, React.ReactNode> = {
  // Sunflower
  himawari: (
    <g transform="translate(52 50)">
      {ring(16, (a, i) => (
        <path key={i} d="M0-17C9-27 8-40 0-47-8-40-9-27 0-17z" transform={`rotate(${a})`} fill={i % 2 ? 'var(--on)' : '#fff'} opacity={i % 2 ? 0.9 : 1} />
      ))}
      <circle r="18" fill="var(--accent)" />
      {ring(8, (a, i) => (
        <circle key={i} cx="0" cy="-10" r="2" transform={`rotate(${a})`} fill="var(--field)" />
      ))}
      <circle r="2.4" fill="var(--field)" />
    </g>
  ),
  // Half a lemon
  lemon: (
    <g transform="translate(50 52) rotate(-18)">
      <circle r="42" fill="var(--accent)" />
      <circle r="37" fill="#fffce8" />
      {ring(8, (a, i) => (
        <path key={i} d="M0-7 9.5-28Q0-34-9.5-28z" transform={`rotate(${a})`} fill="var(--field)" stroke="var(--field)" strokeWidth="3" strokeLinejoin="round" />
      ))}
    </g>
  ),
  // Firework over water
  uchiage: (
    <g strokeLinecap="round" fill="none">
      <g transform="translate(54 38)">
        {ring(18, (a, i) => (
          <path key={i} d={i % 2 ? 'M0-9V-31' : 'M0-15V-24'} transform={`rotate(${a})`} stroke={i % 2 ? 'var(--on)' : 'var(--accent)'} strokeWidth="3.4" />
        ))}
        <circle r="3.4" fill="var(--accent)" />
      </g>
      <path d="M8 82h30M48 82h44M20 90h24M56 90h18M36 74h36" stroke="var(--on)" strokeWidth="2.6" opacity="0.55" />
    </g>
  ),
  // A pair of wings
  zankoku: (
    <g transform="translate(50 60)">
      {[1, -1].map((side) => (
        <g key={side} transform={`scale(${side} 1)`}>
          {[0, 1, 2, 3, 4].map((i) => (
            <path key={i} d="M3 0C6-20 26-40 46-38 40-18 22-2 3 0z" transform={`rotate(${i * 21 - 22}) scale(${1 - i * 0.13})`} fill={i % 2 ? 'var(--accent)' : 'var(--on)'} stroke="var(--field)" strokeWidth="2" />
          ))}
        </g>
      ))}
      <ellipse cy="-46" rx="13" ry="4.4" fill="none" stroke="var(--on)" strokeWidth="3.2" />
    </g>
  ),
  // A bird out of its cage
  bluebird: (
    <g>
      <path d="M12 92V56a22 22 0 0144 0v36M23 92V40M34 92V34M45 92V40M8 92h52" fill="none" stroke="#fff" strokeWidth="2.8" opacity="0.5" strokeLinecap="round" />
      <path d="M94 16 80 22C74 6 52 4 40 14c12 0 20 6 23 14-8 10-7 24 3 32 0-10 5-16 11-20 8-4 11-10 10-16z" fill="#fff" />
      <path d="M63 28C54 34 42 34 32 28 40 42 54 46 65 42z" fill="var(--accent)" />
      <circle cx="82" cy="20" r="1.8" fill="var(--field)" />
    </g>
  ),
  // Lotus
  gurenge: (
    <g transform="translate(50 74)">
      {[70, -70, 44, -44, 20, -20].map((a, i) => (
        <path key={a} d="M0 0C-17-16-15-42 0-60 15-42 17-16 0 0z" transform={`rotate(${a})`} fill={i < 2 ? 'var(--accent)' : '#fff'} stroke="var(--field)" strokeWidth="2.4" />
      ))}
      <path d="M0 0C-17-16-15-42 0-60 15-42 17-16 0 0z" fill="var(--accent)" stroke="var(--field)" strokeWidth="2.4" />
      <path d="M-40 9q20 9 40 0t40 0" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
    </g>
  ),
  // Someone running over the roofs under a moon
  yoru: (
    <g>
      <circle cx="54" cy="40" r="34" fill="var(--on)" />
      <circle cx="36" cy="28" r="5" fill="var(--field)" opacity="0.16" />
      <circle cx="76" cy="56" r="7" fill="var(--field)" opacity="0.16" />
      <path d="M0 84h22V74h20v8h22V72h18v8h18v24H0z" fill="var(--accent)" />
      <path d="M59 27 52 45M52 45l13 5-4 14M52 45 43 55l-13-3M59 28l8 10 10-5M59 28 46 32l-5 9" stroke="var(--field)" strokeWidth="5.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <circle cx="64" cy="18" r="5.8" fill="var(--field)" />
    </g>
  ),
  // The same comet three times: once for each 前
  zenzenzense: (
    <g>
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${-i * 22} ${i * 23})`} opacity={1 - i * 0.28}>
          <path d="M98 2 62 20q-9 5-6 13t13 5q5-1 8-6z" fill={i ? 'var(--accent)' : 'var(--on)'} />
          <circle cx="65" cy="29" r="5.4" fill="#fff" />
        </g>
      ))}
    </g>
  ),
  // Light between fingers
  ao: (
    <g>
      <circle cx="50" cy="40" r="26" fill="#fff" />
      {[14, 32, 50, 68].map((x, i) => (
        <rect key={x} x={x} y={[24, 10, 6, 16][i]} width="13" height="100" rx="6.5" fill="var(--on)" />
      ))}
      <path d="M86 62q12-10 13 2L88 100H74z" fill="var(--on)" />
    </g>
  ),
  // Leaves and their shadows
  silhouette: (
    <g>
      {[
        [30, 34, -30],
        [66, 56, 24],
        [30, 80, 62],
      ].map(([x, y, a], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${a})`}>
          <path d="M-24 6C-14-12 8-16 26-4 12 14-8 18-24 6z" transform="translate(5 7)" fill="var(--on)" />
          <path d="M-24 6C-14-12 8-16 26-4 12 14-8 18-24 6z" fill="var(--accent)" />
          <path d="M-30 9Q-2 4 18-2" fill="none" stroke="var(--on)" strokeWidth="2.2" strokeLinecap="round" />
        </g>
      ))}
    </g>
  ),
  // A monster with a flower
  kaiju: (
    <g>
      <path d="M22 44l7-14 9 9 8-15 10 13 11-10 3 17 12 2-3 14 12 9-9 9z" fill="var(--accent)" />
      <path d="M4 100V66c0-18 13-30 32-30 28 0 50 20 52 64z" fill="var(--on)" />
      <circle cx="24" cy="58" r="6" fill="#fff" />
      <circle cx="22.5" cy="58.5" r="2.8" fill="var(--on)" />
      <path d="M8 78q12 7 26 0" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M10 78 6 92" stroke="var(--field)" strokeWidth="2.6" strokeLinecap="round" />
      <g transform="translate(5 92)">
        {ring(5, (a, i) => (
          <circle key={i} cy="-6" r="4.4" transform={`rotate(${a})`} fill="#fff" />
        ))}
        <circle r="3.4" fill="var(--accent)" />
      </g>
    </g>
  ),
  // A knot coming undone
  unravel: (
    <g fill="none" strokeLinecap="round" strokeWidth="3.4">
      <path d="M2 76c22 6 34-6 30-24S10 34 18 20s34-6 30 14-28 26-18 42 38 2 34-18S38 30 52 18s34 6 28 26-32 20-26 36 26 8 46 4" stroke="var(--on)" />
      <path d="M14 48C30 30 52 66 68 48S58 12 40 28 40 78 60 66" stroke="var(--accent)" opacity="0.85" />
    </g>
  ),
  // The first star
  idol: (
    <g>
      <path d="M50 96 14 0h72z" fill="#fff" opacity="0.2" />
      <path d="M50 96 34 0h32z" fill="#fff" opacity="0.22" />
      <path d="M50 18l10 20.5 22.5 3-16.5 15.7 4 22.300L50 68.7 30 79.500l4-22.300L17.5 41.500l22.5-3z" fill="var(--accent)" stroke="var(--accent)" strokeWidth="6" strokeLinejoin="round" />
      <path d="M41 50q3-4 6 0M53 50q3-4 6 0M44 58q6 6 12 0" fill="none" stroke="var(--field)" strokeWidth="2.6" strokeLinecap="round" />
    </g>
  ),
}

export const lookOf = (t: Track) => ({ '--field': t.look.field, '--on': t.look.on, '--accent': t.look.accent }) as React.CSSProperties

/**
 * The obi: the paper band around Japanese records, with the title from top to bottom.
 * Set letter by letter, because the subset fonts have no vertical forms: only ー has to be turned.
 */
export function Obi({ track }: { track: Track }) {
  const latin = /^[\x20-\x7e]+$/.test(track.title)
  const n = latin ? track.title.length * 0.6 : track.title.length
  return (
    <span className="obi" style={{ '--n': n } as React.CSSProperties} aria-hidden="true">
      <span className={`kana ${latin ? 'obi-latin' : ''}`}>
        {latin
          ? track.title
          : [...track.title].map((c, i) => (
              <i key={i} className={c === 'ー' ? 'turned' : ''}>
                {c}
              </i>
            ))}
      </span>
    </span>
  )
}
export const Motif = ({ track }: { track: Track }) => (
  <svg viewBox="0 0 100 100" className="motif" aria-hidden="true">
    {MOTIFS[track.id]}
  </svg>
)
export const Sleeve = ({ track }: { track: Track }) => (
  <span className="sleeve" style={lookOf(track)}>
    <Obi track={track} />
    <Motif track={track} />
  </span>
)
