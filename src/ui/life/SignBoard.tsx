import type { SignLook } from '../../lib/study/life'
import { plain } from '../../lib/study/ruby'

/** A sign as it hangs in a shop or a station. No readings: outside there are none either. */
export function SignBoard({ jp, look }: { jp: string; look: SignLook }) {
  const text = plain(jp)
  const lines = text.includes('\n') ? text.split('\n') : [text]
  const longest = Math.max(...lines.map((l) => [...l].length))
  // Long notices are set in two or more lines by the browser.
  const n = Math.min(longest, longest > 8 ? Math.max(6, Math.ceil(longest / 2) + 1) : longest)
  return (
    <div className={`lf-board-${look} lf-seen`} style={{ '--n': Math.max(3, n) } as React.CSSProperties}>
      {look === 'stop' && (
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="16" />
          <path d="M9 9l22 22" />
        </svg>
      )}
      {look === 'care' && (
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <path d="M20 5l17 30H3z" />
          <path d="M20 15v10M20 29.500v.5" />
        </svg>
      )}
      <strong lang="ja">{lines.join('\n')}</strong>
    </div>
  )
}
