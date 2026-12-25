import { useEffect, useRef, useState } from 'react'
import { cue, playBuffer, sayLine, stopAll } from '../../lib/audio'
import { loudness, record, type MicError, type Recording } from '../../lib/recorder'
import { askToHear, canHear, guesses } from '../../lib/speech'
import { matchLine, talkId, type LineGrade } from '../../lib/study/life'
import { plain, reading } from '../../lib/study/ruby'
import { finishStep, useStudy } from '../../lib/study/store'
import type { Scene } from '../../lib/study/types'
import { Icon, useSettling } from '../bits'
import { Fox } from '../Fox'
import { Lantern } from '../shrine'
import { Jp, Room, RubySwitch, Zh, moodOf, useAlive, type SceneProps } from './bits'

type TalkOf = Scene['talks'][number]
type TalkLine = TalkOf['lines'][number]
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
const voiceOf = (l: TalkLine) => (l.who === 'b' ? 'b' : 'a')
/** Says a line and gives it at least the time it takes to read: there may be no clip, and no voice on the phone. */
const speak = (l: TalkLine) => Promise.all([Promise.race([sayLine(l.jp, voiceOf(l)), wait(15000)]), wait(700 + reading(l.jp).length * 90)])

const Bubble = ({ line, scene, zh, live, onTap }: { line: TalkLine; scene: Scene; zh: boolean; live?: boolean; onTap: () => void }) => {
  const [open, setOpen] = useState(false)
  if (line.who === 'n')
    return (
      <li className="lf-told">
        <Jp text={line.jp} />
        {zh && <Zh text={line.zh} />}
      </li>
    )
  return (
    <li className={`lf-bubble lf-${line.who} ${live ? 'lf-live' : ''}`}>
      <span className="lf-face" aria-hidden="true">
        {line.who === 'a' ? <Fox face /> : <span className="pic">{scene.pic}</span>}
      </span>
      <div>
        <button onClick={onTap} aria-label={`${line.who === 'a' ? '你' : '對方'}：${plain(line.jp)}，播放`}>
          <Jp text={line.jp} />
          {zh && (
            <span className="lf-small">
              <Zh text={line.zh} />
            </span>
          )}
        </button>
        {line.tip && (
          <p className="lf-tip">
            {open ? (
              <Zh text={line.tip} />
            ) : (
              <button className="quiet" onClick={() => setOpen(true)}>
                這句的小提醒
              </button>
            )}
          </p>
        )}
      </div>
    </li>
  )
}

/** Keeps the newest line in sight. */
function useFollow(at: number) {
  const box = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (at >= 0) box.current?.children[at]?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }, [at])
  return box
}

/** Listen to a talk, then take part in it. */
export function Talk({ scene, onClose, onDone }: SceneProps) {
  const { done } = useStudy()
  const [pick, setPick] = useState(() => Math.max(0, scene.talks.findIndex((_, i) => !(talkId(scene, i) in done))))
  const [acting, setActing] = useState(false)
  const [zh, setZh] = useState(false)
  const [live, setLive] = useState(-1)
  const [running, setRunning] = useState(false)
  /** Whoever plays holds the current number; a newer one ends the older. */
  const turn = useRef(0)
  const box = useFollow(live)
  const talk = scene.talks[pick]!
  useEffect(() => () => void turn.current++, [])
  const halt = () => {
    turn.current++
    stopAll()
    setRunning(false)
  }
  const play = async (from: number, on: boolean) => {
    const mine = ++turn.current
    setRunning(on)
    for (let i = from; i < talk.lines.length; i++) {
      setLive(i)
      await speak(talk.lines[i]!)
      if (mine !== turn.current) return
      if (!on) break
      await wait(250)
      if (mine !== turn.current) return
    }
    setRunning(false)
    setLive(-1)
  }
  const finished = () => {
    finishStep(talkId(scene, pick))
    const left = scene.talks.findIndex((_, i) => i !== pick && !(talkId(scene, i) in done))
    setActing(false)
    if (left < 0) return onDone(100)
    cue('done')
    setPick(left)
  }
  if (acting) return <Act key={pick} scene={scene} talk={talk} onClose={() => setActing(false)} onDone={finished} last={scene.talks.every((_, i) => i === pick || talkId(scene, i) in done)} />
  return (
    <Room title="對話" color={scene.color} onClose={onClose} right={<div className="lf-toggles"><button className="lf-toggle" aria-pressed={zh} onClick={() => setZh(!zh)}>中文</button><RubySwitch /></div>}>
      <div className="lf-scroll">
        <div className="lf-talks">
          {scene.talks.map((t, i) => (
            <button key={t.title} aria-pressed={i === pick} onClick={() => (halt(), setLive(-1), setPick(i))}>
              <Lantern lit={talkId(scene, i) in done} />
              {t.title}
            </button>
          ))}
        </div>
        <p className="lf-when"><Zh text={talk.place} /></p>
        <ul className="lf-chat" ref={box}>
          {talk.lines.map((l, i) => (
            <Bubble key={`${pick}-${i}`} line={l} scene={scene} zh={zh} live={live === i} onTap={() => void play(i, false)} />
          ))}
        </ul>
      </div>
      <div className="panel ledge">
        <div className="row">
          <button className="second" onClick={() => (running ? halt() : void play(Math.max(0, live), true))}>
            <Icon name={running ? 'pause' : 'play'} />
            {running ? '暫停' : live > 0 ? '接著聽' : '從頭聽'}
          </button>
          <button className="main" onClick={() => (halt(), setActing(true))}>
            換你說
          </button>
        </div>
      </div>
    </Room>
  )
}

interface Mine {
  buffer: AudioBuffer
  from: number
  to: number
}
const GRADES = { clear: '說得很清楚，對方聽懂了！', close: '對方聽得懂，再順一點更好。', none: '沒聽出來。靠近手機，再說一次。' }

/** The other person speaks, the learner answers. Nothing here is graded: after any try, or none, the talk goes on. */
function Act({ scene, talk, onClose, onDone, last }: { scene: Scene; talk: TalkOf; onClose: () => void; onDone: () => void; last: boolean }) {
  const [at, setAt] = useState(0)
  const [shown, setShown] = useState(false)
  const [phase, setPhase] = useState<'ready' | 'asking' | 'recording' | 'judging'>('ready')
  const [mine, setMine] = useState<Mine | null>(null)
  const [grade, setGrade] = useState<LineGrade | null>(null)
  const [problem, setProblem] = useState('')
  const rec = useRef<Recording | null>(null)
  const alive = useAlive()
  const box = useFollow(at)
  const line = talk.lines[at]
  const yours = line?.who === 'a'
  useEffect(() => {
    if (!line || yours) return
    let here = true
    void speak(line).then(() => here && setAt(at + 1))
    return () => void (here = false)
  }, [at]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => rec.current?.stop(), [])
  const settling = useSettling(`${at} ${phase}`)
  const next = () => {
    stopAll()
    setShown(false)
    setMine(null)
    setGrade(null)
    setProblem('')
    setAt(at + 1)
  }
  /** Not while the microphone is open: it would take the example for the learner. */
  const hearLine = (l: TalkLine) => phase === 'ready' && void sayLine(l.jp, voiceOf(l))
  const playMine = (m = mine) => {
    if (!m) return
    stopAll()
    playBuffer(m.buffer, { offset: Math.max(0, m.from - 0.05), duration: m.to - m.from + 0.15 })
  }
  const judge = async (m: Mine) => {
    setPhase('judging')
    const { sampleRate } = m.buffer
    const part = m.buffer.getChannelData(0).slice(Math.max(0, Math.round((m.from - 0.3) * sampleRate)), Math.round((m.to + 0.3) * sampleRate))
    try {
      // All of the learner's lines are hints, never only the expected one.
      const hints = scene.talks.flatMap((t) => t.lines.filter((l) => l.who === 'a').map((l) => ({ jp: plain(l.jp) })))
      const g = matchLine(line!.jp, await guesses(hints, part, sampleRate))
      if (!alive.current) return
      setGrade(g)
      setShown(true)
      if (g.grade === 'clear' || g.grade === 'close') cue('right')
      else playMine(m)
    } catch {
      if (!alive.current) return
      setProblem('這次沒辦法辨識，自己聽聽看像不像。')
      setShown(true)
      playMine(m)
    }
  }
  const toggle = async () => {
    if (phase === 'recording') return rec.current?.stop()
    if (phase !== 'ready') return
    stopAll()
    setProblem('')
    setGrade(null)
    setPhase('asking')
    try {
      const judged = canHear && (await askToHear())
      const r = await record(15)
      rec.current = r
      if (!alive.current) {
        r.result.catch(() => {})
        return r.stop()
      }
      setPhase('recording')
      const buffer = await r.result
      if (!alive.current) return
      const { bars, from, to } = loudness(buffer.getChannelData(0), buffer.sampleRate, 8)
      if (!bars.length) setProblem('沒有錄到聲音，靠近手機再說一次。')
      else {
        const m = { buffer, from, to }
        setMine(m)
        if (judged) await judge(m)
        else {
          setShown(true)
          playMine(m)
        }
      }
    } catch (e) {
      if (alive.current) setProblem((e as MicError) === 'denied' ? '麥克風沒有開啟權限。到「設定」裡允許使用麥克風，或直接說出來，再按「我說了」。' : '這台裝置現在沒辦法錄音。直接說出來，再按「我說了」。')
    }
    rec.current = null
    if (alive.current) setPhase('ready')
  }
  const told =
    problem ||
    (phase === 'recording' ? '說完再按一下停止。' : phase === 'judging' ? '小狐狸在聽…' : grade ? (grade.grade === 'other' ? `聽成「${grade.text}」了。跟示範比比看，或直接繼續。` : GRADES[grade.grade]) : mine ? '輪流聽示範和自己的：停頓和語調像不像？' : at > 1 ? '' : canHear ? '看中文，用日文說。按錄音，小狐狸會聽聽看。' : '看中文，用日文說。錄音只留在這支手機。')
  return (
    <Room title="換你說" color={scene.color} onClose={onClose} right={<RubySwitch />}>
      <div className="lf-scroll">
        <p className="lf-when"><Zh text={talk.place} /></p>
        <ul className="lf-chat" ref={box}>
          {talk.lines.slice(0, yours ? at : at + 1).map((l, i) => (
            <Bubble key={i} line={l} scene={scene} zh live={i === at} onTap={() => hearLine(l)} />
          ))}
          {yours && (
            <li className="lf-cue">
              <p>
                <Zh text={line.zh} />
              </p>
              {shown ? (
                <Jp text={line.jp} />
              ) : (
                <button className="quiet" onClick={() => (setShown(true), hearLine(line))}>
                  {phase === 'ready' ? '看日文，聽示範' : '看日文'}
                </button>
              )}
            </li>
          )}
          {!line && <li className="lf-told">這段對話演完了。</li>}
        </ul>
      </div>
      <div className={`panel ledge ${settling}`}>
        {told && yours && (
          <div className="heard">
            {canHear && <Fox face mood={moodOf(grade)} />}
            <p className="note" aria-live="polite">
              {told}
            </p>
          </div>
        )}
        {mine && yours && phase === 'ready' && (
          <div className="row lf-compare">
            <button className="lf-toggle" onClick={() => void sayLine(line.jp)}>
              <Icon name="sound" />
              示範
            </button>
            <button className="lf-toggle" onClick={() => playMine()}>
              <Icon name="sound" />
              我的
            </button>
          </div>
        )}
        {yours ? (
          <div className="row">
            <button className={`second mic ${phase}`} disabled={phase === 'judging'} onClick={() => void toggle()}>
              <Icon name="mic" />
              {phase === 'recording' ? '停止' : mine ? '重錄' : '錄音'}
            </button>
            <button className="main" disabled={phase !== 'ready'} onClick={next}>
              {mine ? '繼續' : '我說了'}
            </button>
          </div>
        ) : line ? (
          <button className="second" onClick={() => (stopAll(), setAt(at + 1))}>
            對方說話中，跳過
          </button>
        ) : (
          <button className="main" onClick={onDone}>
            {last ? '完成對話' : '演下一段'}
          </button>
        )}
      </div>
    </Room>
  )
}
