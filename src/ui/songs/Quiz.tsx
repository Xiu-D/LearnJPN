import { useEffect, useMemo, useRef, useState } from 'react'
import { cue, say, stopAll } from '../../lib/audio'
import { buildQuiz, type Question, type Track } from '../../lib/songs'
import { notesOf } from '../../lib/songs-store'
import { answered, songDone } from '../../lib/store'
import { SayButton } from '../bits'
import { Fox } from '../Fox'
import { Bar } from './Player'
import { lookOf } from './Sleeve'

const ASK: Record<Question['t'], string> = { mean: '這個字是什麼意思？', sound: '聽到哪一個？', spell: '拼出這個字' }

export function Quiz({ track, onBack, onSong }: { track: Track; onBack: () => void; onSong: () => void }) {
  const [round, setRound] = useState<{ n: number; weak: string[] }>({ n: 0, weak: [] })
  const list = useMemo(() => {
    const { taps } = notesOf(track.id)
    // Words that got away in the song, or in the last quiz, come first.
    const weak = round.n ? round.weak : track.words.filter((w) => !(w.kana in taps)).map((w) => w.kana)
    return buildQuiz(track, new Set(weak), Math.random)
  }, [track, round])
  const [at, setAt] = useState(0)
  const [ok, setOk] = useState<boolean | null>(null)
  const [missed, setMissed] = useState<string[]>([])
  const streak = useRef(0)
  const timer = useRef(0)
  const q = list[at]
  useEffect(() => () => (clearTimeout(timer.current), stopAll()), [])

  const next = () => {
    clearTimeout(timer.current)
    setOk(null)
    setAt(at + 1)
    if (at + 1 === list.length) {
      cue('done')
      songDone(track.id, (p) => ({ quiz: Math.max(p.quiz, Math.round((100 * (list.length - missed.length)) / list.length)) }))
    }
  }
  const answer = (right: boolean) => {
    if (ok !== null || !q) return
    streak.current = right ? streak.current + 1 : 0
    cue(right ? 'right' : 'wrong', streak.current)
    answered(null, right)
    setOk(right)
    if (right) timer.current = window.setTimeout(() => nextRef.current(), 1300)
    else setMissed([...missed, q.word.kana])
  }
  const nextRef = useRef(next)
  nextRef.current = next

  if (!q) {
    const right = list.length - missed.length
    return (
      <main className="sg-stage" style={lookOf(track)}>
        <Bar track={track} title="小考" onBack={onBack} />
        <div className="stage">
          <span className="sg-fox-big">
            <Fox mood="happy" stage={missed.length ? 2 : 3} color={track.look.field} on={track.look.on} />
          </span>
          <h2 className="sg-score">
            {list.length} 題答對 {right} 題
          </h2>
        </div>
        <div className="panel">
          {missed.length > 0 && (
            <ul className="sg-chips kana">
              {missed.map((k) => (
                <li key={k}>
                  <button onClick={() => void say(k)}>
                    {k} <small>{track.words.find((w) => w.kana === k)!.zh}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button className="main" onClick={onSong}>
            回到歌裡再抓一次
          </button>
          <button
            className="second"
            onClick={() => {
              setRound({ n: round.n + 1, weak: missed })
              setAt(0)
              setMissed([])
              streak.current = 0
            }}
          >
            再考一次
          </button>
        </div>
      </main>
    )
  }
  return (
    <main className="sg-stage" style={lookOf(track)}>
      <Bar track={track} title="小考" onBack={onBack}>
        <span className="sg-count">
          <b>{at + 1}</b> / {list.length}
        </span>
      </Bar>
      {/* data-q lets tools/e2e.mjs know the right answer. */}
      <Ask key={`${round.n}-${at}`} q={q} ok={ok} onAnswer={answer} />
      {ok !== null && (
        <footer className={`sg-verdict ${ok ? 'right' : ''}`} role="status">
          <p>
            <strong>{ok ? '答對了' : '再記一次'}</strong>
            {!ok && (
              <span>
                <span className="kana">{q.word.kana}</span> 是「{q.word.zh}」
              </span>
            )}
          </p>
          <button className="main" onClick={next}>
            繼續
          </button>
        </footer>
      )}
    </main>
  )
}

function Ask({ q, ok, onAnswer }: { q: Question; ok: boolean | null; onAnswer: (ok: boolean) => void }) {
  const [picked, setPicked] = useState<string | null>(null)
  const [slots, setSlots] = useState<number[]>([])
  const [help, setHelp] = useState(false)
  const { word } = q
  useEffect(() => {
    if (q.t === 'sound') void say(word.kana)
  }, [q, word])
  const pick = (kana: string) => {
    if (picked) return
    setPicked(kana)
    if (q.t === 'mean') void say(word.kana)
    onAnswer(kana === word.kana)
  }
  const put = (i: number) => {
    if (q.t !== 'spell' || ok !== null || slots.includes(i)) return
    const now = [...slots, i]
    setSlots(now)
    if (now.length < q.answer.length) return cue('tap')
    void say(word.kana)
    onAnswer(now.map((x) => q.tiles[x]).join() === q.answer.join())
  }
  return (
    <>
      <div className="stage" data-q={JSON.stringify({ t: q.t, word: word.kana, answer: q.t === 'spell' ? q.answer : undefined })}>
        <h2 className="sg-ask">{ASK[q.t]}</h2>
        {q.t === 'mean' && (
          <div className="card">
            <strong className="kana sg-word" style={{ '--n': word.kana.length } as React.CSSProperties}>
              {word.kana}
            </strong>
          </div>
        )}
        {q.t === 'sound' && (
          <>
            <SayButton text={word.kana} big />
            {/* Clips can be missing, and phones muted. */}
            {help ? <p>意思是「{word.zh}」</p> : <button className="quiet" onClick={() => setHelp(true)}>聽不到，看中文</button>}
          </>
        )}
        {q.t === 'spell' && (
          <>
            <p className="sg-clue">
              {word.pic && <span className="pic">{word.pic}</span>}
              {word.zh}
            </p>
            <div className={`sg-slots kana ${ok === null ? '' : ok ? 'right' : 'wrong'}`} aria-label="你的答案">
              {q.answer.map((_, n) => (
                <button key={n} className={slots[n] === undefined ? 'empty' : ''} disabled={ok !== null || slots[n] === undefined} aria-label={slots[n] === undefined ? '空格' : `拿掉 ${q.tiles[slots[n]!]}`} onClick={() => setSlots(slots.filter((_, x) => x !== n))}>
                  {slots[n] === undefined ? '' : q.tiles[slots[n]!]}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      <div className="panel">
        {q.t === 'spell' ? (
          <div className="sg-tiles kana">
            {q.tiles.map((c, i) => (
              <button key={i} className="tile" data-key={c} disabled={slots.includes(i) || ok !== null} onClick={() => put(i)}>
                {c}
              </button>
            ))}
          </div>
        ) : (
          <div className="sg-options">
            {q.options.map((o) => (
              <button key={o.kana} data-key={o.kana} disabled={picked !== null} className={`option ${q.t === 'sound' ? 'kana' : ''} ${picked && o.kana === word.kana ? 'right' : picked === o.kana ? 'wrong' : ''}`} onClick={() => pick(o.kana)}>
                {q.t === 'sound' ? o.kana : o.zh}
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  )
}
