import { useMemo, useState } from 'react'
import { cue, say } from '../../lib/audio'
import { shuffle } from '../../lib/lesson'
import { titleTiles, type Track } from '../../lib/songs'
import { songDone } from '../../lib/store'
import { SayButton } from '../bits'
import { Bar } from './Player'
import { lookOf } from './Sleeve'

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
  const [wrong, setWrong] = useState(false)
  const [done, setDone] = useState(false)
  const building = at > parts.length
  const part = parts[at]
  const put = (i: number) => {
    if (done || slots.includes(i)) return
    const now = [...slots, i]
    setSlots(now)
    setWrong(false)
    if (now.length < tiles.right.length) return cue('tap')
    if (now.map((x) => tiles.mixed[x]).join() === tiles.right.join()) {
      cue('right')
      setDone(true)
      songDone(track.id, () => ({ title: true }))
    } else {
      cue('wrong')
      setWrong(true)
      setTimeout(() => (setSlots([]), setWrong(false)), 900)
    }
  }
  const long = parts.reduce((n, p) => n + p.text.length, 0)
  return (
    <main className="sg-stage" style={lookOf(track)}>
      <Bar track={track} title="歌名拆解" onBack={onBack} />
      <div className="sg-title-top">
        {building ? (
          <>
            <p>{done ? track.zh : `把「${track.zh}」拼回來`}</p>
            <div className={`sg-slots kana ${done ? 'right' : wrong ? 'wrong' : ''}`} aria-label="你的答案">
              {tiles.right.map((_, n) => (
                <button key={n} className={slots[n] === undefined ? 'empty' : ''} disabled={done || slots[n] === undefined} aria-label={slots[n] === undefined ? '空格' : `拿掉 ${tiles.mixed[slots[n]!]}`} onClick={() => setSlots(slots.filter((_, x) => x !== n))}>
                  {slots[n] === undefined ? '' : tiles.mixed[slots[n]!]}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="sg-parts" style={{ '--n': long } as React.CSSProperties}>
            {parts.map((p, i) => (
              <button key={i} className={i === at ? 'on' : i < at ? 'met' : ''} aria-pressed={i === at} onClick={() => setAt(i)}>
                <small>{i <= at && p.kana !== p.text ? p.kana : ''}</small>
                <strong className="kana">{p.text}</strong>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="panel sg-title-panel" key={building ? 'build' : at}>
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
              {at + 1 < parts.length ? '下一塊' : `看懂「${grammar.point}」`}
            </button>
          </>
        ) : !building ? (
          <>
            <h2>{grammar.point}</h2>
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
        ) : (
          <>
            {done ? (
              <>
                <div className="sg-fact">
                  <strong className="kana">{track.read}</strong>
                  <SayButton text={track.read} />
                </div>
                <ul className="sg-recap">
                  {parts.map((p, i) => (
                    <li key={i}>
                      <strong className="kana">{p.text}</strong>
                      <span className="kana">{p.kana === p.text ? '' : p.kana}</span>
                      <span>{p.zh}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <div className="sg-tiles kana">
                {tiles.mixed.map((c, i) => (
                  <button key={i} className="tile" data-key={c} disabled={slots.includes(i)} onClick={() => put(i)}>
                    {c}
                  </button>
                ))}
              </div>
            )}
            {done && (
              <button className="main" onClick={onBack}>
                完成
              </button>
            )}
          </>
        )}
      </div>
    </main>
  )
}
