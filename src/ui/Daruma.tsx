import { useId } from 'react'

export type Mouth = 'a' | 'i' | 'u' | 'e' | 'o' | 'n' | ''
export type Mood = 'still' | 'sing' | 'happy' | 'fall'

const MOUTHS: Record<Mouth, React.ReactNode> = {
  '': <path d="M88 133q12 8 24 0" className="d-line" />,
  a: <ellipse cx="100" cy="137" rx="14" ry="13" className="d-open" />,
  i: <rect x="81" y="131" width="38" height="8" rx="4" className="d-open" />,
  u: <ellipse cx="100" cy="135" rx="6" ry="5.5" className="d-open" />,
  e: <path d="M83 130h34q-3 14-17 14t-17-14z" className="d-open" />,
  o: <ellipse cx="100" cy="137" rx="9" ry="12" className="d-open" />,
  n: <path d="M90 135h20" className="d-line" />,
}

interface Props {
  color: string
  /** 0: blank, 1: one eye painted, 2: both eyes, 3: both eyes and the gold crest. */
  stage?: number
  crest?: string
  mouth?: Mouth
  mood?: Mood
  /** Not reached yet: bare papier-mâché. */
  bare?: boolean
  /** Paints this eye (or the crest) in with an animation. */
  painting?: number
  label?: string
}

/** The roly-poly wishing doll: an eye is painted when a goal is set, the other when it is reached. */
export function Daruma({ color, stage = 0, crest = '', mouth = '', mood = 'still', bare, painting, label }: Props) {
  const id = useId()
  const fresh = (n: number) => (painting === n ? 'd-paint' : undefined)
  return (
    <svg viewBox="0 0 200 208" className={`daruma is-${mood}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <defs>
        <clipPath id={id}>
          <path d={BODY} />
        </clipPath>
      </defs>
      <ellipse cx="104" cy="199" rx="66" ry="7" className="d-shadow" />
      <g className="d-body">
        <path d={BODY} fill={bare ? 'var(--bare)' : color} />
        <g clipPath={`url(#${id})`}>
          <path d="M150 0q48 90 6 150-40 52-140 46v20h190V0z" fill="#000" opacity={bare ? 0.06 : 0.15} />
          <path d="M36 60q14-34 46-44-18 20-30 52-14 6-16-8z" fill="#fff" opacity={bare ? 0.5 : 0.3} />
          {!bare && (
            <g fill="none" stroke="#ffd873" strokeWidth="5" strokeLinecap="round">
              <path d="M22 150q22-4 30 12t-6 26" />
              <path d="M178 150q-22-4-30 12t6 26" />
            </g>
          )}
        </g>
        <path d={FACE} fill={bare ? '#fff' : '#ffe9d6'} opacity={bare ? 0.55 : 1} />
        {!bare && (
          <>
            <g fill="none" stroke="#2a1a1a" strokeWidth="9" strokeLinecap="round">
              <path d="M50 76q14-20 38-9" />
              <path d="M150 76q-14-20-38-9" />
            </g>
            <g fill="none" stroke="#2a1a1a" strokeWidth="3.5" strokeLinecap="round">
              <path d="M50 124q10 6 22 4M52 135q9 4 18 1" />
              <path d="M150 124q-10 6-22 4M148 135q-9 4-18 1" />
            </g>
            <path d="M94 116q6 6 12 0" className="d-line" />
          </>
        )}
        <g fill="#fff" stroke={bare ? 'var(--line)' : '#2a1a1a'} strokeWidth="3.5">
          <circle cx="72" cy="98" r="17" />
          <circle cx="128" cy="98" r="17" />
        </g>
        {!bare && stage >= 1 && (
          <g className={fresh(1)}>
            <circle cx="74" cy="99" r="9.5" fill="#2a1a1a" />
            <circle cx="77" cy="95" r="3" fill="#fff" />
          </g>
        )}
        {!bare && stage >= 2 && (
          <g className={fresh(2)}>
            <circle cx="126" cy="99" r="9.5" fill="#2a1a1a" />
            <circle cx="129" cy="95" r="3" fill="#fff" />
          </g>
        )}
        {!bare && MOUTHS[mouth]}
        {crest && (
          <g className={fresh(3)}>
            {stage >= 3 && !bare && <circle cx="100" cy="174" r="19" fill="#ffd873" />}
            <text x="100" y="184" textAnchor="middle" className="kana" fontSize="28" fill={stage >= 3 && !bare ? '#4a2a00' : bare ? 'var(--soft)' : '#ffe08f'}>
              {crest}
            </text>
          </g>
        )}
      </g>
    </svg>
  )
}

const BODY = 'M100 8c46 0 84 40 86 100 1 52-36 90-86 90S13 160 14 108C16 48 54 8 100 8z'
const FACE = 'M100 60c14-14 58-12 62 26 3 34-22 66-62 66s-65-32-62-66c4-38 48-40 62-26z'
