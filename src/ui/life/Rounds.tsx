import { useEffect, useRef, useState } from 'react'
import { cue, sayLine, stopAll } from '../../lib/audio'
import type { Ask, LifeStep, Option } from '../../lib/study/life'
import { answeredStudy } from '../../lib/study/store'
import { Buddy, Cheer, Icon, useSettling } from '../bits'
import type { Mood } from '../Fox'
import { Burst } from '../shrine'
import { Party } from '../Session'
import { Jp, LineButton, Room, Zh, useAlive } from './bits'
import { SignBoard } from './SignBoard'

interface Props {
  title: string
  color: string
  steps: LifeStep[]
  onClose: () => void
  /** Share answered right at the first try, in percent, and how many in a row at best. */
  onDone: (percent: number, best: number) => void
  /** A wrong answer comes back a little later. */
  retry?: boolean
}
type Turn = { step: LifeStep; second: boolean }

/** Plays a list of questions, one screen each. */
export function Rounds({ title, color, steps, onClose, onDone, retry = true }: Props) {
  const [turns, setTurns] = useState<Turn[]>(() => steps.map((step) => ({ step, second: false })))
  const [at, setAt] = useState(0)
  const [picked, setPicked] = useState<{ ok: boolean; what: number | string } | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [cheer, setCheer] = useState<{ mood: Mood; streak: number; beat: number }>({ mood: 'still', streak: 0, beat: 0 })
  const [party, setParty] = useState({ size: 0, beat: 0 })
  const run = useRef({ now: 0, best: 0, right: 0, asked: 0 })
  const timer = useRef(0)
  const { step, second } = turns[at]!

  /** The question whose sound could not be played, offline before it was ever heard: it is shown instead, and grades no card. */
  const [mute, setMute] = useState(-1)

  // The place in the list, not the question: a second try may follow the first at once.
  useEffect(() => {
    if (step.t === 'meet') return void sayLine(step.word.jp)
    if (step.sound) void sayLine(step.sound.jp, step.sound.voice).then((ok) => ok || setMute(at))
  }, [at]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(timer.current), [])

  const next = () => {
    clearTimeout(timer.current)
    stopAll()
    if (at + 1 >= turns.length) {
      const { right, asked, best } = run.current
      return onDone(asked ? (100 * right) / asked : 100, best)
    }
    setPicked(null)
    setCheer((c) => ({ ...c, mood: 'still' }))
    setAt(at + 1)
  }
  const settling = useSettling(at)
  const latest = useRef(next)
  latest.current = next

  const answer = (ok: boolean, what: number | string) => {
    if (picked || step.t === 'meet') return
    const r = run.current
    r.now = ok ? r.now + 1 : 0
    r.best = Math.max(r.best, r.now)
    if (!second) r.asked++, ok && r.right++
    cue(ok ? 'right' : 'wrong', r.now)
    // What was heard is said again only after a mistake; what was read is always said.
    if (step.after.jp && (!ok || !step.sound)) void sayLine(step.after.jp, step.sound?.voice)
    answeredStudy(second || mute === at ? null : step.card, ok)
    setPicked({ ok, what })
    setCheer((c) => ({ mood: ok ? 'happy' : 'fall', streak: r.now, beat: c.beat + 1 }))
    const size = !ok ? 0 : r.now % 10 === 0 ? 3 : r.now % 5 === 0 ? 2 : r.now === 3 ? 1 : 0
    if (size) setParty((p) => ({ size, beat: p.beat + 1 }))
    if (!ok && retry && !second) setTurns((t) => t.toSpliced(Math.min(t.length, at + 4), 0, { step, second: true }))
    const talks = step.t === 'ask' && (step.options.some((o) => o.why) || step.sign)
    if (ok && !talks) timer.current = window.setTimeout(() => latest.current(), step.sound ? 1300 : 2200)
  }

  return (
    <Room title={title} color={color} close="close" onClose={() => (clearTimeout(timer.current), at ? setLeaving(true) : onClose())} progress={{ at, of: turns.length }}>
      {party.size > 0 && <Party key={party.beat} size={party.size} />}
      <Cheer value={cheer}>
        {/* data-answer lets a test know what to tap. */}
        <div className={`exercise ${settling}`} key={at} data-step={step.t} data-answer={step.t === 'ask' ? step.answer : step.t === 'keys' ? step.show.replace(/\D/g, '') : undefined}>
          {step.t === 'meet' && <Meet word={step.word} onNext={next} />}
          {step.t === 'ask' && <Question ask={step} mute={mute === at} picked={picked} onPick={(i) => answer(i === step.answer, i)} />}
          {step.t === 'keys' && <Keypad step={step} mute={mute === at} picked={picked} onEnter={(n) => answer(n === step.show.replace(/\D/g, ''), n)} />}
          {step.t !== 'meet' && (
            <footer className={`lf-foot ${picked ? (picked.ok ? 'lf-ok' : 'lf-no') : ''}`} role="status">
              {picked && (
                <>
                  <p>
                    <strong>{picked.ok ? '答對了' : second || !retry ? '記住這個就好' : '等一下再試一次'}</strong>
                    {picked.ok && cheer.streak > 1 && <span>連對 {cheer.streak} 題</span>}
                  </p>
                  <button className="main" onClick={next} ref={(b) => b?.focus({ preventScroll: true })}>
                    繼續
                  </button>
                </>
              )}
            </footer>
          )}
        </div>
      </Cheer>
      {leaving && (
        <div className="leave" role="alertdialog" aria-label="要離開嗎">
          <div>
            <h2>要離開嗎？</h2>
            <p>答過的題目會記住，但這一段下次要重新開始。</p>
            <button className="main" onClick={() => setLeaving(false)} ref={(b) => b?.focus({ preventScroll: true })}>
              繼續練習
            </button>
            <button className="quiet danger" onClick={onClose}>
              離開
            </button>
          </div>
        </div>
      )}
    </Room>
  )
}

const Meet = ({ word, onNext }: { word: Extract<LifeStep, { t: 'meet' }>['word']; onNext: () => void }) => (
  <>
    <div className="stage">
      <button className="lf-goods" aria-label="再聽一次" onClick={() => void sayLine(word.jp)}>
        <span className="pic">{word.pic}</span>
      </button>
    </div>
    <div className="panel ledge">
      <Buddy />
      <div className="lf-word">
        <span>
          <Jp text={word.jp} />
          <span className="soft">
            <Zh text={word.zh} />
          </span>
        </span>
        <LineButton text={word.jp} />
      </div>
      <button className="main" onClick={onNext}>
        記住了
      </button>
    </div>
  </>
)

const Mute = ({ text }: { text: string }) => (
  <div className="lf-asked" role="status">
    <Jp text={text} />
    <p className="lf-when">聲音沒有載入，這題先用看的。連上網路後就聽得到。</p>
  </div>
)

const long = (o: Option) => !!o.jp || (o.zh?.length ?? 0) > 8

function Question({ ask, mute, picked, onPick }: { ask: Ask; mute: boolean; picked: { ok: boolean; what: number | string } | null; onPick: (i: number) => void }) {
  const pics = ask.options.some((o) => o.pic)
  const shows = ask.options.some((o) => o.show)
  const rows = !pics && !shows && ask.options.some(long)
  return (
    <>
      <div className="stage">
        <h2 className="ask">{ask.ask}</h2>
        {ask.sign ? <SignBoard {...ask.sign} /> : null}
        {ask.sound && !picked && (mute ? <Mute text={ask.sound.jp} /> : <LineButton text={ask.sound.jp} voice={ask.sound.voice} big />)}
        {!picked && ask.jp && (
          <p className="lf-asked">
            <Jp text={ask.jp} />
          </p>
        )}
        {!picked && ask.zh && (
          <p className="lf-asked">
            <Zh text={ask.zh} />
          </p>
        )}
        {!picked && ask.note && (
          <p className="lf-when">
            <Zh text={ask.note} />
          </p>
        )}
        {picked && (
          <div className="lf-after">
            {ask.after.jp && (
              <p>
                <Jp text={ask.after.jp} />
                <LineButton text={ask.after.jp} voice={ask.sound?.voice} />
              </p>
            )}
            {ask.after.zh && (
              <p className="soft">
                <Zh text={ask.after.zh} />
              </p>
            )}
            {ask.after.note && (
              <p className="lf-when">
                <Zh text={ask.after.note} />
              </p>
            )}
          </div>
        )}
      </div>
      <div className="panel ledge">
        <Buddy />
        <div className={`lf-options ${rows ? 'lf-rows' : ''} ${pics ? 'lf-pics' : ''} ${shows ? 'lf-shows' : ''}`}>
          {ask.options.map((o, i) => (
            <button key={i} className={`option ${picked && i === ask.answer ? 'right' : picked?.what === i ? 'wrong' : ''}`} disabled={!!picked} onClick={() => onPick(i)}>
              {o.pic && (
                <span className="pic" aria-hidden="true">
                  {o.pic}
                </span>
              )}
              {o.show && <b>{o.show}</b>}
              {o.jp && <Jp text={o.jp} />}
              {o.zh && (!o.jp || picked) && (
                <span className={o.jp ? 'lf-small' : ''}>
                  <Zh text={o.zh} />
                </span>
              )}
              {o.why && picked && (
                <span className="lf-small lf-why">
                  <Zh text={o.why} />
                </span>
              )}
              {picked?.what === i && picked.ok && <Burst />}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

/** The till's keys: type the price that was called out. */
function Keypad({ step, mute, picked, onEnter }: { step: Extract<LifeStep, { t: 'keys' }>; mute: boolean; picked: { ok: boolean; what: number | string } | null; onEnter: (digits: string) => void }) {
  const [typed, setTyped] = useState('')
  const alive = useAlive()
  const press = (d: string) => {
    if (picked || !alive.current) return
    cue('tap')
    setTyped((t) => (d === 'del' ? t.slice(0, -1) : (t + d).replace(/^0+/, '').slice(0, 7)))
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => (/^\d$/.test(e.key) ? press(e.key) : e.key === 'Backspace' ? press('del') : undefined)
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })
  const tidy = (s: string) => s.replace(/\B(?=(\d{3})+$)/g, ',')
  return (
    <>
      <div className="stage lf-till">
        <h2 className="ask">{step.ask}</h2>
        <output className={`lf-screen ${picked ? (picked.ok ? 'lf-screen-ok' : 'lf-screen-no') : ''}`} aria-live="polite">
          {typed ? tidy(typed) : '0'}
          <small>円</small>
        </output>
        {picked ? (
          <div className="lf-after">
            {!picked.ok && <p>是 {step.show}</p>}
            <p>
              <Jp text={step.after.jp} />
            </p>
          </div>
        ) : mute ? (
          <Mute text={step.sound.jp} />
        ) : (
          <button className="second lf-again" onClick={() => void sayLine(step.sound.jp, step.sound.voice)}>
            <Icon name="sound" />
            再聽一次
          </button>
        )}
      </div>
      <div className="panel ledge">
        <Buddy />
        <div className="lf-keys">
          {['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', '00'].map((d) => (
            <button key={d} className="option" disabled={!!picked} onClick={() => press(d)}>
              {d}
            </button>
          ))}
          <button className="option" aria-label="刪掉一個數字" disabled={!!picked} onClick={() => press('del')}>
            <Icon name="back" />
          </button>
        </div>
        {!picked && (
          <button className="main" disabled={!typed} onClick={() => onEnter(typed)}>
            就是這個價錢
          </button>
        )}
      </div>
    </>
  )
}
