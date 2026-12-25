import { useEffect, useState } from 'react'
import { stopAll, unlock } from '../lib/audio'
import { applyUpdate } from '../lib/update'
import { Icon } from './bits'
import { Chart, Learn, Review } from './screens'
import { Session, type Plan } from './Session'
import { SongPage, Songs } from './songs/Songs'
import { dayNumber, dueCards } from '../lib/srs'
import { getState, stagesDone, useStore } from '../lib/store'

const TABS = [
  ['learn', '假名'],
  ['song', '歌曲'],
  ['review', '複習'],
] as const
type Tab = (typeof TABS)[number][0]

export function App() {
  const [tab, setTab] = useState<Tab>('learn')
  const [plan, setPlan] = useState<Plan | null>(null)
  const [song, setSong] = useState<string | null>(null)
  const [chart, setChart] = useState(false)
  const [unit, setUnit] = useState<string | null>(null)
  const due = dueCards(useStore().cards, dayNumber()).length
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
  const busy = plan !== null || song !== null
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
  return (
    <div className="app">
      {tab === 'learn' && (chart ? <Chart start={start} onBack={() => setChart(false)} /> : <Learn start={start} picked={unit} setPicked={setUnit} onChart={() => setChart(true)} />)}
      {tab === 'song' && <Songs onOpen={setSong} />}
      {tab === 'review' && <Review start={start} />}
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
