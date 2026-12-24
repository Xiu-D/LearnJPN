import { useEffect, useRef, useState } from 'react'
import { KANA, UNITS, WORDS, hasTwin, kanaIn, kanaOf, sizeTwin, unitOf, type Unit, type Word } from '../data/course'
import { clipOf, cue, load, playBuffer, say, songWith, stopAll } from '../lib/audio'
import type { Exercise } from '../lib/lesson'
import { loudness, record, type MicError, type Recording } from '../lib/recorder'
import { askToHear, canJudge, hear, type Grade } from '../lib/speech'
import { Buddy, Icon, SayButton } from './bits'
import { Fox, type Mouth } from './Fox'
import { Burst } from './shrine'
import { Blend, StrokeAnim, WritePad } from './Strokes'
import { useSong } from './useSong'

type Of<T extends Exercise['t']> = Extract<Exercise, { t: T }>
interface Props<T extends Exercise['t']> {
  ex: Of<T>
  /** Reports the answer; `reveal` is shown after a mistake. */
  onAnswer: (ok: boolean, reveal: string) => void
  onNext: () => void
}

const useSayOnce = (text: string | null) =>
  useEffect(() => {
    if (text) void say(text)
  }, [text])

const Next = ({ onClick, children = '繼續' }: { onClick: () => void; children?: React.ReactNode }) => (
  <button className="main" onClick={onClick}>
    {children}
  </button>
)

/** What is being asked hangs from the gate's beam on two cords. */
const Hang = ({ children }: { children: React.ReactNode }) => <div className="hang">{children}</div>
const Panel = ({ tall, children }: { tall?: boolean; children: React.ReactNode }) => (
  <div className={`panel ledge ${tall ? 'panel-tall' : ''}`}>
    <Buddy />
    {children}
  </div>
)

/** Listen to the row once, then sing it over the band alone. */
export function SongIntro({ ex, unit, onNext }: Props<'song'> & { unit: Unit }) {
  const { song, state, part, note, play } = useSong(songWith(ex.row))
  const lines = song.lines.filter((l) => l.row === ex.row)
  const span = { from: lines[0]!.start, to: lines.at(-1)!.end }
  const both = () => play([{ ...span, voice: true }, { ...span, voice: false }])
  useEffect(() => void both(), []) // eslint-disable-line react-hooks/exhaustive-deps
  const now = note && KANA.get(note.x)?.id
  return (
    <>
      <div className="stage">
        <h2 className="ask">{part === 1 ? '換你唱' : '先聽一次'}</h2>
        <div className={`fox-spot big-fox ${unit.kind === 'blend' ? 'big-fox-less' : ''}`}>
          <Fox color={unit.color} on={unit.on} crest={unit.kana[0]!.ch} mood={state === 'playing' ? 'sing' : 'still'} mouth={(part === 0 && (note?.v as Mouth)) || ''} />
        </div>
        <ol className={`sing-row kana ${unit.kind === 'blend' ? 'sing-grid' : ''}`}>
          {unit.kana.map((k) => (
            <li key={k.ch} className={k.id === now ? 'on' : ''}>
              {k.ch}
              <small>{k.romaji}</small>
            </li>
          ))}
        </ol>
      </div>
      <div className="panel">
        {state === 'failed' && <p className="note">歌曲還沒下載好，連上網路後再試一次。</p>}
        <button className="second" onClick={() => void both()}>
          再唱一次
        </button>
        <Next onClick={onNext} />
      </div>
    </>
  )
}

export function Meet({ ex, onNext }: Props<'meet'>) {
  const k = kanaOf(ex.ch)
  const [run, setRun] = useState(0)
  useSayOnce(ex.ch)
  return (
    <>
      <div className="stage">
        <Hang>
          <button className="card card-big" aria-label="重看筆順" onClick={() => (setRun(run + 1), void say(ex.ch))}>
            <StrokeAnim ch={k.ch} origin={k.origin} run={run} />
          </button>
        </Hang>
      </div>
      <Panel>
        <div className="fact">
          <strong className="romaji">{k.romaji}</strong>
          <SayButton text={k.ch} />
        </div>
        <p>{k.tip}</p>
        {k.sound && <p className="soft">發音：{k.sound}</p>}
        <Next onClick={onNext} />
      </Panel>
    </>
  )
}

/** Lets a long word such as コミュニケーション shrink to stay on one line. */
const fit = (text: string) => ({ '--letters': text.length }) as React.CSSProperties
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/** A few kana at once, because one rule makes them all from kana already known. Plays through them, then they can be tapped. */
export function Rule({ ex, onNext }: Props<'rule'>) {
  const [at, setAt] = useState(0)
  const [run, setRun] = useState(0)
  const job = useRef(0)
  const k = kanaOf(ex.list[at]!)
  const unit = unitOf(k.ch)
  const show = async (i: number) => {
    setAt(i)
    setRun((r) => r + 1)
    const mine = job.current
    // Say it once the letters have come together.
    await wait(900)
    if (mine === job.current) await Promise.all([say(ex.list[i]!), wait(1200)])
  }
  useEffect(() => {
    const mine = ++job.current
    void (async () => {
      for (let i = 0; i < ex.list.length && mine === job.current; i++) await show(i)
    })()
    return () => void job.current++
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ex])
  return (
    <>
      <div className="stage">
        <Hang>
          <div className="card card-big">{unit.kind === 'blend' ? <Blend ch={k.ch} run={run} /> : <StrokeAnim ch={k.ch} onto={k.from} run={run} />}</div>
        </Hang>
      </div>
      <Panel>
        <ul className="rule-row">
          {ex.list.map((c, i) => (
            <li key={c}>
              <button aria-pressed={i === at} onClick={() => (job.current++, void show(i))}>
                <span className="kana">{c}</span>
                <small>{kanaOf(c).romaji}</small>
              </button>
            </li>
          ))}
        </ul>
        <p>{unit.rule}</p>
        <p className="soft rule-sound">{k.sound}</p>
        <Next onClick={onNext} />
      </Panel>
    </>
  )
}

export function WordCard({ ex, onNext }: Props<'word'>) {
  const w = WORDS.get(ex.word)!
  const first = kanaIn(w.kana)[0]!
  const twin = sizeTwin(w)
  useSayOnce(ex.word)
  return (
    <>
      <div className="stage">
        <Hang>
          <div className="card card-big card-word">
            <span className={`corner kana ${first.length > 1 ? 'corner-two' : ''}`}>{first}</span>
            <span className="pic">{w.pic}</span>
            <strong className="kana" style={fit(w.kana)}>
              {w.kana}
            </strong>
          </div>
        </Hang>
      </div>
      <Panel>
        <div className="fact">
          <span>
            <b className="mean">{w.zh}</b>
            {w.jp !== w.kana && w.jp !== w.zh && <span className="soft"> 漢字寫作 <span className="kana">{w.jp}</span></span>}
          </span>
          <SayButton text={w.kana} />
        </div>
        {twin && (
          <p className="note">
            看清楚字的大小：<span className="kana">{twin.kana}</span> 是{twin.zh}。
          </p>
        )}
        <Next onClick={onNext} />
      </Panel>
    </>
  )
}

const ASK: Record<Of<'choice'>['mode'], string> = {
  'kana-romaji': '怎麼唸？',
  'romaji-kana': '是哪一個？',
  'sound-kana': '聽到哪一個？',
  'word-picture': '是什麼意思？',
  'sound-picture': '聽到什麼？',
}

export function Choice({ ex, onAnswer }: Props<'choice'>) {
  const [picked, setPicked] = useState<string | null>(null)
  const bySound = ex.mode.startsWith('sound')
  const picture = ex.mode.endsWith('picture')
  const word = WORDS.get(ex.answer)
  useSayOnce(bySound ? ex.answer : null)
  const label = (o: string) => (picture ? WORDS.get(o)!.pic : ex.mode === 'kana-romaji' ? kanaOf(o).romaji : o)
  const pick = (o: string) => {
    if (picked) return
    setPicked(o)
    if (!bySound) void say(ex.answer)
    onAnswer(o === ex.answer, picture ? `${word!.kana}：${word!.zh}` : `${ex.answer} 唸 ${kanaOf(ex.answer).romaji}`)
  }
  return (
    <>
      <div className="stage">
        <Hang>
          <div className={`card card-ask ${picked === null ? '' : 'swing'}`}>
            <h2 className="ask">{ASK[ex.mode]}</h2>
            {bySound ? (
              <SayButton text={ex.answer} big />
            ) : (
              <strong style={fit(ex.answer)} className={ex.mode === 'romaji-kana' ? 'romaji-big' : `kana ${picture ? 'word-big' : ex.answer.length > 1 ? 'kana-big kana-two' : 'kana-big'}`}>
                {ex.mode === 'romaji-kana' ? kanaOf(ex.answer).romaji : ex.answer}
              </strong>
            )}
          </div>
        </Hang>
      </div>
      <Panel>
        <div className={`options ${picture ? 'options-pic' : ''}`}>
          {ex.options.map((o) => (
            <button
              key={o}
              className={`option ${ex.mode === 'kana-romaji' ? '' : 'kana'} ${picked && o === ex.answer ? 'right' : picked === o ? 'wrong' : ''}`}
              aria-label={picture ? WORDS.get(o)!.zh : undefined}
              disabled={picked !== null}
              data-key={o}
              onClick={() => pick(o)}
            >
              {label(o)}
              {picked === o && o === ex.answer && <Burst />}
            </button>
          ))}
        </div>
      </Panel>
    </>
  )
}

/** The card game: hear the sound, slap the card. */
export function Karuta({ ex, onTap, onCall, onNext }: Props<'karuta'> & { /** Every tap; `counts` is false once the card has been shown. */ onTap: (ok: boolean, counts?: boolean) => void; /** The first tap for each call. */ onCall: (ch: string, ok: boolean) => void }) {
  const [at, setAt] = useState(0)
  const [taken, setTaken] = useState<string[]>([])
  const [missed, setMissed] = useState<string | null>(null)
  const [errors, setErrors] = useState(0)
  const call = ex.calls[at]
  useEffect(() => {
    if (!call) return
    const t = setTimeout(() => void say(call), at ? 450 : 0)
    return () => clearTimeout(t)
  }, [call, at])
  const tap = (ch: string) => {
    if (!call || taken.includes(ch)) return
    if (ch === call) {
      onTap(true, !missed)
      if (!missed) onCall(ch, true)
      setTaken([...taken, ch])
      setMissed(null)
      setAt(at + 1)
    } else {
      onTap(false)
      if (!missed) {
        onCall(call, false)
        setErrors(errors + 1)
      }
      setMissed(ch)
      void say(call)
    }
  }
  return (
    <>
      <div className="stage stage-low">
        <Hang>
          <div className="card card-ask">
            <h2 className="ask">{call ? '聽聲音，拍下那張牌' : errors ? `拿到 ${ex.calls.length - errors} 張` : '全部拿到了'}</h2>
            {call ? <SayButton text={call} big /> : <Next onClick={onNext} />}
          </div>
        </Hang>
      </div>
      <Panel tall>
        <div className="karuta">
          {ex.board.map((c) => (
            <span key={c}>
              <button data-key={c} className={`tile kana ${taken.includes(c) ? 'gone' : ''} ${missed === c ? 'miss' : ''} ${missed && c === call ? 'tell' : ''}`} disabled={taken.includes(c)} onClick={() => tap(c)}>
                {c}
              </button>
              {taken.includes(c) && <Burst />}
            </span>
          ))}
        </div>
      </Panel>
    </>
  )
}

export function Write({ ex, onAnswer }: Props<'write'>) {
  const k = kanaOf(ex.ch)
  useSayOnce(ex.ch)
  // お and を, or じ and ぢ, sound the same: say which one is meant.
  const twin = hasTwin(k.ch)
  const title = ex.level === 0 ? '照著描一次' : ex.level === 1 ? '自己寫寫看' : ex.heard ? '聽到什麼就寫什麼' : '憑記憶寫出來'
  return (
    <div className="stage stage-write">
      <div className="write-ask">
        <h2 className="ask">
          {title}
          <small>
            {k.script === 'h' ? '平假名' : '片假名'}
            {twin && (
              <>
                ，<span className="kana">{unitOf(k.ch).name}</span>
              </>
            )}
          </small>
        </h2>
        <p className="write-what">
          {ex.level < 2 && <span className="kana">{k.ch}</span>}
          {(!ex.heard || twin) && <span className="romaji">{k.romaji}</span>}
          <SayButton text={ex.ch} />
        </p>
      </div>
      <Panel>
        <WritePad ch={ex.ch} level={ex.level} onDone={(ok) => onAnswer(ok, `再練一次 ${k.ch}`)} />
      </Panel>
    </div>
  )
}

export function Order({ ex, onAnswer }: Props<'order'>) {
  const [slots, setSlots] = useState<number[]>([])
  const [result, setResult] = useState<boolean | null>(null)
  const w = ex.word ? WORDS.get(ex.word)! : null
  const spoken = ex.word ?? ex.sound
  useSayOnce(spoken ?? null)
  const put = (i: number) => {
    if (result !== null || slots.includes(i)) return
    cue('tap')
    const next = [...slots, i]
    setSlots(next)
    if (next.length < ex.answer.length) return
    const ok = next.map((n) => ex.tiles[n]).join() === ex.answer.join()
    setResult(ok)
    if (spoken) void say(spoken)
    onAnswer(ok, `正確順序：${ex.answer.join(w ? '' : ' ')}${ex.sound ? '，後面要用小字' : ''}`)
  }
  return (
    <>
      <div className="stage">
        <Hang>
          <div className={`card card-ask ${result === null ? '' : 'swing'}`}>
            <h2 className="ask">{w ? '拼出這個字' : ex.sound ? '拼出這個音' : '照順序排好'}</h2>
            {w && (
              <div className="spell">
                <span className="pic">{w.pic}</span>
                <b>{w.zh}</b>
                <SayButton text={w.kana} />
              </div>
            )}
            {ex.sound && (
              <div className="spell">
                <b className="romaji">{kanaOf(ex.sound).romaji}</b>
                <SayButton text={ex.sound} />
              </div>
            )}
          </div>
        </Hang>
        <div className={`slots kana ${result === null ? '' : result ? 'right' : 'wrong'}`} aria-label="你的答案">
          {ex.answer.map((_, n) => (
            <button key={n} className="tile" disabled={slots[n] === undefined || result !== null} aria-label={slots[n] === undefined ? '空格' : `拿掉 ${ex.tiles[slots[n]!]}`} onClick={() => setSlots(slots.filter((_, x) => x !== n))}>
              {slots[n] === undefined ? '' : ex.tiles[slots[n]!]}
            </button>
          ))}
          {result && <Burst />}
        </div>
      </div>
      <Panel>
        <div className="tiles">
          {ex.tiles.map((c, i) => (
            <button key={i} data-key={c} className={`tile kana ${slots.includes(i) ? 'used' : ''}`} disabled={slots.includes(i) || result !== null} onClick={() => put(i)}>
              {c}
            </button>
          ))}
        </div>
      </Panel>
    </>
  )
}

const BARS = 36
const Wave = ({ bars, label, onPlay }: { bars: number[]; label: string; onPlay?: () => void }) => (
  <button className="wave" disabled={!onPlay} onClick={onPlay}>
    <span>{label}</span>
    <span className="wave-bars" aria-hidden="true">
      {Array.from({ length: BARS }, (_, i) => (
        <i key={i} style={{ height: `${Math.max(6, (bars[i] ?? 0) * 100)}%` }} />
      ))}
    </span>
  </button>
)

const GRADES: Record<Exclude<Grade['grade'], 'other'>, string> = {
  clear: '聽得很清楚！',
  close: '聽得出來，再清楚一點更好。',
  none: '沒聽出來。靠近手機，慢慢說一次。',
}
/** iOS often mishears two-mora words, even said well, so a miss there is no proof of a mistake. */
const isShort = (w: Word) => kanaIn(w.kana).length < 3
const moodOf = (g: Grade | null, w: Word) => (g?.grade === 'clear' ? 'happy' : g?.grade === 'other' && !isShort(w) ? 'fall' : 'still')

/**
 * Say a word: after a model, or from a picture alone. The iPhone app tells which word it heard; elsewhere the ear judges.
 * Recognition makes mistakes, so it never blocks the lesson and grades no card.
 */
export function Speak({ ex, onNext, onHeard }: Props<'speak'> & { /** The phone understood the word. */ onHeard: () => void }) {
  const w = WORDS.get(ex.word)!
  const judged = canJudge(w)
  const [model, setModel] = useState<number[]>([])
  const [mine, setMine] = useState<{ buffer: AudioBuffer; bars: number[]; from: number; to: number } | null>(null)
  const [phase, setPhase] = useState<'ready' | 'asking' | 'recording' | 'judging'>('ready')
  const [problem, setProblem] = useState('')
  const [grade, setGrade] = useState<Grade | null>(null)
  const [open, setOpen] = useState(!ex.recall)
  const rec = useRef<Recording | null>(null)
  const alive = useRef(true)
  useSayOnce(ex.recall ? null : ex.word)
  useEffect(() => {
    alive.current = true
    load(clipOf(ex.word)).then((b) => alive.current && setModel(loudness(b.getChannelData(0), b.sampleRate, BARS).bars), () => {})
    return () => {
      alive.current = false
      rec.current?.stop()
    }
  }, [ex.word])
  const playMine = (m = mine) => {
    if (!m) return
    stopAll()
    playBuffer(m.buffer, { offset: Math.max(0, m.from - 0.05), duration: m.to - m.from + 0.15 })
  }
  const show = () => {
    setOpen(true)
    void say(w.kana)
  }
  const judge = async (m: NonNullable<typeof mine>) => {
    setPhase('judging')
    const { sampleRate } = m.buffer
    const part = m.buffer.getChannelData(0).slice(Math.max(0, Math.round((m.from - 0.3) * sampleRate)), Math.round((m.to + 0.3) * sampleRate))
    try {
      const g = await hear(w, UNITS.find((u) => u.words.includes(w))!.words, part, sampleRate)
      if (!alive.current) return
      setGrade(g)
      if (g.grade === 'clear' || g.grade === 'close') {
        onHeard()
        setOpen(true)
      } else if (g.grade === 'other') playMine(m)
    } catch {
      if (!alive.current) return
      setProblem('這次沒辦法辨識，自己聽聽看像不像。')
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
      const judging = judged && (await askToHear())
      const r = await record(5)
      rec.current = r
      if (!alive.current) {
        r.result.catch(() => {})
        return r.stop()
      }
      setPhase('recording')
      const buffer = await r.result
      if (!alive.current) return
      const shape = loudness(buffer.getChannelData(0), buffer.sampleRate, BARS)
      if (!shape.bars.length) setProblem('沒有錄到聲音，靠近手機再說一次。')
      else {
        const m = { buffer, ...shape }
        setMine(m)
        if (judging) await judge(m)
        else {
          if (judged) setProblem('語音辨識沒有開啟權限，先自己聽聽看。要開啟的話，到 iPhone 的「設定」找這個 App。')
          playMine(m)
        }
      }
    } catch (e) {
      if (alive.current) setProblem((e as MicError) === 'denied' ? '麥克風沒有開啟權限。到「設定」裡允許這個 App 使用麥克風，或先跟著唸就好。' : '這台裝置現在沒辦法錄音，先跟著唸就好。')
    }
    rec.current = null
    if (alive.current) setPhase('ready')
  }
  const passed = grade?.grade === 'clear' || grade?.grade === 'close'
  const hint = judged ? '按下錄音，說完再按一下。' : '按下麥克風開始錄音。錄音只留在這支手機，離開這題就刪除。'
  return (
    <>
      <div className="stage">
        <Hang>
          <div className="card card-ask card-word">
            <h2 className="ask">{ex.recall ? '看圖說日文' : '跟著說'}</h2>
            <span className="pic">{w.pic}</span>
            {open && (
              <strong className="kana" style={fit(w.kana)}>
                {w.kana}
              </strong>
            )}
            <span className="soft">{w.zh}</span>
          </div>
        </Hang>
      </div>
      <Panel>
        {open ? (
          <Wave bars={model} label="示範" onPlay={() => void say(w.kana)} />
        ) : (
          <button className="wave" onClick={show}>
            <span className="wave-open">想不起來，看答案</span>
          </button>
        )}
        <Wave bars={mine?.bars ?? []} label="你的" onPlay={mine ? () => playMine() : undefined} />
        <div className={`heard ${passed ? 'heard-ok' : ''}`}>
          {judged && <Fox face mood={moodOf(grade, w)} />}
          <p className="note" aria-live="polite">
            {problem ||
              (phase === 'recording'
                ? '說完再按一下'
                : phase === 'judging'
                  ? '小狐狸在聽…'
                  : grade
                    ? grade.grade === 'other'
                      ? `聽成「${grade.text}」了。${isShort(w) ? '短的字手機容易聽錯，' : ''}${open ? '跟示範比比看，再試一次。' : '再想一下，或看答案。'}`
                      : GRADES[grade.grade]
                    : mine
                      ? '輪流聽聽看：拍數和長短像不像？'
                      : hint)}
          </p>
        </div>
        <div className="row">
          <button className={`second mic ${phase}`} disabled={phase === 'judging'} onClick={() => void toggle()}>
            <Icon name="mic" />
            {phase === 'recording' ? '停止' : mine ? '重錄' : '錄音'}
          </button>
          <Next onClick={onNext}>{passed ? '繼續' : mine && !judged ? '很像了' : '先跳過'}</Next>
        </div>
      </Panel>
    </>
  )
}
