import { useEffect, useMemo, useRef, useState } from 'react'
import { cue, say } from '../../lib/audio'
import { clock, hands, moment, type SongWord, type Track } from '../../lib/songs'
import { notesOf, setNotes, useNotes } from '../../lib/songs-store'
import { NO_SONG, getState, songDone } from '../../lib/store'
import { Icon, useSettling } from '../bits'
import { Burst, Lantern } from '../shrine'
import { Bar, Nudge, Slow, SongMap, Status, VideoBox, useLoop, useVideo, type Playing } from './Player'
import { lookOf } from './Sleeve'

type Caught = Record<string, number>
/** A round that just ended: what was caught, and how many the time before. */
interface Round {
  caught: Caught
  before: number
}

/**
 * The song plays, and the learner slaps a word's card on hearing it. Nobody has checked timings for these songs, so the
 * learner's own taps are the timings: afterwards every caught word can play its moment again.
 */
export function Catch({ track, replay, onBack }: { track: Track; replay: boolean; onBack: () => void }) {
  const playing = useVideo(track.video)
  const { taps } = useNotes(track.id)
  const [again, setAgain] = useState(!replay)
  const [caught, setCaught] = useState<Caught>({})
  const [round, setRound] = useState<Round | null>(null)
  const [loop, setLoop] = useLoop(playing)
  const [active, setActive] = useState<string | null>(null)

  const finish = () => {
    playing.video.current?.pause()
    const n = Object.keys(caught).length
    if (n) {
      cue('done')
      setNotes(track.id, { taps: { ...notesOf(track.id).taps, ...caught } })
      setRound({ caught, before: (getState().songs[track.id] ?? NO_SONG).last })
      songDone(track.id, (p) => ({ last: n, best: Math.max(p.best, n) }))
    }
    setAgain(false)
  }
  useEffect(() => {
    // Only at the moment it ends: a new round begins while the player still says so.
    if (again && playing.phase === 'ended') finish()
  }, [playing.phase])

  const restart = () => {
    setLoop(null)
    setActive(null)
    setCaught({})
    const v = playing.video.current
    v?.setRate(1)
    v?.seek(0)
    v?.play()
    setAgain(true)
  }
  const shown = again ? caught : taps
  return (
    <main className="sg-stage" style={lookOf(track)}>
      <Bar track={track} onBack={onBack}>
        {again && (
          <span className="sg-count" aria-label={`抓到 ${Object.keys(caught).length} 個，共 ${track.words.length} 個`}>
            <Lantern lit={Object.keys(caught).length > 0} />
            <b>{Object.keys(caught).length}</b> / {track.words.length}
          </span>
        )}
      </Bar>
      <VideoBox track={track} playing={playing} />
      <SongMap playing={playing} dots={Object.entries(shown).map(([key, time]) => ({ key, time, on: key === active }))} />
      {again ? (
        <Listen track={track} playing={playing} caught={caught} onCatch={(w) => setCaught((c) => ({ ...c, [w.kana]: Math.round((playing.video.current?.time() ?? 0) * 10) / 10 }))} onDone={finish} />
      ) : (
        <Replay
          track={track}
          playing={playing}
          taps={taps}
          round={round}
          active={loop ? active : null}
          onPlay={(w) => {
            const stop = loop && active === w.kana
            setActive(stop ? null : w.kana)
            setLoop(stop ? null : moment(taps[w.kana]!))
            if (stop) playing.video.current?.pause()
          }}
          onAgain={restart}
        />
      )}
    </main>
  )
}

function Listen({ track, playing, caught, onCatch, onDone }: { track: Track; playing: Playing; caught: Caught; onCatch: (w: SongWord) => void; onDone: () => void }) {
  const sets = useMemo(() => hands(track.words), [track])
  const [at, setAt] = useState(0)
  const [early, setEarly] = useState(false)
  const settling = useSettling(null)
  const dealt = useSettling(at)
  const turning = useRef(0)
  const left = (set: SongWord[], but?: SongWord) => set.filter((w) => !(w.kana in caught) && w !== but).length
  useEffect(() => () => clearTimeout(turning.current), [])
  const tap = (w: SongWord) => {
    if (playing.trouble) return void say(w.kana)
    if (!playing.moving) return setEarly(true)
    setEarly(false)
    cue('tap')
    onCatch(w)
    // A full hand is done: deal the next one that still has cards to catch.
    if (!(w.kana in caught) && !left(sets[at]!, w)) {
      const next = sets.findIndex((s, i) => i !== at && left(s) > 0)
      if (next >= 0) turning.current = window.setTimeout(() => setAt(next), 650)
    }
  }
  return (
    <section className={`sg-deck ${settling}`}>
      <Status playing={playing} caught={Object.keys(caught).length}>聽到哪個字，就拍哪張牌。</Status>
      {early && !playing.moving && <p className="sr-only" role="alert">影片播放時才能抓字。</p>}
      <ul className={`sg-hand ${dealt}`} key={at}>
        {sets[at]!.map((w) => {
          const t = caught[w.kana]
          return (
            <li key={w.kana}>
              <button className={`sg-card ${t === undefined ? '' : 'caught'} ${early && !playing.moving ? 'early' : ''}`} style={{ '--n': w.kana.length } as React.CSSProperties} onClick={() => tap(w)} aria-label={`${w.kana}，${w.zh}${t === undefined ? '' : `，${clock(t)} 抓到`}`} data-key={w.kana}>
                <strong className="kana">{w.kana}</strong>
                <small>{t === undefined ? w.zh : clock(t)}</small>
                {t !== undefined && <Burst />}
              </button>
            </li>
          )
        })}
      </ul>
      <div className="sg-foot">
        <div className="sg-sets" role="group" aria-label="換一組牌">
          {sets.map((s, i) => (
            <button key={i} aria-pressed={i === at} aria-label={`第 ${i + 1} 組，還有 ${left(s)} 張`} onClick={() => setAt(i)}>
              {s.map((w) => (
                <i key={w.kana} className={w.kana in caught ? 'on' : ''} />
              ))}
            </button>
          ))}
        </div>
        <button className="sg-toggle" onClick={onDone}>
          看結果
        </button>
      </div>
    </section>
  )
}

function Replay({ track, playing, taps, round, active, onPlay, onAgain }: { track: Track; playing: Playing; taps: Caught; round: Round | null; active: string | null; onPlay: (w: SongWord) => void; onAgain: () => void }) {
  const mine = track.words.filter((w) => w.kana in taps)
  const missing = track.words.filter((w) => !(w.kana in taps))
  const n = round ? Object.keys(round.caught).length : 0
  const settling = useSettling(null)
  return (
    <section className={`sg-deck sg-replay ${settling}`}>
      <div className="sg-foot">
        <p className="sg-sum" role="status">
          {round ? (
            <>
              這次抓到 <b>{n}</b> 個{round.before > 0 && (n > round.before ? `，比上次多 ${n - round.before} 個` : n === round.before ? '，和上次一樣' : `，上次 ${round.before} 個`)}
            </>
          ) : mine.length ? (
            '按一個字，重聽它在歌裡的那一刻'
          ) : (
            '還沒抓到字'
          )}
        </p>
        <Slow playing={playing} />
      </div>
      <Nudge playing={playing} on={active !== null} />
      <ul className="sg-list">
        {mine.map((w) => (
          <li key={w.kana}>
            <button className="sg-line" aria-pressed={active === w.kana} disabled={!!playing.trouble} onClick={() => onPlay(w)}>
              <Icon name={active === w.kana ? 'pause' : 'play'} />
              <strong className="kana">{w.kana}</strong>
              <span>{w.zh}</span>
              <time>{clock(taps[w.kana]!)}</time>
            </button>
          </li>
        ))}
        {missing.length > 0 && (
          <li className="sg-missing">
            <p>{mine.length ? '還沒抓到' : '這首歌裡有這些字'}</p>
            <div>
              {missing.map((w) => (
                <button key={w.kana} className="kana" aria-label={`${w.kana}，${w.zh}`} onClick={() => (hush(playing), void say(w.kana))}>
                  {w.kana}
                </button>
              ))}
            </div>
          </li>
        )}
      </ul>
      <button className="main" onClick={onAgain}>
        {!mine.length ? '開始抓字' : missing.length ? `再聽一次，還有 ${missing.length} 個沒抓到` : '從頭再抓一次'}
      </button>
    </section>
  )
}
/** The song would drown the word. */
const hush = (p: Playing) => p.video.current?.pause()
