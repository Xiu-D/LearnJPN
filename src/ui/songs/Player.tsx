import { useCallback, useEffect, useRef, useState } from 'react'
import { cue, stopAll } from '../../lib/audio'
import { clock, type Track } from '../../lib/songs'
import { openVideo, type Phase, type Trouble, type Video } from '../../lib/video'
import { Cheer, Icon, useSettling } from '../bits'
import { Fox, type Mood } from '../Fox'
import { Party } from '../Session'
import { Lantern, View } from '../shrine'
import { lookOf } from './Sleeve'

const TROUBLE: Record<Trouble, string> = {
  offline: '影片沒有載入。影片放在 YouTube，要連上網路才能播放。',
  refused: 'YouTube 不讓這支影片在這裡播放。有開 VPN 就先關掉再試，或改到 YouTube 看。',
  gone: '這支影片已經從 YouTube 下架，或改成不公開。',
  failed: '播放器出了問題，再試一次看看。',
}
export const youTube = (t: Track) => `https://www.youtube.com/watch?v=${t.video}`

export interface Playing {
  box: React.RefObject<HTMLDivElement | null>
  video: React.RefObject<Video | null>
  phase: Phase
  trouble: Trouble | null
  retry(): void
  /** Seconds into the song, refreshed a few times a second. */
  time: number
  /** The song runs, as opposed to loading or showing an advert. */
  moving: boolean
}

export function useVideo(id: string): Playing {
  const box = useRef<HTMLDivElement>(null)
  const video = useRef<Video | null>(null)
  const [phase, setPhase] = useState<Phase>('loading')
  const [trouble, setTrouble] = useState<Trouble | null>(null)
  const [turn, setTurn] = useState(0)
  const [{ time, moving }, setNow] = useState({ time: 0, moving: false })
  useEffect(() => {
    if (!box.current) return
    // A word being read out would talk over the song.
    stopAll()
    setPhase('loading')
    const v = openVideo(box.current, id, { phase: setPhase, trouble: setTrouble })
    video.current = v
    const look = setInterval(() => setNow({ time: v.time(), moving: v.moving() }), 200)
    return () => {
      clearInterval(look)
      video.current = null
      v.close()
    }
  }, [id, turn])
  const retry = useCallback(() => {
    setTrouble(null)
    setTurn((n) => n + 1)
  }, [])
  return { box, video, phase, trouble, retry, time, moving: moving && !trouble }
}

/** Repeats one part of the song until told otherwise. */
export function useLoop({ video }: Playing) {
  const [span, setSpan] = useState<{ from: number; to: number } | null>(null)
  useEffect(() => {
    if (!span) return
    video.current?.seek(span.from)
    video.current?.play()
    let since = performance.now()
    const t = setInterval(() => {
      const v = video.current
      // Give a jump time to arrive before judging where the song is.
      if (!v?.moving() || performance.now() - since < 700) return
      const now = v.time()
      if (now >= span.to || now < span.from - 1.5) {
        v.seek(span.from)
        since = performance.now()
      }
    }, 80)
    return () => clearInterval(t)
  }, [span, video])
  return [span, setSpan] as const
}

/** Nothing may lie over the player, so everything else on these screens is above or below it. */
export function VideoBox({ track, playing }: { track: Track; playing: Playing }) {
  return (
    <div className="sg-video">
      {playing.trouble ? (
        <div className="sg-trouble" role="alert">
          <p>{TROUBLE[playing.trouble]}</p>
          <div>
            <a className="second" href={youTube(track)} target="_blank" rel="noopener">
              在 YouTube 打開
            </a>
            <button className="second" onClick={playing.retry}>
              再試一次
            </button>
          </div>
        </div>
      ) : (
        <div className="sg-screen" ref={playing.box} />
      )}
    </div>
  )
}

export interface Dot {
  key: string
  time: number
  on?: boolean
}
/** The song as a cord from its start to its end. Every moment the learner caught hangs a lantern on it. */
export function SongMap({ playing, dots, lit = true }: { playing: Playing; dots: Dot[]; lit?: boolean }) {
  const length = playing.video.current?.length() || Math.max(240, ...dots.map((d) => d.time + 20))
  const at = (t: number) => `${Math.min(100, (t / length) * 100)}%`
  // Whole lanterns, also at the very start and end.
  const hang = (t: number) => `clamp(9px, ${at(t)}, 100% - 9px)`
  return (
    <div className={`sg-map ${dots.length > 20 ? 'sg-map-full' : ''}`} role="img" aria-label={`這首歌裡標了 ${dots.length} 個地方`}>
      <i className="sg-played" style={{ width: at(playing.time) }} />
      {dots.map((d) => (
        <span key={d.key} className={`sg-lamp ${d.on ? 'on' : ''}`} style={{ left: hang(d.time) }}>
          <Lantern lit={lit || !!d.on} />
        </span>
      ))}
    </div>
  )
}

/** One line that says what to do now. */
export function Status({ playing, children, start = '按影片的播放鍵，歌就會開始。', trouble = '先按牌聽發音，影片能播了再來抓字。', caught = 0 }: { playing: Playing; children: React.ReactNode; start?: string; trouble?: string; caught?: number }) {
  const { phase, moving, time } = playing
  // "Playing" while the time stands still for a while means an advert.
  const [stuck, setStuck] = useState(false)
  const waiting = phase === 'playing' && !moving
  useEffect(() => {
    if (!waiting) return setStuck(false)
    const t = setTimeout(() => setStuck(true), 1500)
    return () => clearTimeout(t)
  }, [waiting])
  const [glad, setGlad] = useState(false)
  useEffect(() => {
    if (!caught) return
    setGlad(true)
    const t = setTimeout(() => setGlad(false), 1000)
    return () => clearTimeout(t)
  }, [caught])
  return (
    <p className="sg-status" aria-live="polite">
      <span className="sg-fox" key={glad ? caught : 0}>
        <Fox face mood={glad ? 'happy' : moving ? 'sing' : 'still'} />
      </span>
      <span>{playing.trouble ? trouble : phase === 'loading' ? '影片載入中…' : moving ? children : stuck ? '等廣告播完，歌曲開始才算時間。' : phase === 'ended' ? '這首播完了。' : phase === 'playing' ? '載入中…' : start}</span>
      {(moving || time > 0) && !playing.trouble && <time>{clock(time)}</time>}
    </p>
  )
}

/**
 * On the web only a tap on the player itself may start it the first time, so a button of ours can stay without effect.
 * Says so once that shows.
 */
export function Nudge({ playing, on }: { playing: Playing; on: boolean }) {
  const [late, setLate] = useState(false)
  const waiting = on && !playing.moving && !playing.trouble
  useEffect(() => {
    if (!waiting) return setLate(false)
    const t = setTimeout(() => setLate(true), 1600)
    return () => clearTimeout(t)
  }, [waiting])
  return late ? (
    <p className="sg-hint" role="status">
      {playing.phase === 'playing' ? '等廣告播完，就會跳到這裡。' : '按一下影片的播放鍵，就會跳到這裡。'}
    </p>
  ) : null
}

export function Bar({ track, title, onBack, children }: { track: Track; title?: string; onBack: () => void; children?: React.ReactNode }) {
  const settling = useSettling(null)
  return (
    <header className={`session-top beam sg-bar ${settling}`}>
      <button className="round round-clear" aria-label={`回到${track.title}`} onClick={onBack}>
        <Icon name="back" />
      </button>
      <h1 className={title ? '' : 'kana'}>{title ?? track.title}</h1>
      <div>{children}</div>
    </header>
  )
}

export function Slow({ playing }: { playing: Playing }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => setSlow(false), [playing.trouble])
  return (
    <button className="sg-toggle" aria-pressed={slow} onClick={() => (setSlow(!slow), playing.video.current?.setRate(slow ? 1 : 0.75))}>
      放慢
    </button>
  )
}

/** Right answers in a row, with the sounds and sights lessons have for them. */
export function useStreak() {
  const run = useRef(0)
  const [cheer, setCheer] = useState<{ mood: Mood; streak: number; beat: number }>({ mood: 'still', streak: 0, beat: 0 })
  const react = (ok: boolean) => {
    run.current = ok ? run.current + 1 : 0
    if (ok) cue('right', run.current)
    else cue('wrong')
    setCheer((c) => ({ mood: ok ? 'happy' : 'fall', streak: run.current, beat: c.beat + 1 }))
  }
  const calm = () => setCheer((c) => ({ ...c, mood: 'still' }))
  return { cheer, react, calm, restart: () => ((run.current = 0), calm()) }
}

/** The gate a lesson is held under, for the parts of a song without a video. `settling` is the class of useSettling. */
export function Frame({ track, title, end, onBack, cheer, settling, foot, children }: { track: Track; title: string; end?: React.ReactNode; onBack: () => void; cheer: ReturnType<typeof useStreak>['cheer']; settling: string; foot?: React.ReactNode; children: React.ReactNode }) {
  const { streak, mood, beat } = cheer
  const size = mood !== 'happy' || !streak ? 0 : streak % 10 === 0 ? 3 : streak % 5 === 0 ? 2 : streak === 3 ? 1 : 0
  return (
    <main className="session lesson sg-frame" style={lookOf(track)}>
      <View />
      <Bar track={track} title={title} onBack={onBack}>
        {end}
      </Bar>
      {size > 0 && <Party key={beat} size={size} />}
      <Cheer value={cheer}>
        <div className={`exercise ${settling}`}>{children}</div>
      </Cheer>
      {foot}
    </main>
  )
}
