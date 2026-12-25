import { useMemo, useState } from 'react'
import { cue, say } from '../../lib/audio'
import { shuffle } from '../../lib/lesson'
import { titleTiles, type Track } from '../../lib/songs'
import { songDone } from '../../lib/store'
import { SayButton, useSettling } from '../bits'
import { Hang, Panel } from '../exercises'
import { Burst } from '../shrine'
import { Frame, useStreak } from './Player'

/** Takes the title apart, piece by piece, explains the grammar in it, then has it put together again. */
export function Title({ track, onBack }: { track: Track; onBack: () => void }) {
  const [at, setAt] = useState(0)
  const { parts, grammar } = track
  const tiles = useMemo(() => {
    const right = titleTiles(track)
    let mixed = shuffle(right, Math.random)
    while (mixed.join() === right.join()) mixed = shuffle(right, Math.random)
    return { right, mixed }
  }, [track])
  const [slots, setSlots] = useState<number[]>([])
  const [result, setResult] = useState<boolean | null>(null)
  const { cheer, react, calm } = useStreak()
  const building = at > parts.length
  const done = result === true
  const settling = useSettling(`${at} ${done}`)
  const part = parts[at]
  const put = (i: number) => {
    if (result !== null || slots.includes(i)) return
    const now = [...slots, i]
    setSlots(now)
    if (now.length < tiles.right.length) return cue('tap')
    const ok = now.map((x) => tiles.mixed[x]).join() === tiles.right.join()
    react(ok)
    setResult(ok)
    if (ok) songDone(track.id, () => ({ title: true }))
    else setTimeout(() => (setSlots([]), setResult(null), calm()), 1000)
  }
  const long = parts.reduce((n, p) => n + p.text.length, 0)
  return (
    <Frame track={track} title="歌名拆解" onBack={onBack} cheer={cheer} settling={settling}>
      <div className="stage">
        <Hang>
          <div className={`card sg-title-card ${result === null ? '' : 'swing'}`} style={{ '--n': long } as React.CSSProperties}>
            {building && !done ? (
              <>
                <h2 className="ask">拼回歌名</h2>
                <b>{track.zh}</b>
              </>
            ) : (
              <div className="sg-parts">
                {parts.map((p, i) => (
                  <button key={i} className={i === at ? 'on' : ''} aria-pressed={i === at} disabled={done} onClick={() => setAt(i)}>
                    <small className="kana">{i <= at && p.kana !== p.text ? p.kana : ''}</small>
                    <strong className="kana">{p.text}</strong>
                  </button>
                ))}
              </div>
            )}
            {done && <Burst />}
          </div>
        </Hang>
        {building && !done && (
          <div className={`slots kana ${result === null ? '' : 'wrong'}`} aria-label="你的答案">
            {tiles.right.map((_, n) => (
              <button key={n} className="tile" disabled={slots[n] === undefined || result !== null} aria-label={slots[n] === undefined ? '空格' : `拿掉 ${tiles.mixed[slots[n]!]}`} onClick={() => setSlots(slots.filter((_, x) => x !== n))}>
                {slots[n] === undefined ? '' : tiles.mixed[slots[n]!]}
              </button>
            ))}
          </div>
        )}
      </div>
      <Panel>
        {part ? (
          <>
            <div className="sg-fact">
              <div>
                <strong className="kana">{part.kana}</strong>
                <span>{part.zh}</span>
              </div>
              <SayButton text={part.kana} />
            </div>
            {at === 0 && (
              <p className="soft">
                {track.artist}，{track.year} 年。{track.from}。
              </p>
            )}
            <button className="main" onClick={() => setAt(at + 1)}>
              {at + 1 < parts.length ? '下一塊' : '看重點'}
            </button>
          </>
        ) : !building ? (
          <>
            <h2 className="sg-point">{grammar.point}</h2>
            <p>{grammar.text}</p>
            <ul className="sg-examples">
              {grammar.examples.map((e) => (
                <li key={e.jp}>
                  <button onClick={() => void say(e.jp)}>
                    <strong className="kana">{e.jp}</strong>
                    <span>{e.zh}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button className="main" onClick={() => setAt(at + 1)}>
              把歌名拼回來
            </button>
          </>
        ) : done ? (
          <>
            <div className="sg-fact">
              <div>
                <strong className="kana">{track.read}</strong>
                <span>{track.zh}</span>
              </div>
              <SayButton text={track.read} />
            </div>
            <button className="main" onClick={onBack}>
              完成
            </button>
          </>
        ) : (
          <div className="tiles">
            {tiles.mixed.map((c, i) => (
              <button key={i} className={`tile kana ${slots.includes(i) ? 'used' : ''}`} data-key={c} disabled={slots.includes(i) || result !== null} onClick={() => put(i)}>
                {c}
              </button>
            ))}
          </div>
        )}
      </Panel>
    </Frame>
  )
}
