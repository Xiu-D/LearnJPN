import { useEffect, useRef, useState } from 'react'
import { stopAll, unlock } from '../lib/audio'
import { applyUpdate } from '../lib/update'
import { Finder, Icon, useSettling } from './bits'
import { Dictionary } from './Dictionary'
import { Exam } from './exam/Exam'
import { ExamReview } from './exam/ExamReview'
import { ExamSession } from './exam/ExamSession'
import { MockExam } from './exam/mock/MockExam'
import { MockList } from './exam/mock/MockList'
import { Life, LifePage, LifeReview } from './life/Life'
import { Chart, Learn, Review } from './screens'
import { Session, type Plan } from './Session'
import { SongPage, Songs } from './songs/Songs'
import { dayNumber, dueCards } from '../lib/srs'
import type { StudyEx } from '../lib/study/exam'
import type { LifeStep } from '../lib/study/life'
import { keepReminding } from '../lib/remind'
import { getState, stagesDone, useStore } from '../lib/store'

const TABS = [
  ['learn', '假名'],
  ['exam', '檢定'],
  ['life', '生活'],
  ['song', '歌曲'],
  ['review', '複習'],
] as const
type Tab = (typeof TABS)[number][0]
type Page = { t: 'song' | 'scene' | 'step' | 'mock'; id: string } | { t: 'lifeDue'; list: LifeStep[] } | { t: 'examDue'; list: StudyEx[] } | { t: 'find' }

export function App() {
  const [tab, setTab] = useState<Tab>('learn')
  const [plan, setPlan] = useState<Plan | null>(null)
  /** What fills the screen instead of the tabs. */
  const [page, setPage] = useState<Page | null>(null)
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
  // The reminder opens what it is about, unless a lesson is under way.
  const practising = useRef(false)
  useEffect(() => keepReminding(() => (setTab('review'), setChart(false), setPage((p) => (p?.t === 'find' && !practising.current ? null : p)))), [])
  const start = (p: Plan) => {
    unlock()
    stopAll()
    if (p.list.length) setPlan(p)
  }
  const busy = plan !== null || page !== null
  const settling = useSettling(`${busy} ${chart}`)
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
  const back = () => setPage(null)
  if (page?.t === 'song') return <SongPage id={page.id} start={start} onClose={back} />
  if (page?.t === 'scene') return <LifePage id={page.id} onClose={back} />
  if (page?.t === 'step') return <ExamSession id={page.id} onClose={back} />
  if (page?.t === 'mock') return <MockExam id={page.id} onClose={back} />
  if (page?.t === 'lifeDue') return <LifeReview list={page.list} onClose={back} />
  if (page?.t === 'examDue') return <ExamReview list={page.list} onClose={back} />
  if (page?.t === 'find') return <Dictionary onClose={back} onRound={(under) => (practising.current = under)} />
  const open = (t: 'song' | 'scene' | 'step' | 'mock') => (id: string) => {
    unlock()
    stopAll()
    setPage({ t, id })
  }
  return (
    <Finder value={() => setPage({ t: 'find' })}>
      <div className={`app ${settling}`}>
        {tab === 'learn' && (chart ? <Chart start={start} onBack={() => setChart(false)} /> : <Learn start={start} picked={unit} setPicked={setUnit} onChart={() => setChart(true)} />)}
        {tab === 'exam' && (
          <Exam
            onOpen={open('step')}
            mocks={(level) => (
              <section>
                <h2>模擬考</h2>
                <MockList level={level} onOpen={open('mock')} />
              </section>
            )}
          />
        )}
        {tab === 'life' && <Life onOpen={open('scene')} />}
        {tab === 'song' && <Songs onOpen={open('song')} />}
        {tab === 'review' && <Review start={start} onLife={(list) => setPage({ t: 'lifeDue', list })} onExam={(list) => setPage({ t: 'examDue', list })} />}
        <nav className="tabs">
          {TABS.map(([id, name]) => (
            <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => (setTab(id), setChart(false))}>
              <Icon name={id} />
              {name}
              {id === 'review' && due > 0 && <span className="badge">{due > 99 ? '99+' : due}</span>}
            </button>
          ))}
        </nav>
      </div>
    </Finder>
  )
}
