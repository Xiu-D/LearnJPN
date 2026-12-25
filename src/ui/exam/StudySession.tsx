import { useEffect, useRef, useState } from 'react'
import { cue, sayLine, stopAll } from '../../lib/audio'
import { askAgain, cardOf, missOf, type Miss, type StudyEx } from '../../lib/study/exam'
import { answeredStudy, setStudy, useStudy } from '../../lib/study/store'
import { Cheer, Icon, useSettling } from '../bits'
import { Fox, type Mood } from '../Fox'
import { Party } from '../Session'
import { Flame, View } from '../shrine'
import { GrammarCard, KanjiCard, Listen, Meet, Order, Pairs, Pick, Text } from './exercises'
import { Jp, Zh } from './Jp'
import '../../exam.css'

interface Asked {
  ex: StudyEx
  retry: boolean
}
export interface Result {
  /** Questions right at the first try, in percent; 100 when there were none. */
  percent: number
  missed: Miss[]
  /** Most right answers in a row. */
  best: number
}
/** The colour of the room: card rims, cords and the fox's bib. */
export interface Field {
  color: string
  on: string
}
export const FIELD: Field = { color: '#2c4a86', on: '#fff' }
export const paint = (f: Field) => ({ '--field': f.color, '--on': f.on }) as React.CSSProperties

/** What to say about an answer: the right one after a mistake, then the meaning and the reason. */
function about(ex: StudyEx, ok: boolean): { right?: string; zh?: string; why?: string } {
  if (ex.t === 'pick') {
    if (ex.ask === 'heard' || ex.ask === 'mean') return ok ? {} : { right: ex.sound, zh: ex.options[ex.answer] }
    return { right: ok ? undefined : ex.options[ex.answer], zh: ex.after, why: ex.why }
  }
  if (ex.t === 'order') return { right: ok ? undefined : ex.parts.join('') }
  const q = ex.t === 'reading' ? ex.text.qs[ex.at]! : ex.t === 'listening' ? ex.item : null
  return q ? { right: ok ? undefined : q.options[q.answer], why: q.why } : {}
}
/** Questions that leave nothing to read go on by themselves. */
const quick = (ex: StudyEx) => ex.t === 'pick' && (ex.ask === 'mean' || ex.ask === 'heard')

const focus = (button: HTMLButtonElement | null) => button?.focus({ preventScroll: true })

interface Props {
  title: string
  list: StudyEx[]
  onClose: () => void
  field?: Field
  /** Each question once, without a second try. */
  test?: boolean
  /** Called once, when the last question has been answered. */
  onDone?: (r: Result) => void
  /** Replaces the last page. */
  ending?: (r: Result) => React.ReactNode
}

/** Plays any list of study exercises, and keeps their cards. */
export function StudySession({ title, list, onClose, field = FIELD, test, onDone, ending }: Props) {
  const [steps, setSteps] = useState<Asked[]>(() => list.map((ex) => ({ ex, retry: false })))
  const [at, setAt] = useState(0)
  const [answer, setAnswer] = useState<boolean | null>(null)
  const [missed, setMissed] = useState<Miss[]>([])
  const [leaving, setLeaving] = useState(false)
  const run = useRef({ now: 0, best: 0, asked: 0, right: 0 })
  const [cheer, setCheer] = useState<{ mood: Mood; streak: number; beat: number }>({ mood: 'still', streak: 0, beat: 0 })
  const [party, setParty] = useState({ size: 0, beat: 0 })
  const timer = useRef(0)
  const { ruby } = useStudy()
  const step = steps[at]
  const result = (): Result => ({ percent: run.current.asked ? (run.current.right / run.current.asked) * 100 : 100, missed, best: run.current.best })

  const next = () => {
    clearTimeout(timer.current)
    stopAll()
    setAnswer(null)
    setCheer((c) => ({ ...c, mood: 'still' }))
    if (at + 1 === steps.length) {
      onDone?.(result())
      cue('done')
    }
    setAt(at + 1)
  }
  const settling = useSettling(at)
  const nextRef = useRef(next)
  nextRef.current = next
  const note = (m: Miss | null) => m && setMissed((all) => (all.some((x) => x.jp === m.jp) ? all : [...all, m]))
  const react = (ok: boolean, counts = true) => {
    const r = run.current
    if (!ok) r.now = 0
    else if (counts) r.best = Math.max(r.best, ++r.now)
    if (ok) cue(step?.ex.t === 'pairs' ? 'slap' : 'right', Math.max(1, r.now))
    else cue('wrong')
    setCheer((c) => ({ mood: ok ? 'happy' : 'fall', streak: r.now, beat: c.beat + 1 }))
    const size = !ok || !counts ? 0 : r.now % 10 === 0 ? 3 : r.now % 5 === 0 ? 2 : r.now === 3 ? 1 : 0
    if (size) setParty((p) => ({ size, beat: p.beat + 1 }))
  }
  /** `fair` is false for a listening question that had to be read: it says nothing about the ear. */
  const onAnswer = (ok: boolean, fair = true) => {
    if (!step || answer !== null) return
    const { ex, retry } = step
    react(ok)
    setAnswer(ok)
    // A second try right after seeing the answer shows nothing about memory.
    answeredStudy(retry || !fair ? null : cardOf(ex), ok)
    if (!retry) {
      run.current.asked++
      if (ok) run.current.right++
    }
    if (ok) {
      if (quick(ex)) timer.current = window.setTimeout(() => nextRef.current(), 1700)
      return
    }
    note(missOf(ex))
    if (!retry && !test) setSteps((s) => s.toSpliced(Math.min(s.length, at + 4), 0, { ex: askAgain(ex), retry: true }))
  }
  useEffect(() => () => (clearTimeout(timer.current), stopAll()), [])

  if (!step) {
    const r = result()
    return ending ? ending(r) : <Ending title={`${title}完成`} result={r} field={field} onClose={onClose} />
  }
  const { ex } = step
  const props = { onAnswer, onNext: next }
  const told = answer === null ? null : about(ex, answer)
  return (
    <main className="session lesson study" style={paint(field)}>
      <View />
      <header className="session-top beam">
        <button className="round round-clear" aria-label="離開" onClick={() => (clearTimeout(timer.current), at ? setLeaving(true) : onClose())}>
          <Icon name="close" />
        </button>
        <progress max={steps.length} value={at} aria-label="進度" />
        <button className="round round-clear ex-ruby" aria-label="漢字上的讀音" aria-pressed={ruby} onClick={() => setStudy({ ruby: !ruby })}>
          <ruby aria-hidden="true">
            字<rt>じ</rt>
          </ruby>
        </button>
      </header>
      {party.size > 0 && <Party key={party.beat} size={party.size} />}
      <Cheer value={cheer}>
        {/* data-ex tells a browser test the right answer. */}
        <div className={`exercise ${settling}`} key={at} data-ex={JSON.stringify(ex)}>
          {ex.t === 'meet' && <Meet ex={ex} {...props} />}
          {ex.t === 'pick' && <Pick ex={ex} {...props} />}
          {ex.t === 'pairs' && (
            <Pairs
              ex={ex}
              {...props}
              onTap={react}
              onPair={(i, ok) => {
                const p = ex.pairs[i]!
                answeredStudy(p.card, ok)
                if (!ok) note({ jp: p.jp, zh: p.zh, say: [p.jp] })
              }}
            />
          )}
          {ex.t === 'kanji' && <KanjiCard ex={ex} {...props} />}
          {ex.t === 'grammar' && <GrammarCard ex={ex} {...props} />}
          {ex.t === 'order' && <Order ex={ex} {...props} />}
          {ex.t === 'reading' && <Text ex={ex} {...props} />}
          {ex.t === 'listening' && <Listen ex={ex} {...props} />}
        </div>
      </Cheer>
      {told && (
        <footer className={`verdict ${answer ? 'verdict-ok' : ''} ${answer && (told.zh || told.why) ? 'ex-more' : ''}`} role="status">
          <div className="ex-told">
            <strong>
              {answer ? '答對了' : test || step.retry ? '記住這一題' : '沒關係，等一下再試一次'}
              {answer && cheer.streak > 1 && <small>連對 {cheer.streak} 題</small>}
            </strong>
            {told.right && (
              <p className="ex-right">
                <Jp text={told.right} ruby />
              </p>
            )}
            {told.zh && <p>{told.zh}</p>}
            {told.why && (
              <p>
                <Zh text={told.why} />
              </p>
            )}
          </div>
          <button className="main" onClick={next} ref={focus}>
            繼續
          </button>
        </footer>
      )}
      {leaving && (
        <div className="leave" role="alertdialog" aria-label="要離開嗎">
          <div>
            <h2>要離開嗎？</h2>
            <p>答過的題目會記住，但這一步下次要重新開始。</p>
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

interface EndingProps {
  title: string
  note?: string
  result: Result
  field: Field
  /** In the fox's place. */
  art?: React.ReactNode
  children?: React.ReactNode
  /** What to go on with; without it there is only the way out. */
  on?: { name: string; go: () => void }
  onClose: () => void
}

/** The last page of a session. */
export function Ending({ title, note, result, field, art, children, on, onClose }: EndingProps) {
  const settling = useSettling(null)
  return (
    <main className="session finish dusk study" style={paint(field)}>
      <View gates={false} />
      <div className="stage">
        {art || (
          <div className="rite rite-free">
            <span className="rite-fox">
              <Fox mood={result.percent < 50 ? 'still' : 'happy'} color="var(--field)" />
            </span>
          </div>
        )}
        <h1>{title}</h1>
        {note && <p>{note}</p>}
      </div>
      <div className={`panel ${settling}`}>
        {children}
        {result.best > 2 && (
          <p className="best">
            <Flame />
            最多連對 {result.best} 題
          </p>
        )}
        {result.missed.length > 0 && (
          <>
            <p>這些再多看一眼：</p>
            <ul className="ex-missed">
              {result.missed.map(({ jp, zh, say }) => (
                <li key={jp}>
                  <button disabled={!say} onClick={() => say && void sayLine(...say)}>
                    <span>
                      <Jp text={jp} ruby mark={false} />
                      <small>
                        <Zh text={zh} />
                      </small>
                    </span>
                    {say && <Icon name="sound" />}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {on && (
          <button className="main" onClick={on.go}>
            {on.name}
          </button>
        )}
        <button className={on ? 'second' : 'main'} onClick={onClose}>
          {on ? '先到這裡' : '完成'}
        </button>
      </div>
    </main>
  )
}
