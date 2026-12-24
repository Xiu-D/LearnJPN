import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { audioSession } from './audio'

/**
 * Plays a song's official video in YouTube's own player: in an iframe on the web, and in the iPhone app in a web view
 * of its own (ios/App/App/VideoPlayer.swift), because YouTube refuses pages that cannot say where they are (error 153).
 * YouTube's rules: the player stays visible, at least 200 by 200, with nothing over it and its controls untouched.
 */
export interface Video {
  play(): void
  pause(): void
  seek(seconds: number): void
  setRate(rate: number): void
  /** Seconds into the song. */
  time(): number
  /** The song itself is running: not loading, and not showing an advert. */
  moving(): boolean
  /** Length in seconds, 0 until known. */
  length(): number
  close(): void
}
export type Phase = 'loading' | 'ready' | 'playing' | 'paused' | 'ended'
/** offline: nothing arrived. refused: the owner or YouTube does not let it play here. gone: deleted or private. */
export type Trouble = 'offline' | 'refused' | 'gone' | 'failed'
interface Listener {
  phase(p: Phase): void
  trouble(t: Trouble, code: number): void
}

/** What either player reports a few times a second, in the numbers of YouTube's IFrame API. */
export interface Report {
  state: number
  time: number
  rate: number
  length: number
}
const PLAYING = 1
const PHASES: Record<number, Phase> = { 0: 'ended', [PLAYING]: 'playing', 2: 'paused', 5: 'ready', [-1]: 'ready' }

/** YouTube's error numbers; 0 is ours, for "did not load". */
export const troubleOf = (code: number): Trouble => (code === 0 ? 'offline' : code === 100 ? 'gone' : [101, 150, 153].includes(code) ? 'refused' : 'failed')

/**
 * Where the song is between two reports. It moves only while reports show it moving:
 * an advert before the song leaves the time standing still, whatever the state says.
 */
export class Clock {
  private last: Report = { state: -1, time: 0, rate: 1, length: 0 }
  private at = 0
  private movedAt = -Infinity
  report(r: Report, now: number) {
    const step = r.time - this.last.time
    if (r.state !== PLAYING) this.movedAt = -Infinity
    // A bigger step is a jump, not playing.
    else if (step > 0 && step < 3) this.movedAt = now
    this.last = r
    this.at = now
  }
  moving(now: number) {
    return now - this.movedAt < 900
  }
  time(now: number) {
    return this.last.time + (this.moving(now) ? Math.min(1, (now - this.at) / 1000) * this.last.rate : 0)
  }
  get length() {
    return this.last.length
  }
}

type Order = { what: 'play' | 'pause' | 'seek' | 'rate'; value?: number }
/** The half that differs between web and app. Orders sent before the player is ready are kept until it is. */
interface Player {
  run(o: Order): void
  close(): void
}
interface Wire {
  ready(): void
  report(r: Report): void
  error(code: number): void
}

const native = registerPlugin<NativePlayer>('VideoPlayer')
const inApp = Capacitor.isPluginAvailable('VideoPlayer')
const SLOW = 20_000
// iOS can throw the page away and load it again; a player it left behind would cover the new one.
if (inApp) native.close().catch(() => {})

export function openVideo(box: HTMLElement, id: string, on: Listener): Video {
  const clock = new Clock()
  const now = () => performance.now()
  let phase: Phase = 'loading'
  let ready = false
  let open = true
  const waiting: Order[] = []
  const become = (p: Phase) => {
    if (p === phase) return
    phase = p
    // In the app the video plays in a web view of its own, and a tap that sounds here must not stop it there.
    if (inApp) audioSession(p === 'playing' ? 'ambient' : 'playback')
    on.phase(p)
  }
  const fail = (code: number) => {
    if (!open) return
    close()
    on.trouble(troubleOf(code), code)
  }
  const slow = setTimeout(() => fail(0), SLOW)
  const player = (inApp ? inShell : inPage)(box, id, {
    ready() {
      if (!open) return
      clearTimeout(slow)
      ready = true
      become('ready')
      waiting.splice(0).forEach((o) => player.run(o))
    },
    report(r) {
      if (!open || !ready) return
      clock.report(r, now())
      // While it loads the next part (3) it still counts as playing or paused.
      const p = PHASES[r.state]
      if (p && !(p === 'ready' && phase !== 'loading' && r.time > 0)) become(p)
    },
    error: fail,
  })
  const run = (o: Order) => {
    if (!open) return
    if (ready) player.run(o)
    else if (o.what !== 'pause') waiting.push(o)
  }
  const pause = () => run({ what: 'pause' })
  // YouTube does not allow playing on in the background.
  const hidden = () => document.hidden && pause()
  document.addEventListener('visibilitychange', hidden)
  const close = () => {
    if (!open) return
    open = false
    clearTimeout(slow)
    document.removeEventListener('visibilitychange', hidden)
    player.close()
    if (inApp) audioSession('playback')
  }
  return {
    play: () => run({ what: 'play' }),
    pause,
    seek: (value) => run({ what: 'seek', value: Math.max(0, value) }),
    setRate: (value) => run({ what: 'rate', value }),
    time: () => clock.time(now()),
    moving: () => open && clock.moving(now()),
    length: () => clock.length,
    close,
  }
}

/* On the web: https://developers.google.com/youtube/iframe_api_reference */

interface YTPlayer {
  playVideo(): void
  pauseVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  setPlaybackRate(rate: number): void
  getCurrentTime(): number
  getPlayerState(): number
  getPlaybackRate(): number
  getDuration(): number
  destroy(): void
}
interface YT {
  Player: new (el: HTMLElement, o: object) => YTPlayer
}
type WithYT = Window & { YT?: YT; onYouTubeIframeAPIReady?: () => void }

let api: Promise<YT> | null = null
const loadApi = () =>
  (api ??= new Promise<YT>((done, fail) => {
    const w = window as WithYT
    if (w.YT?.Player) return done(w.YT)
    w.onYouTubeIframeAPIReady = () => done(w.YT!)
    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    script.onerror = () => {
      script.remove()
      api = null
      fail(new Error('YouTube did not load'))
    }
    document.head.append(script)
  }))

function inPage(box: HTMLElement, id: string, wire: Wire): Player {
  let player: YTPlayer | null = null
  let open = true
  let timer = 0
  // The API puts its iframe in the place of this element.
  const spot = box.appendChild(document.createElement('div'))
  loadApi().then(
    ({ Player }) => {
      if (!open) return
      player = new Player(spot, {
        videoId: id,
        width: '100%',
        height: '100%',
        playerVars: { playsinline: 1, rel: 0, hl: 'zh-TW', origin: location.origin },
        events: {
          onReady() {
            if (!open) return
            wire.ready()
            const look = () => player && wire.report({ state: player.getPlayerState(), time: player.getCurrentTime() || 0, rate: player.getPlaybackRate() || 1, length: player.getDuration() || 0 })
            timer = window.setInterval(look, 200)
          },
          onError: (e: { data: number }) => wire.error(e.data),
        },
      })
    },
    () => wire.error(0),
  )
  return {
    run({ what, value = 0 }) {
      if (what === 'play') player?.playVideo()
      if (what === 'pause') player?.pauseVideo()
      if (what === 'seek') player?.seekTo(value, true)
      if (what === 'rate') player?.setPlaybackRate(value)
    },
    close() {
      open = false
      clearInterval(timer)
      try {
        player?.destroy()
      } catch {
        // Its iframe is already gone.
      }
      box.replaceChildren()
    },
  }
}

/* In the iPhone app */

interface Place {
  x: number
  y: number
  width: number
  height: number
}
/** ios/App/App/VideoPlayer.swift. `turn` tells a player's messages from those of the one before it. */
interface NativePlayer {
  open(o: Place & { id: string; turn: number }): Promise<void>
  place(o: Place): Promise<void>
  run(o: Order): Promise<void>
  close(): Promise<void>
  addListener(name: 'video', f: (e: Partial<Report> & { turn: number; ready?: boolean; error?: number }) => void): Promise<PluginListenerHandle>
}
let turns = 0

function inShell(box: HTMLElement, id: string, wire: Wire): Player {
  const turn = ++turns
  const where = (): Place => {
    const { x, y, width, height } = box.getBoundingClientRect()
    return { x, y, width, height }
  }
  const quiet = (p: Promise<unknown>) => void p.catch(() => {})
  const ear = native.addListener('video', (e) => {
    if (e.turn !== turn) return
    if (e.error !== undefined) wire.error(e.error)
    else if (e.ready) wire.ready()
    else wire.report({ state: e.state ?? -1, time: e.time ?? 0, rate: e.rate ?? 1, length: e.length ?? 0 })
  })
  native.open({ ...where(), id, turn }).catch(() => wire.error(5))
  // The native view lies over the page, so it has to follow when the page's layout changes.
  const move = () => quiet(native.place(where()))
  const sizes = new ResizeObserver(move)
  sizes.observe(box)
  addEventListener('resize', move)
  return {
    run: (o) => quiet(native.run(o)),
    close() {
      sizes.disconnect()
      removeEventListener('resize', move)
      quiet(native.close())
      quiet(ear.then((l) => l.remove()))
    },
  }
}
