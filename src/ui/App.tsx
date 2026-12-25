import { useEffect, useState } from 'react'
import { stopAll, unlock } from '../lib/audio'
import { applyUpdate } from '../lib/update'
import { Icon } from './bits'
import { Life, LifePage, LifeReview } from './life/Life'
import { Chart, Learn, Review } from './screens'
import { Session, type Plan } from './Session'
import { SongPage, Songs } from './songs/Songs'
import { dayNumber, dueCards } from '../lib/srs'
import type { LifeStep } from '../lib/study/life'
import { getState, stagesDone, useStore } from '../lib/store'

const TABS = [
  ['learn', '假名'],
  ['life', '生活'],
  ['song', '歌曲'],
  ['review', '複習'],
] as const
type Tab = (typeof TABS)[number][0]

export function App() {
  const [tab, setTab] = useState<Tab>('learn')
  const [plan, setPlan] = useState<Plan | null>(null)
  const [song, setSong] = useState<string | null>(null)
  const [scene, setScene] = useState<string | null>(null)
  const [lifeDue, setLifeDue] = useState<LifeStep[] | null>(null)
  const [chart, setChart] = useState(false)
  const [unit, setUnit] = useState<string | null>(null)
  const state = useStore()
  const due = dueCards(state.cards, dayNumber()).length + dueCards(state.study.cards, dayNumber()).length
  // Home-screen apps wake up on a later day without reloading.
  const [, wake] = useState(0)
  useEffect(() => {
    const f = () => document.visibilityState === 'visible' && wake((n) => n + 1)
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [])
  const start = (p: Plan) => {
    unlock()
    stopAll()
    if (p.list.length) setPlan(p)
  }
  const busy = plan !== null || song !== null || scene !== null || lifeDue !== null
  // A new version waits until no lesson is running.
  useEffect(() => {
    if (!busy) applyUpdate()
  }, [busy, tab])

  const close = () => {
    // Stay on this row until it is complete, then let the next one come up.
    if (plan?.unit) setUnit(stagesDone(getState(), plan.unit) < 3 ? plan.unit.id : null)
    setPlan(null)
  }
  if (plan) return <Session plan={plan} onClose={close} />
  if (song) return <SongPage id={song} start={start} onClose={() => setSong(null)} />
  if (scene) return <LifePage id={scene} onClose={() => setScene(null)} />
  if (lifeDue) return <LifeReview list={lifeDue} onClose={() => setLifeDue(null)} />
  return (
    <div className="app">
      {tab === 'learn' && (chart ? <Chart start={start} onBack={() => setChart(false)} /> : <Learn start={start} picked={unit} setPicked={setUnit} onChart={() => setChart(true)} />)}
      {tab === 'life' && <Life onOpen={setScene} />}
      {tab === 'song' && <Songs onOpen={setSong} />}
      {tab === 'review' && <Review start={start} onLife={setLifeDue} />}
      <nav className="tabs">
        {TABS.map(([id, name]) => (
          <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => (setTab(id), setChart(false))}>
            <Icon name={id} />
            {name}
            {id === 'review' && due > 0 && <span className="badge">{due}</span>}
          </button>
        ))}
      </nav>
    </div>
  )
}
