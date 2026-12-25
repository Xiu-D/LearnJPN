import { Fragment, useEffect, useRef } from 'react'
import { GAP } from '../../../lib/study/mock'
import { phrases, type Phrase } from '../../../lib/study/phrases'
import { pieces } from '../../../lib/study/ruby'
import { useStudy } from '../../../lib/study/store'

/** Where readings may stand: everywhere, not over the part in [ ], or nowhere. The learner can turn them all off. */
export type Readings = 'all' | 'rest' | 'none'

/** Japanese text. ＿ and ★ become gaps, which `slot` can fill. */
export function Jp({ text, readings = 'all', slot }: { text: string; readings?: Readings; slot?: (n: number, star: boolean) => React.ReactNode }) {
  const { ruby } = useStudy()
  let slots = 0
  const piece = (p: Phrase, i: number) => (
    <Fragment key={i}>
      {p.open && <wbr />}
      {bare(p, i)}
    </Fragment>
  )
  const bare = (p: Phrase, i: number) => {
    if (GAP.test(p.text))
      return (
        <span key={i} className="mk-num">
          {p.text.slice(1, -1)}
        </span>
      )
    if (p.read) {
      if (!ruby || readings === 'none' || (readings === 'rest' && p.mark)) return p.text
      return (
        <ruby key={i}>
          {p.text}
          <rt>{p.read}</rt>
        </ruby>
      )
    }
    return p.text.split(slot ? /([＿★])/ : /(＿)/).map((t, j) => {
      if (t !== '＿' && !(slot && t === '★')) return t
      return <span key={`${i}-${j}`}>{slot ? slot(slots++, t === '★') : <span className="mk-gap" role="img" aria-label="空格" />}</span>
    })
  }
  // The marked part is underlined as one.
  const runs: { mark: boolean; list: Phrase[] }[] = []
  for (const p of phrases(pieces(text))) (runs.at(-1)?.mark === p.mark ? runs.at(-1)! : (runs.push({ mark: p.mark, list: [] }), runs.at(-1)!)).list.push(p)
  return (
    <span lang="ja" className="kana mk-jp">
      {runs.map((r, i) => (r.mark ? <mark key={i}>{r.list.map(piece)}</mark> : <span key={i}>{r.list.map(piece)}</span>))}
    </span>
  )
}

/** Chinese text, in which quoted Japanese may bring its readings. */
export function Zh({ text }: { text: string }) {
  const { ruby } = useStudy()
  return pieces(text).map((p, i) =>
    p.read ? (
      <ruby key={i} lang="ja">
        {p.text}
        {ruby && <rt>{p.read}</rt>}
      </ruby>
    ) : (
      p.text
    ),
  )
}

/** A question that has to be answered first. The first button is the safe one. */
export function Ask({ title, children, stay, go, onStay, onGo, danger = true }: { title: string; children?: React.ReactNode; stay: string; go: string; onStay: () => void; onGo: () => void; danger?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog ref={ref} className="mk-ask" aria-label={title} onCancel={(e) => (e.preventDefault(), onStay())}>
      <h2>{title}</h2>
      {children}
      <button className="main" onClick={onStay}>
        {stay}
      </button>
      <button className={`quiet ${danger ? 'danger' : ''}`} onClick={onGo}>
        {go}
      </button>
    </dialog>
  )
}

/** One question's row on the answer sheet. */
export function Bubbles({ n, chosen, right }: { n: number; chosen?: number; right?: number }) {
  return (
    <span className="mk-bubbles" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <i key={i} className={`${chosen === i ? 'filled' : ''} ${right === i ? 'key' : ''}`}>
          {i + 1}
        </i>
      ))}
    </span>
  )
}
