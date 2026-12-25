import { Fragment, useEffect, useRef, useState } from 'react'
import { sayLine, stopAll } from '../../lib/audio'
import { inkOn, type LineGrade } from '../../lib/study/life'
import { phrases } from '../../lib/study/phrases'
import { pieces, type Voice } from '../../lib/study/ruby'
import { setStudy, useStudy } from '../../lib/study/store'
import type { Scene } from '../../lib/study/types'
import { Icon, useSettling } from '../bits'
import type { Mood } from '../Fox'

export const lookOf = (color: string) => ({ '--field': color, '--on': inkOn(color) }) as React.CSSProperties

const Pieces = ({ text, ruby, ja }: { text: string; ruby: boolean; ja?: boolean }) => {
  const list = ja ? phrases(pieces(text)) : pieces(text).map((p) => ({ ...p, open: false }))
  const one = (p: (typeof list)[number], i: number) => (
    <Fragment key={i}>
      {p.open && <wbr />}
      {p.read && ruby ? (
        <ruby lang="ja">
          {p.text}
          <rt>{p.read}</rt>
        </ruby>
      ) : (
        p.text
      )}
    </Fragment>
  )
  const from = list.findIndex((p) => p.mark)
  if (from < 0) return <>{list.map(one)}</>
  const to = list.findLastIndex((p) => p.mark) + 1
  return (
    <>
      {list.slice(0, from).map(one)}
      <mark>{list.slice(from, to).map(one)}</mark>
      {list.slice(to).map(one)}
    </>
  )
}
/** Japanese with its readings above, when they are switched on. */
export const Jp = ({ text, className = '' }: { text: string; className?: string }) => (
  <span lang="ja" className={`kana lf-jp ${className}`}>
    <Pieces ja text={text} ruby={useStudy().ruby} />
  </span>
)
/** Chinese, which may quote Japanese in braces. */
export const Zh = ({ text }: { text: string }) => <Pieces text={text} ruby={useStudy().ruby} />

export const RubySwitch = () => {
  const { ruby } = useStudy()
  return (
    <button className="lf-toggle" aria-pressed={ruby} onClick={() => setStudy({ ruby: !ruby })}>
      假名
    </button>
  )
}

export const LineButton = ({ text, voice, big }: { text: string; voice?: Voice; big?: boolean }) => (
  <button className={`round ${big ? 'round-big' : 'lf-say'}`} aria-label="播放" onClick={() => void sayLine(text, voice)}>
    <Icon name="sound" />
  </button>
)

/** A room of the shop: its curtain above, whatever is being done below. */
export function Room({ title, color, onClose, close = 'back', right, progress, children, className = '' }: { title: string; color: string; onClose: () => void; close?: 'back' | 'close'; right?: React.ReactNode; progress?: { at: number; of: number }; children: React.ReactNode; className?: string }) {
  useEffect(() => stopAll, [])
  const settling = useSettling(null)
  return (
    <main className={`session lf-room ${className} ${settling}`} style={lookOf(color)}>
      <header className="lf-curtain">
        <div>
          <button className="round round-clear" aria-label={close === 'back' ? '返回' : '離開'} onClick={onClose}>
            <Icon name={close} />
          </button>
          {progress ? <progress max={progress.of} value={progress.at} aria-label={`${title}的進度`} /> : <h1>{title}</h1>}
          {right}
        </div>
      </header>
      {children}
    </main>
  )
}

export const useAlive = () => {
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => void (alive.current = false)
  }, [])
  return alive
}
export const useScenes = <T,>(load: () => Promise<T>) => {
  const [got, setGot] = useState<T | null>(null)
  const [failed, setFailed] = useState(false)
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    let here = true
    setFailed(false)
    load().then((x) => here && setGot(x), () => here && setFailed(true))
    return () => void (here = false)
  }, [turn]) // eslint-disable-line react-hooks/exhaustive-deps
  return { got, failed, again: () => setTurn(turn + 1) }
}
export const Waiting = ({ failed, again }: { failed: boolean; again: () => void }) => (
  <div className="lf-wait" role="status">
    {failed ? (
      <>
        <p>內容沒有載入。連上網路後再試一次。</p>
        <button className="second" onClick={again}>
          重新載入
        </button>
      </>
    ) : (
      <p>店家正在開門…</p>
    )}
  </div>
)

export const moodOf = (g: LineGrade | null): Mood => (g?.grade === 'clear' || g?.grade === 'close' ? 'happy' : 'still')
export type SceneProps = { scene: Scene; onClose: () => void; onDone: (percent: number) => void }
