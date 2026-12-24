import { useEffect, useMemo, useRef, useState } from 'react'
import { cue, say, stopAll } from '../../lib/audio'
import { buildQuiz, type Question, type Track } from '../../lib/songs'
import { notesOf } from '../../lib/songs-store'
import { answered, getState, songDone, tailsOf } from '../../lib/store'
import { SayButton } from '../bits'
import { Hang, Panel } from '../exercises'
import { Fox } from '../Fox'
import { Party } from '../Session'
import { Burst, View } from '../shrine'
import { Frame, useStreak } from './Player'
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
  const { cheer, react, calm, restart } = useStreak()
  const timer = useRef(0)
  const q = list[at]
  useEffect(() => () => (clearTimeout(timer.current), stopAll()), [])

  const next = () => {
    clearTimeout(timer.current)
    setOk(null)
    calm()
    setAt(at + 1)
    if (at + 1 === list.length) {
      cue('done')
      songDone(track.id, (p) => ({ quiz: Math.max(p.quiz, Math.round((100 * (list.length - missed.length)) / list.length)) }))
    }
  }
  const nextRef = useRef(next)
  nextRef.current = next
  const answer = (right: boolean) => {
    if (ok !== null || !q) return
    react(right)
    answered(null, right)
    setOk(right)
    if (right) timer.current = window.setTimeout(() => nextRef.current(), 1300)
    else setMissed([...missed, q.word.kana])
  }

  if (!q)
    return (
      <main className="session finish dusk" style={lookOf(track)}>
        <View gates={false} />
        <Party size={missed.length ? 1 : 3} />
        <div className="stage">
          <div className="rite rite-free">
            <span className="rite-fox">
              <Fox mood="happy" tails={tailsOf(getState())} color={track.look.field} on={track.look.on} />
            </span>
          </div>
          <h1 className="sg-score">
            {list.length} 題答對 {list.length - missed.length} 題
          </h1>
        </div>
        <div className="panel">
          {missed.length > 0 && (
            <>
              <p>這些再多看一眼：</p>
              <ul className="missed kana">
                {missed.map((k) => (
                  <li key={k}>
                    {k} <small>{track.words.find((w) => w.kana === k)!.zh}</small>
                  </li>
                ))}
              </ul>
            </>
          )}
          <button className="main" onClick={onSong}>
            回到歌裡再抓一次
          </button>
          <div className="sg-two">
            <button
              className="second"
              onClick={() => {
                setRound({ n: round.n + 1, weak: missed })
                setAt(0)
                setMissed([])
                restart()
              }}
            >
              再考一次
            </button>
            <button className="second" onClick={onBack}>
              完成
            </button>
          </div>
        </div>
      </main>
    )
  return (
    <Frame
      track={track}
      title="小考"
      onBack={onBack}
      cheer={cheer}
      end={
        <span className="sg-count">
          <b>{at + 1}</b> / {list.length}
        </span>
      }
      foot={
        ok !== null && (
          <footer className={`verdict ${ok ? 'verdict-ok' : ''}`} role="status">
            <p>
              <strong>{ok ? '答對了' : '再記一次'}</strong>
              {ok ? (
                cheer.streak > 1 && <span className="streak">連對 {cheer.streak} 題</span>
              ) : (
                <span>
                  <span className="kana">{q.word.kana}</span> 是「{q.word.zh}」
                </span>
              )}
            </p>
            <button className="main" onClick={next}>
              繼續
            </button>
          </footer>
        )
      }
    >
      <Ask key={`${round.n}-${at}`} q={q} ok={ok} onAnswer={answer} />
    </Frame>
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
      {/* data-q lets tools/e2e.mjs know the right answer. */}
      <div className="stage" data-q={JSON.stringify({ t: q.t, word: word.kana, answer: q.t === 'spell' ? q.answer : undefined })}>
        <Hang>
          <div className={`card card-ask ${ok === null ? '' : 'swing'}`}>
            <h2 className="ask">{ASK[q.t]}</h2>
            {q.t === 'mean' && (
              <strong className="kana word-big" style={{ '--letters': word.kana.length } as React.CSSProperties}>
                {word.kana}
              </strong>
            )}
            {q.t === 'sound' && (
              <>
                <SayButton text={word.kana} big />
                {/* Clips can be missing, and phones muted. */}
                {help ? (
                  <p className="sg-help">意思是「{word.zh}」</p>
                ) : (
                  <button className="quiet sg-help" onClick={() => setHelp(true)}>
                    聽不到，看中文
                  </button>
                )}
              </>
            )}
            {q.t === 'spell' && (
              <div className="spell">
                {word.pic && <span className="pic">{word.pic}</span>}
                <b>{word.zh}</b>
              </div>
            )}
          </div>
        </Hang>
        {q.t === 'spell' && (
          <div className={`slots kana ${ok === null ? '' : ok ? 'right' : 'wrong'}`} aria-label="你的答案">
            {q.answer.map((_, n) => (
              <button key={n} className="tile" disabled={ok !== null || slots[n] === undefined} aria-label={slots[n] === undefined ? '空格' : `拿掉 ${q.tiles[slots[n]!]}`} onClick={() => setSlots(slots.filter((_, x) => x !== n))}>
                {slots[n] === undefined ? '' : q.tiles[slots[n]!]}
              </button>
            ))}
            {ok && <Burst />}
          </div>
        )}
      </div>
      <Panel>
        {q.t === 'spell' ? (
          <div className="tiles">
            {q.tiles.map((c, i) => (
              <button key={i} className={`tile kana ${slots.includes(i) ? 'used' : ''}`} data-key={c} disabled={slots.includes(i) || ok !== null} onClick={() => put(i)}>
                {c}
              </button>
            ))}
          </div>
        ) : (
          <div className="options">
            {q.options.map((o) => (
              <button key={o.kana} data-key={o.kana} disabled={picked !== null} className={`option ${q.t === 'sound' ? 'kana' : ''} ${picked && o.kana === word.kana ? 'right' : picked === o.kana ? 'wrong' : ''}`} onClick={() => pick(o.kana)}>
                {q.t === 'sound' ? o.kana : o.zh}
                {picked && ok && o.kana === word.kana && <Burst />}
              </button>
            ))}
          </div>
        )}
      </Panel>
    </>
  )
}
