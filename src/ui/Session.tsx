import { useEffect, useRef, useState } from 'react'
import { KANA, UNITS, STAGES, WORDS, type Stage, type Unit } from '../data/course'
import { cue, stopAll } from '../lib/audio'
import { again, cardFor, colorsOf, type Exercise } from '../lib/lesson'
import { answered, answeredKana, finish, getState, sawWord, stagesDone } from '../lib/store'
import { Icon } from './bits'
import { Fox } from './Fox'
import { Choice, Karuta, Meet, Order, Rule, SongIntro, Speak, WordCard, Write } from './exercises'

export interface Plan {
  title: string
  list: Exercise[]
  /** Set for a lesson, absent for review and free practice. */
  unit?: Unit
  stage?: Stage
}

interface Step {
  ex: Exercise
  retry: boolean
}

export function Session({ plan, onClose }: { plan: Plan; onClose: () => void }) {
  const [steps, setSteps] = useState<Step[]>(() => plan.list.map((ex) => ({ ex, retry: false })))
  const [at, setAt] = useState(0)
  const [answer, setAnswer] = useState<{ ok: boolean; reveal: string } | null>(null)
  const [missed, setMissed] = useState<string[]>([])
  const [leaving, setLeaving] = useState(false)
  const before = useRef(plan.unit ? stagesDone(getState(), plan.unit) : 0)
  const timer = useRef(0)
  const step = steps[at]
  const unit = plan.unit ?? UNITS[0]!
  const colors = (step && !plan.unit && colorsOf(step.ex)) || unit

  const next = () => {
    clearTimeout(timer.current)
    stopAll()
    setAnswer(null)
    if (at + 1 >= steps.length) {
      if (plan.unit && plan.stage !== undefined) finish(plan.unit.id, plan.stage)
      cue('done')
    }
    setAt(at + 1)
  }
  const note = (id: string) => setMissed((m) => (m.includes(id) ? m : [...m, id]))

  const onAnswer = (ok: boolean, reveal: string) => {
    if (!step || answer) return
    cue(ok ? 'right' : 'wrong')
    setAnswer({ ok, reveal })
    const { ex, retry } = step
    // A second try right after seeing the answer shows nothing about memory.
    answered(retry ? null : cardFor(ex), ok)
    if (!ok) {
      note(ex.t === 'write' ? ex.ch : ex.t === 'choice' ? ex.answer : ex.t === 'order' ? (ex.word ?? ex.answer.join('')) : '')
      if (!retry) setSteps((s) => s.toSpliced(Math.min(s.length, at + 4), 0, { ex: again(ex, Math.random), retry: true }))
      // Words take longer to say than a single kana.
    } else timer.current = window.setTimeout(() => nextRef.current(), WORDS.has(ex.t === 'order' ? (ex.word ?? '') : ex.t === 'choice' ? ex.answer : '') ? 2200 : 1100)
  }
  const nextRef = useRef(next)
  nextRef.current = next

  useEffect(() => {
    if (step?.ex.t === 'word') sawWord(step.ex.word)
  }, [step])
  useEffect(() => () => (clearTimeout(timer.current), stopAll()), [])

  if (!step) return <Finish plan={plan} missed={missed} before={before.current} onClose={onClose} />

  const { ex } = step
  const props = { onAnswer, onNext: next }
  return (
    <main className="session" style={{ '--field': colors.color, '--on': colors.on } as React.CSSProperties}>
      <header className="session-top">
        <button className="round round-clear" aria-label="離開" onClick={() => (at ? setLeaving(true) : onClose())}>
          <Icon name="close" />
        </button>
        <progress max={steps.length} value={at} aria-label="進度" />
        <span className="buddy">
          <Fox face mood={answer ? (answer.ok ? 'happy' : 'fall') : 'still'} />
        </span>
      </header>
      {/* data-ex lets tools/e2e.mjs know the right answer. */}
      <div className="exercise" key={at} data-ex={JSON.stringify(ex)}>
        {ex.t === 'song' && <SongIntro ex={ex} unit={unit} {...props} />}
        {ex.t === 'meet' && <Meet ex={ex} {...props} />}
        {ex.t === 'rule' && <Rule ex={ex} {...props} />}
        {ex.t === 'word' && <WordCard ex={ex} {...props} />}
        {ex.t === 'choice' && <Choice ex={ex} {...props} />}
        {ex.t === 'karuta' && <Karuta ex={ex} {...props} onCall={(ch, ok) => (answeredKana(ch, 'listen', ok), ok || note(ch))} />}
        {ex.t === 'write' && <Write ex={ex} {...props} />}
        {ex.t === 'order' && <Order ex={ex} {...props} />}
        {ex.t === 'speak' && <Speak ex={ex} {...props} />}
      </div>
      {answer && (
        <footer className={`verdict ${answer.ok ? 'verdict-ok' : ''}`} role="status">
          <p>
            <strong>{answer.ok ? '答對了' : '沒關係，等一下再試一次'}</strong>
            {!answer.ok && <span className="kana">{answer.reveal}</span>}
          </p>
          <button className="main" onClick={next} autoFocus>
            繼續
          </button>
        </footer>
      )}
      {leaving && (
        <div className="leave" role="alertdialog" aria-label="要離開嗎">
          <div>
            <h2>要離開這一課嗎？</h2>
            <p>答過的題目會記住，但這一課下次要重新開始。</p>
            <button className="main" onClick={() => setLeaving(false)} autoFocus>
              繼續練習
            </button>
            <button className="quiet danger" onClick={onClose}>
              離開
            </button>
          </div>
        </div>
      )}
    </main>
  )
}

function Finish({ plan, missed, before, onClose }: { plan: Plan; missed: string[]; before: number; onClose: () => void }) {
  const { unit, stage } = plan
  const color = unit?.color ?? '#6a56b8'
  const now = unit ? stagesDone(getState(), unit) : 2
  const grew = unit && now > before
  const text = !grew ? `${plan.title}完成` : ['長出第二條尾巴了', '長出第三條尾巴了', '尾巴尖變成金色了'][now - 1]
  const review = missed.filter(Boolean)
  return (
    <main className="session finish" style={{ '--field': color, '--on': unit?.on ?? '#fff' } as React.CSSProperties}>
      <div className="stage">
        <div className="fox-spot big-fox">
          <Fox color={color} on={unit?.on} stage={now} crest={unit?.kana[0]!.ch} mood="happy" growing={grew ? now : undefined} label={text} />
        </div>
        <h1>{text}</h1>
        {unit && stage !== undefined && <p>{unit.name}的{STAGES[stage]}完成了。</p>}
      </div>
      <div className="panel">
        {review.length > 0 ? (
          <>
            <p>這些再多看一眼，之後的複習也會先出現：</p>
            <ul className="missed kana">
              {review.map((m) => (
                <li key={m}>
                  {m}
                  {KANA.has(m) && <small>{KANA.get(m)!.romaji}</small>}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>全部一次答對。</p>
        )}
        <button className="main" onClick={onClose}>
          完成
        </button>
      </div>
    </main>
  )
}
