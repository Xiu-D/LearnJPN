import { useEffect, useRef, useState } from 'react'
import { stopAll, unlock } from '../../../lib/audio'
import { loadMock } from '../../../lib/study/content'
import { NAMES, handedIn, itemsOf, nextSection, printOf, runOf, saveRuns, scoreOf, sectionOf, setRun, startRun, tick, useMocks, type Run, type SectionId } from '../../../lib/study/mock'
import { answeredStudy, finishMock, setStudy, useStudy } from '../../../lib/study/store'
import type { Mock } from '../../../lib/study/types'
import { Icon, useSettling } from '../../bits'
import { Ask } from './Jp'
import { Listen } from './Listen'
import { Paper } from './Paper'
import { Result } from './Result'
import '../../../mock.css'

export function MockExam({ id, onClose }: { id: string; onClose: () => void }) {
  const [mock, setMock] = useState<Mock | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let here = true
    setFailed(false)
    loadMock(id).then((m) => here && setMock(m), () => here && setFailed(true))
    return () => void (here = false)
  }, [id, attempt])
  if (mock) return <Exam id={id} mock={mock} onClose={onClose} />
  return (
    <main className="mk">
      <Top onClose={onClose} />
      <div className="mk-wait">
        {failed ? (
          <>
            <p>考卷載不下來。連上網路後再試一次。</p>
            <button className="second" onClick={() => setAttempt(attempt + 1)}>
              重新載入
            </button>
          </>
        ) : (
          <p role="status">正在拿考卷…</p>
        )}
      </div>
    </main>
  )
}

const Top = ({ onClose }: { onClose: () => void }) => (
  <header className="mk-top">
    <button className="round round-clear" aria-label="關閉" onClick={onClose}>
      <Icon name="close" />
    </button>
  </header>
)

function Exam({ id, mock, onClose }: { id: string; mock: Mock; onClose: () => void }) {
  const { runs, last } = useMocks()
  const print = printOf(mock)
  // Answers to an older print of the paper would land on other questions.
  const run = runs[id]?.print === print ? runs[id] : undefined
  const taken = last[id]?.print === print ? last[id] : undefined
  const [view, setView] = useState<'cover' | 'exam' | 'result'>('cover')
  const [asking, setAsking] = useState(false)
  const [fresh, setFresh] = useState(false)
  const [late, setLate] = useState(false)
  const working = view === 'exam' && run !== undefined && !run.rest
  const section = run && sectionOf(mock, run.todo[run.at]!)
  const settling = useSettling(run?.rest)
  const ticking = working && run.timed && section!.id !== 'listening' && !asking

  const handIn = (timeUp = false) => {
    const now = runOf(id)
    if (!now || now.rest) return
    stopAll()
    // The week's chart counts what was answered, once, when it is handed in.
    for (const x of itemsOf(sectionOf(mock, now.todo[now.at]!))) if (x.key in now.answers) answeredStudy(null, now.answers[x.key] === x.q.answer)
    const next = nextSection(mock, now)
    setLate(timeUp)
    if (next) return setRun(id, next)
    handedIn(id, now)
    const { total } = scoreOf(mock, now.todo, now.answers)
    if (total !== null) finishMock(id, total)
    setFresh(true)
    setView('result')
  }
  const handInRef = useRef(handIn)
  handInRef.current = handIn

  useEffect(() => {
    if (!ticking) return
    const t = setInterval(() => {
      // Time stands still while the app is away.
      if (document.visibilityState !== 'visible') return
      tick(id)
      if (runOf(id)?.left === 0) handInRef.current(true)
    }, 1000)
    return () => clearInterval(t)
  }, [ticking, id])
  useEffect(() => {
    addEventListener('pagehide', saveRuns)
    document.addEventListener('visibilitychange', saveRuns)
    return () => {
      removeEventListener('pagehide', saveRuns)
      document.removeEventListener('visibilitychange', saveRuns)
      saveRuns()
      stopAll()
    }
  }, [])

  if (view === 'result' && taken) return <Result mock={mock} taken={taken} fresh={fresh} onClose={onClose} onAgain={() => setView('cover')} />
  if (view !== 'exam' || !run)
    return (
      <Cover
        id={id}
        mock={mock}
        run={run}
        onClose={onClose}
        onResult={taken ? () => (setFresh(false), setView('result')) : undefined}
        onStart={(todo, timed) => {
          unlock()
          setLate(false)
          if (todo) setRun(id, startRun(mock, todo, timed))
          setView('exam')
        }}
      />
    )
  const change = (next: Run) => setRun(id, next)
  if (run.rest) {
    const before = sectionOf(mock, run.todo[run.at - 1]!)
    return (
      <main className={`mk ${settling}`}>
        <Top onClose={onClose} />
        <div className="mk-break">
          <h1>{late ? '時間到，考卷收走了' : `${NAMES[before.id]}交卷了`}</h1>
          <p>
            下一節是{NAMES[section!.id]}，{run.timed ? `${section!.minutes} 分鐘` : '不計時'}。可以先休息，準備好再開始。
          </p>
          {section!.id === 'listening' && <p>聽解會自己一題一題播下去。請把音量打開，或戴上耳機。</p>}
          <button
            className="main"
            onClick={() => {
              unlock()
              change({ ...run, rest: false })
            }}
          >
            開始{NAMES[section!.id]}
          </button>
          <button className="quiet" onClick={onClose}>
            下次再繼續
          </button>
        </div>
      </main>
    )
  }
  const shared = { section: section!, run, onChange: change, onLeave: () => setAsking(true), onHandIn: () => handIn() }
  return (
    <>
      {section!.id === 'listening' ? <Listen key={`${section!.id} ${run.page}`} {...shared} held={asking} /> : <Paper key={section!.id} {...shared} />}
      {asking && (
        <Ask title="要先離開嗎？" stay="繼續作答" go="離開，下次再繼續" danger={false} onStay={() => (unlock(), setAsking(false))} onGo={onClose}>
          <p>答案{run.timed && section!.id !== 'listening' ? '和剩下的時間' : ''}會留著，下次從這裡繼續。</p>
        </Ask>
      )}
    </>
  )
}

/** The front of the paper: what is in it, and how to take it. */
function Cover({ id, mock, run, onClose, onStart, onResult }: { id: string; mock: Mock; run?: Run; onClose: () => void; onStart: (todo: SectionId[] | null, timed: boolean) => void; onResult?: () => void }) {
  const [pick, setPick] = useState<SectionId | 'all'>('all')
  const [timed, setTimed] = useState(true)
  const [asking, setAsking] = useState(false)
  const settling = useSettling(null)
  const { ruby } = useStudy()
  const all = mock.sections.reduce((n, s) => n + s.minutes, 0)
  const choice = (value: SectionId | 'all', name: string, about: string) => (
    <label key={value}>
      <span>
        {name}
        <small>{about}</small>
      </span>
      <input type="radio" name="part" checked={pick === value} onChange={() => setPick(value)} />
    </label>
  )
  const now = run && sectionOf(mock, run.todo[run.at]!)
  return (
    <main className={`mk ${settling}`}>
      <Top onClose={onClose} />
      <div className="mk-scroll">
        <div className="mk-front">
          <strong className="kana">{mock.level.toUpperCase()}</strong>
          <h1>模擬考第 {id.split('-').at(-1)} 回</h1>
        </div>
        {run && now ? (
          <div className="mk-kept">
            <h2>上次做到{NAMES[now.id]}</h2>
            <p>
              答了 {Object.keys(run.answers).length} 題
              {run.timed && now.id !== 'listening' && `，這一節還剩 ${Math.ceil(run.left / 60)} 分鐘`}。
            </p>
          </div>
        ) : (
          <>
            <fieldset className="group">
              <legend>這次要考</legend>
              {choice('all', '整份考卷', `${all} 分鐘，分三節，中間可以休息，最後估算分數`)}
              {mock.sections.map((s) => choice(s.id, `只考${NAMES[s.id]}`, `${s.minutes} 分鐘，${itemsOf(s).length} 題`))}
            </fieldset>
            <div className="group">
              <label>
                <span>
                  計時
                  <small>{timed ? '時間到就收卷；聽解每題只播一次' : '慢慢寫；聽解可以重聽'}</small>
                </span>
                <input type="checkbox" role="switch" checked={timed} onChange={(e) => setTimed(e.target.checked)} />
              </label>
              <label>
                <span>
                  漢字標讀音
                  <small>考漢字的題目不會標</small>
                </span>
                <input type="checkbox" role="switch" checked={ruby} onChange={(e) => setStudy({ ruby: e.target.checked })} />
              </label>
            </div>
          </>
        )}
      </div>
      <footer className="mk-foot">
        <button className="main" onClick={() => onStart(run ? null : pick === 'all' ? mock.sections.map((s) => s.id) : [pick], timed)}>
          {run ? '繼續作答' : '開始作答'}
        </button>
        {run ? (
          <button className="quiet danger" onClick={() => setAsking(true)}>
            丟掉，重新開始
          </button>
        ) : (
          onResult && (
            <button className="quiet" onClick={onResult}>
              看上次的成績和檢討
            </button>
          )
        )}
      </footer>
      {asking && (
        <Ask title="丟掉這份作答？" stay="留著" go="丟掉" onStay={() => setAsking(false)} onGo={() => (setAsking(false), setRun(id, null))}>
          <p>寫過的答案會不見，沒辦法找回來。</p>
        </Ask>
      )}
    </main>
  )
}
