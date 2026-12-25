import { useState } from 'react'
import { cue, unlock } from '../../lib/audio'
import { PER_ROUND, numberSteps, priceOf, type LifeStep, type NumberSet } from '../../lib/study/life'
import { finishStep, useStudy } from '../../lib/study/store'
import { Icon, useSettling } from '../bits'
import { Fox } from '../Fox'
import { Flame } from '../shrine'
import { lookOf } from './bits'
import { Rounds } from './Rounds'

const COLOR = '#a8431f'
interface Game {
  id: string
  title: string
  pic: string
  note: string
  sets: NumberSet[]
  typed?: boolean
}
const best = (id: string) => `life-numbers/${id}`

/** Numbers by ear, ten in a round. */
export function NumbersGame({ sets, onClose }: { sets: NumberSet[]; onClose: () => void }) {
  const { done } = useStudy()
  const [game, setGame] = useState<Game | null>(null)
  const [steps, setSteps] = useState<LifeStep[]>([])
  const [round, setRound] = useState(0)
  const [end, setEnd] = useState<{ percent: number; streak: number } | null>(null)
  const settling = useSettling(`${!!game} ${!!end}`)
  const start = (g: Game) => {
    unlock()
    const list = numberSteps(g.sets, !!g.typed, Math.random)
    if (!list.length) return
    setSteps(list)
    setRound((n) => n + 1)
    setEnd(null)
    setGame(g)
  }
  const games: Game[] = [
    ...sets.map((s) => ({ id: s.id, title: s.title, pic: s.pic, note: `例如 ${s.items[0]!.show}`, sets: [s] })),
    { id: 'mix', title: '全部混在一起', pic: '🎲', note: '價錢、時間、日期，下一題不知道是什麼', sets },
  ]
  const priced = sets.filter((s) => s.items.some((x) => priceOf(x.show)))
  const hard: Game = { id: 'typed', title: '自己按價錢', pic: '🧾', note: '沒有選項，聽到多少就按多少', sets: priced, typed: true }
  if (game && end)
    return (
      <main className="session finish dusk lf lf-closing" style={lookOf(COLOR)}>
        <div className="stage">
          <span className="lf-alone">
            <Fox mood="happy" />
          </span>
          <h1>
            {PER_ROUND} 題對了 {Math.round((end.percent * PER_ROUND) / 100)} 題
          </h1>
          {end.streak > 2 && (
            <p className="best">
              <Flame />
              最多連對 {end.streak} 題
            </p>
          )}
        </div>
        <div className={`panel ${settling}`}>
          <button className="main" onClick={() => start(game)}>
            再聽十題
          </button>
          <button className="second" onClick={() => setGame(null)}>
            換一種
          </button>
        </div>
      </main>
    )
  if (game)
    return (
      <Rounds
        key={round}
        title={game.title}
        color={COLOR}
        steps={steps}
        retry={false}
        onClose={() => setGame(null)}
        onDone={(percent, streak) => {
          cue('done')
          finishStep(best(game.id), percent)
          setEnd({ percent, streak })
        }}
      />
    )
  const row = (g: Game) => (
    <li key={g.id}>
      <button data-game={g.id} onClick={() => start(g)}>
        <span className="pic" aria-hidden="true">
          {g.pic}
        </span>
        <span>
          <strong>{g.title}</strong>
          <small>{best(g.id) in done ? `最好答對 ${Math.round((done[best(g.id)]! * PER_ROUND) / 100)} 題` : g.note}</small>
        </span>
        <Icon name="next" />
      </button>
    </li>
  )
  return (
    <main className={`screen lf lf-home ${settling}`} style={lookOf(COLOR)}>
      <header className="lf-front">
        <button className="round lf-back" aria-label="回到街上" onClick={onClose}>
          <Icon name="back" />
        </button>
        <div className="lf-board">
          <span className="kana" lang="ja">
            数字
          </span>
        </div>
        <div className="lf-cloths lf-stripes">
          <h1>聽數字</h1>
          <p>價錢、時間、日期。聽一次就選，十題一輪。</p>
        </div>
      </header>
      <ol className="lf-steps">
        {games.map(row)}
        {priced.length > 0 && row(hard)}
      </ol>
    </main>
  )
}
