import { useEffect, useRef, useState } from 'react'
import { WORDS, kanaOf, type Unit } from '../data/course'
import { clipOf, cue, load, playBuffer, say, stopAll } from '../lib/audio'
import type { Exercise } from '../lib/lesson'
import { loudness, record, type MicError, type Recording } from '../lib/recorder'
import { Icon, SayButton } from './bits'
import { Fox, type Mouth } from './Fox'
import { StrokeAnim, WritePad } from './Strokes'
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

/** Listen to the row once, then sing it over the band alone. */
export function SongIntro({ ex, unit, onNext }: Props<'song'> & { unit: Unit }) {
  const { song, state, part, note, line, play } = useSong('gojuon')
  const index = song.lines.findIndex((l) => l.row === ex.row)
  const l = song.lines[index]!
  const both = () => play([{ from: l.start, to: l.end, voice: true }, { from: l.start, to: l.end, voice: false }])
  useEffect(() => void both(), []) // eslint-disable-line react-hooks/exhaustive-deps
  const at = line === index && note ? l.notes.indexOf(note) : -1
  return (
    <>
      <div className="stage">
        <h2 className="ask">{part === 1 ? '換你唱' : '先聽一次'}</h2>
        <div className="fox-spot big-fox">
          <Fox color={unit.color} on={unit.on} crest={unit.kana[0]!.ch} mood={state === 'playing' ? 'sing' : 'still'} mouth={(part === 0 && (note?.v as Mouth)) || ''} />
        </div>
        <ol className="sing-row kana">
          {unit.kana.map((k, i) => (
            <li key={k.ch} className={i === at ? 'on' : ''}>
              {k.ch}
              <small>{k.id}</small>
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
        <button className="card card-big" aria-label="重看筆順" onClick={() => (setRun(run + 1), void say(ex.ch))}>
          <StrokeAnim ch={k.ch} origin={k.origin} run={run} />
        </button>
      </div>
      <div className="panel">
        <div className="fact">
          <strong className="romaji">{k.id}</strong>
          <SayButton text={k.ch} />
        </div>
        <p>{k.tip}</p>
        {k.sound && <p className="soft">發音：{k.sound}</p>}
        <Next onClick={onNext} />
      </div>
    </>
  )
}

export function WordCard({ ex, onNext }: Props<'word'>) {
  const w = WORDS.get(ex.word)!
  useSayOnce(ex.word)
  return (
    <>
      <div className="stage">
        <div className="card card-big card-word">
          <span className="corner kana">{w.kana[0]}</span>
          <span className="pic">{w.pic}</span>
          <strong className="kana">{w.kana}</strong>
        </div>
      </div>
      <div className="panel">
        <div className="fact">
          <span>
            <b className="mean">{w.zh}</b>
            {w.jp !== w.kana && w.jp !== w.zh && <span className="soft"> 漢字寫作 <span className="kana">{w.jp}</span></span>}
          </span>
          <SayButton text={w.kana} />
        </div>
        <Next onClick={onNext} />
      </div>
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
  const label = (o: string) => (picture ? WORDS.get(o)!.pic : ex.mode === 'kana-romaji' ? kanaOf(o).id : o)
  const pick = (o: string) => {
    if (picked) return
    setPicked(o)
    if (!bySound) void say(ex.answer)
    onAnswer(o === ex.answer, picture ? `${word!.kana}：${word!.zh}` : `${ex.answer} 唸 ${kanaOf(ex.answer).id}`)
  }
  return (
    <>
      <div className="stage">
        <h2 className="ask">{ASK[ex.mode]}</h2>
        {bySound ? (
          <SayButton text={ex.answer} big />
        ) : (
          <div className="card">
            <strong className={ex.mode === 'romaji-kana' ? 'romaji-big' : `kana ${picture ? 'word-big' : 'kana-big'}`}>{ex.mode === 'romaji-kana' ? kanaOf(ex.answer).id : ex.answer}</strong>
          </div>
        )}
      </div>
      <div className="panel">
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
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

/** The card game: hear the sound, slap the card. */
export function Karuta({ ex, onCall, onNext }: Props<'karuta'> & { onCall: (ch: string, ok: boolean) => void }) {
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
      cue('right')
      if (!missed) onCall(ch, true)
      setTaken([...taken, ch])
      setMissed(null)
      setAt(at + 1)
    } else {
      cue('wrong')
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
        <h2 className="ask">{call ? '聽聲音，拍下那張牌' : errors ? `拿到 ${ex.calls.length - errors} 張` : '全部拿到了'}</h2>
        {call ? <SayButton text={call} big /> : <Next onClick={onNext} />}
      </div>
      <div className="panel panel-tall">
        <div className="karuta">
          {ex.board.map((c) => (
            <button key={c} data-key={c} className={`tile kana ${taken.includes(c) ? 'gone' : ''} ${missed === c ? 'miss' : ''} ${missed && c === call ? 'tell' : ''}`} disabled={taken.includes(c)} onClick={() => tap(c)}>
              {c}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

export function Write({ ex, onAnswer }: Props<'write'>) {
  const k = kanaOf(ex.ch)
  useSayOnce(ex.ch)
  const twin = k.id === 'o' || k.id === 'wo'
  const title = ex.level === 0 ? '照著描一次' : ex.level === 1 ? '自己寫寫看' : ex.heard ? '聽到什麼就寫什麼' : '憑記憶寫出來'
  return (
    <div className="stage stage-write">
      <div className="write-ask">
        <h2 className="ask">{title}</h2>
        <p className="write-what">
          {ex.level < 2 && <span className="kana">{k.ch}</span>}
          {(!ex.heard || twin) && <span className="romaji">{k.id}</span>}
          <small>{k.script === 'h' ? '平假名' : '片假名'}</small>
          <SayButton text={ex.ch} />
        </p>
      </div>
      <WritePad ch={ex.ch} level={ex.level} onDone={(ok) => onAnswer(ok, `再練一次 ${k.ch}`)} />
    </div>
  )
}

export function Order({ ex, onAnswer }: Props<'order'>) {
  const [slots, setSlots] = useState<number[]>([])
  const [result, setResult] = useState<boolean | null>(null)
  const w = ex.word ? WORDS.get(ex.word)! : null
  useSayOnce(ex.word ?? null)
  const put = (i: number) => {
    if (result !== null || slots.includes(i)) return
    cue('tap')
    const next = [...slots, i]
    setSlots(next)
    if (next.length < ex.answer.length) return
    const ok = next.map((n) => ex.tiles[n]).join() === ex.answer.join()
    setResult(ok)
    if (w) void say(w.kana)
    onAnswer(ok, `正確順序：${ex.answer.join(w ? '' : ' ')}`)
  }
  return (
    <>
      <div className="stage">
        <h2 className="ask">{w ? '拼出這個字' : '照順序排好'}</h2>
        {w && (
          <div className="spell">
            <span className="pic">{w.pic}</span>
            <b>{w.zh}</b>
            <SayButton text={w.kana} />
          </div>
        )}
        <div className={`slots kana ${result === null ? '' : result ? 'right' : 'wrong'}`} aria-label="你的答案">
          {ex.answer.map((_, n) => (
            <button key={n} className="tile" disabled={slots[n] === undefined || result !== null} aria-label={slots[n] === undefined ? '空格' : `拿掉 ${ex.tiles[slots[n]!]}`} onClick={() => setSlots(slots.filter((_, x) => x !== n))}>
              {slots[n] === undefined ? '' : ex.tiles[slots[n]!]}
            </button>
          ))}
        </div>
      </div>
      <div className="panel">
        <div className="tiles">
          {ex.tiles.map((c, i) => (
            <button key={i} data-key={c} className={`tile kana ${slots.includes(i) ? 'used' : ''}`} disabled={slots.includes(i) || result !== null} onClick={() => put(i)}>
              {c}
            </button>
          ))}
        </div>
      </div>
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

/** Shadowing: hear it, record yourself, compare the two. The ear judges; a web app cannot do it reliably on iPhone. */
export function Speak({ ex, onNext }: Props<'speak'>) {
  const w = WORDS.get(ex.word)!
  const [model, setModel] = useState<number[]>([])
  const [mine, setMine] = useState<{ buffer: AudioBuffer; bars: number[]; from: number; to: number } | null>(null)
  const [phase, setPhase] = useState<'ready' | 'asking' | 'recording'>('ready')
  const [problem, setProblem] = useState('')
  const rec = useRef<Recording | null>(null)
  const alive = useRef(true)
  useSayOnce(ex.word)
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
  const toggle = async () => {
    if (phase === 'recording') return rec.current?.stop()
    if (phase === 'asking') return
    stopAll()
    setProblem('')
    setPhase('asking')
    try {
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
        playMine(m)
      }
    } catch (e) {
      if (alive.current) setProblem((e as MicError) === 'denied' ? '麥克風沒有開啟權限。到「設定」裡允許這個 App 使用麥克風，或先跟著唸就好。' : '這台裝置現在沒辦法錄音，先跟著唸就好。')
    }
    rec.current = null
    if (alive.current) setPhase('ready')
  }
  return (
    <>
      <div className="stage">
        <h2 className="ask">跟著說</h2>
        <div className="card card-word">
          <span className="pic">{w.pic}</span>
          <strong className="kana">{w.kana}</strong>
          <span className="soft">{w.zh}</span>
        </div>
      </div>
      <div className="panel">
        <Wave bars={model} label="示範" onPlay={() => void say(w.kana)} />
        <Wave bars={mine?.bars ?? []} label="你的" onPlay={mine ? () => playMine() : undefined} />
        <p className="note" aria-live="polite">
          {problem || (phase === 'recording' ? '說完再按一下' : mine ? '輪流聽聽看：拍數和長短像不像？' : '按下麥克風開始錄音。錄音只留在這支手機，離開這題就刪除。')}
        </p>
        <div className="row">
          <button className={`second mic ${phase}`} onClick={() => void toggle()}>
            <Icon name="mic" />
            {phase === 'recording' ? '停止' : mine ? '重錄' : '錄音'}
          </button>
          <Next onClick={onNext}>{mine ? '很像了' : '先跳過'}</Next>
        </div>
      </div>
    </>
  )
}

