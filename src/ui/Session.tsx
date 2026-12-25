import { useEffect, useRef, useState } from 'react'
import { KANA, UNITS, STAGES, WORDS, type Stage, type Unit } from '../data/course'
import { cue, stopAll } from '../lib/audio'
import { again, cardFor, colorsOf, type Exercise } from '../lib/lesson'
import { answered, answeredKana, finish, getState, sawWord, stagesDone, tailsOf } from '../lib/store'
import { Cheer, Icon, useSettling } from './bits'
import { Fox, type Mood } from './Fox'
import { Flame, FlameShape, GateShape, HUNG_BIG, Lantern, View } from './shrine'
import { Choice, Karuta, Meet, Order, Rule, Speak, WordCard, Write } from './exercises'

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

/** Unlike autoFocus, does not scroll a button into view that is still sliding in. */
const focus = (button: HTMLButtonElement | null) => button?.focus({ preventScroll: true })

export function Session({ plan, onClose }: { plan: Plan; onClose: () => void }) {
  const [steps, setSteps] = useState<Step[]>(() => plan.list.map((ex) => ({ ex, retry: false })))
  const [at, setAt] = useState(0)
  const [answer, setAnswer] = useState<{ ok: boolean; reveal: string } | null>(null)
  const [missed, setMissed] = useState<string[]>([])
  const [leaving, setLeaving] = useState(false)
  const before = useRef({ done: plan.unit ? stagesDone(getState(), plan.unit) : 0, tails: tailsOf(getState()) })
  /** Right answers in a row; `beat` counts every answer, so that reactions play again. */
  const run = useRef({ now: 0, best: 0 })
  const [cheer, setCheer] = useState<{ mood: Mood; streak: number; beat: number }>({ mood: 'still', streak: 0, beat: 0 })
  const [party, setParty] = useState({ size: 0, beat: 0 })
  const timer = useRef(0)
  const step = steps[at]
  const unit = plan.unit ?? UNITS[0]!
  const colors = (step && !plan.unit && colorsOf(step.ex)) || unit

  const next = () => {
    clearTimeout(timer.current)
    stopAll()
    setAnswer(null)
    setCheer((c) => ({ ...c, mood: 'still' }))
    if (at + 1 >= steps.length) {
      if (plan.unit && plan.stage !== undefined) finish(plan.unit.id, plan.stage)
      cue('done')
    }
    setAt(at + 1)
  }
  const note = (id: string) => setMissed((m) => (m.includes(id) ? m : [...m, id]))

  /** Sound and sight of an answer. */
  const react = (ok: boolean, counts = true) => {
    const r = run.current
    if (!ok) r.now = 0
    else if (counts) r.best = Math.max(r.best, ++r.now)
    if (ok) cue(step?.ex.t === 'karuta' ? 'slap' : 'right', Math.max(1, r.now))
    else cue('wrong')
    setCheer((c) => ({ mood: ok ? 'happy' : 'fall', streak: r.now, beat: c.beat + 1 }))
    const size = !ok || !counts ? 0 : r.now % 10 === 0 ? 3 : r.now % 5 === 0 ? 2 : r.now === 3 ? 1 : 0
    if (size) setParty((p) => ({ size, beat: p.beat + 1 }))
  }

  const onAnswer = (ok: boolean, reveal: string) => {
    if (!step || answer) return
    react(ok)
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
  const settling = useSettling(at)
  const nextRef = useRef(next)
  nextRef.current = next

  useEffect(() => {
    if (step?.ex.t === 'word') sawWord(step.ex.word)
  }, [step])
  useEffect(() => () => (clearTimeout(timer.current), stopAll()), [])

  if (!step) return <Finish plan={plan} missed={missed} before={before.current} best={run.current.best} onClose={onClose} />

  const { ex } = step
  const props = { onAnswer, onNext: next }
  return (
    <main className="session lesson" style={{ '--field': colors.color, '--on': colors.on } as React.CSSProperties}>
      <View />
      <header className="session-top beam">
        <button className="round round-clear" aria-label="離開" onClick={() => (clearTimeout(timer.current), at ? setLeaving(true) : onClose())}>
          <Icon name="close" />
        </button>
        <progress max={steps.length} value={at} aria-label="進度" />
      </header>
      {party.size > 0 && <Party key={party.beat} size={party.size} />}
      <Cheer value={cheer}>
      {/* data-ex lets tools/e2e.mjs know the right answer. */}
      <div className={`exercise ${settling}`} key={at} data-ex={JSON.stringify(ex)}>
        {ex.t === 'meet' && <Meet ex={ex} {...props} />}
        {ex.t === 'rule' && <Rule ex={ex} {...props} />}
        {ex.t === 'word' && <WordCard ex={ex} {...props} />}
        {ex.t === 'choice' && <Choice ex={ex} {...props} />}
        {ex.t === 'karuta' && <Karuta ex={ex} {...props} onTap={react} onCall={(ch, ok) => (answeredKana(ch, 'listen', ok), ok || note(ch))} />}
        {ex.t === 'write' && <Write ex={ex} {...props} />}
        {ex.t === 'order' && <Order ex={ex} {...props} />}
        {ex.t === 'speak' && <Speak ex={ex} {...props} onHeard={() => react(true)} />}
      </div>
      </Cheer>
      {answer && (
        <footer className={`verdict ${answer.ok ? 'verdict-ok' : ''}`} role="status">
          <p>
            <strong>{answer.ok ? '答對了' : '沒關係，等一下再試一次'}</strong>
            {answer.ok ? cheer.streak > 1 && <span className="streak">連對 {cheer.streak} 題</span> : <span className="kana">{answer.reveal}</span>}
          </p>
          <button className="main" onClick={next} ref={focus}>
            繼續
          </button>
        </footer>
      )}
      {leaving && (
        <div className="leave" role="alertdialog" aria-label="要離開嗎">
          <div>
            <h2>要離開這一課嗎？</h2>
            <p>答過的題目會記住，但這一課下次要重新開始。</p>
            <button className="main" onClick={() => setLeaving(false)} ref={focus}>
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

/** Three, five and ten right answers in a row: more fire, then lanterns coming down from the beam. Behind the question, so never in the way. */
export function Party({ size }: { size: number }) {
  const flames = [0, 7, 10, 18][size]!
  const lamps = size === 3 ? 7 : 5
  return (
    <div className="party" aria-hidden="true">
      {size > 1 && (
        <div className="garland">
          <svg viewBox="0 0 390 40" preserveAspectRatio="none">
            <path d="M0 0Q195 68 390 0" />
          </svg>
          {Array.from({ length: lamps }, (_, i) => {
            const x = (i + 0.5) / lamps
            return (
              <span key={i} style={{ left: `${x * 100}%`, top: `${136 * x * (1 - x)}px` }}>
                <Lantern lit />
              </span>
            )
          })}
        </div>
      )}
      {Array.from({ length: flames }, (_, i) => (
        <Flame key={i} style={{ left: `${4 + 90 * ((i * 0.618) % 1)}%`, '--late': `${(i % 5) * 0.06}s`, '--rise': `${-46 - ((i * 13) % 40)}vh`, width: `${16 + ((i * 5) % 14)}px` } as React.CSSProperties} />
      ))}
    </div>
  )
}

const NTH = ['一', '二', '三', '四', '五', '六', '七', '八', '九']

/** The lamp is carried to the gate and lit: always at dusk, when it shows best. */
function Finish({ plan, missed, before, best, onClose }: { plan: Plan; missed: string[]; before: { done: number; tails: number }; best: number; onClose: () => void }) {
  const { unit, stage } = plan
  const s = getState()
  const now = unit ? stagesDone(s, unit) : 0
  const tails = tailsOf(s)
  const lighting = unit && now > before.done ? now - 1 : undefined
  const opened = unit && now > 1 && before.done < 2 && !s.openAll ? UNITS.filter((u) => u.after === unit.id && stagesDone(s, u) === 0) : []
  const text = lighting === undefined ? `${plan.title}完成` : ['第一盞燈亮了', '第二盞燈亮了', '三盞燈都亮了'][lighting]!
  const review = missed.filter(Boolean)
  return (
    <main className="session finish dusk" style={{ '--field': unit?.color ?? '#6a56b8', '--on': unit?.on ?? '#fff' } as React.CSSProperties}>
      <View gates={false} />
      {lighting !== undefined && <Party size={lighting === 2 ? 3 : 1} />}
      <div className="stage">
        <div className={`rite ${unit ? '' : 'rite-free'} ${lighting === undefined ? '' : 'rite-new'}`}>
          {unit && (
            <svg viewBox="-46 -4 170 130" className="rite-gate" aria-hidden="true">
              <GateShape crest={unit.kana[0]!.ch} color={unit.color} on={unit.on} lit={now} big lighting={lighting} />
              {lighting !== undefined && (
                <g className="spark" style={{ '--to': `${HUNG_BIG.x[lighting]! - 60}px` } as React.CSSProperties}>
                  <g transform="translate(50 50) scale(.85)">
                    <FlameShape />
                  </g>
                </g>
              )}
            </svg>
          )}
          <span className="rite-fox">
            <Fox color={unit?.color} on={unit?.on} tails={tails} crest={unit?.kana[0]!.ch} mood="happy" growing={tails > before.tails ? tails - 1 : undefined} />
          </span>
        </div>
        <h1>{text}</h1>
        {unit && stage !== undefined && <p>{unit.name}的{STAGES[stage]}完成了。{opened.length > 0 && `${opened.map((u) => u.name).join('、')}開放了。`}</p>}
        {tails > before.tails && <p className="finish-tail">小狐狸長出第{NTH[tails - 1]}條尾巴了</p>}
      </div>
      <div className="panel">
        {best > 2 && (
          <p className="best">
            <Flame />
            最多連對 {best} 題
          </p>
        )}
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
