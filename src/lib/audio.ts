import { KANA, WORDS, clipId, toKatakana } from '../data/course'
import { touch } from './haptics'
import { getState } from './store'
import { plain, sayId, type Voice } from './study/ruby'

type SessionType = 'playback' | 'play-and-record' | 'ambient'
/**
 * iOS mutes Web Audio with the ring switch, and routes it to the earpiece after recording, unless told otherwise.
 * `ambient` adds our sounds to what plays elsewhere; the other two stop it.
 */
export function audioSession(type: SessionType) {
  const nav = navigator as Navigator & { audioSession?: { type: string } }
  if (nav.audioSession) nav.audioSession.type = type
  // Recording interrupts the sound; bring it back before the next answer needs it.
  if (type === 'playback' && ctx) unlock()
}

let ctx: AudioContext | null = null
let watching = false
export function context() {
  if (!ctx) {
    audioSession('playback')
    if (!watching) document.addEventListener('visibilitychange', () => (mark = ctx && { wall: performance.now(), clock: ctx.currentTime }))
    watching = true
    const c = (ctx = new AudioContext())
    c.onstatechange = () => (mark = null)
    mark = null
    hit = Promise.resolve(0)
    tails = []
    for (const name of EFFECTS) load(`sfx/${name}.mp3`).catch(() => {})
  }
  return ctx
}

/** What the audio clock said, and when. */
let mark: { wall: number; clock: number } | null = null
/** After a locked screen iOS can call the context "running" while its clock stands still, and nothing is heard. */
function stalled(c: AudioContext) {
  const was = mark
  const now = performance.now()
  if (was && now - was.wall < 200) return false
  mark = { wall: now, clock: c.currentTime }
  return was !== null && c.currentTime - was.clock < 0.02
}
/** Browsers only start audio inside a tap, and iOS stops it for calls, a locked screen, a recording or its own voice. */
export function unlock() {
  const c = context()
  if (c.state !== 'running') void c.resume().catch(() => {})
  else if (stalled(c)) {
    ctx = null
    void c.close().catch(() => {})
    void context().resume().catch(() => {})
  }
}

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
/** The context once it makes sound, or null when iOS keeps it quiet: a sound that comes late is worse than none. */
async function awake() {
  unlock()
  const c = context()
  if (c.state !== 'running') await Promise.race([c.resume().catch(() => {}), wait(400)])
  return c === ctx && c.state === 'running' ? c : null
}

const buffers = new Map<string, Promise<AudioBuffer>>()
export function load(path: string): Promise<AudioBuffer> {
  let b = buffers.get(path)
  if (!b) {
    b = fetch(`${import.meta.env.BASE_URL}audio/${path}`).then(async (r) => {
      // The iPhone app serves sound without a status, which reads as 0.
      if (r.status >= 400) throw new Error(`${path}: ${r.status}`)
      return context().decodeAudioData(await r.arrayBuffer())
    })
    b.catch(() => buffers.delete(path))
    buffers.set(path, b)
    // Decoded sound is large; keep the cache small. The effects stay, so they are never late.
    if (buffers.size > 80) buffers.delete([...buffers.keys()].find((k) => !k.startsWith('sfx/'))!)
  }
  return b
}

interface Playing {
  src: AudioBufferSourceNode
  gain: GainNode
}
let playing: Playing[] = []
/** The word being said, which an answer cuts short. */
let speaking: Playing | null = null
let turn = 0
/** Ends a sound without a click. */
function fade({ src, gain }: Playing) {
  const now = src.context.currentTime
  try {
    gain.gain.cancelScheduledValues(now)
    gain.gain.setTargetAtTime(0, now, 0.012)
    src.stop(now + 0.06)
  } catch {
    // Never started, or made by a context that is gone.
  }
}
export function stopAll() {
  turn++
  playing.forEach(fade)
  playing = []
  if ('speechSynthesis' in window) speechSynthesis.cancel()
}

export function playBuffer(buffer: AudioBuffer, { at = 0, offset = 0, duration: wanted = Infinity, gain = 1 } = {}) {
  const duration = Math.min(wanted, buffer.duration - offset)
  const c = context()
  const src = c.createBufferSource()
  const g = c.createGain()
  const start = Math.max(at, c.currentTime)
  src.buffer = buffer
  g.gain.setValueAtTime(gain, start)
  g.gain.setValueAtTime(gain, start + Math.max(0, duration - 0.05))
  g.gain.linearRampToValueAtTime(0, start + duration)
  src.connect(g).connect(c.destination)
  src.start(start, offset, duration)
  const node = { src, gain: g }
  playing.push(node)
  // The clock may stop for good before the end; whoever waits for this has to go on.
  const late = wait((start - c.currentTime + duration + 0.5) * 1000)
  const ended = Promise.race([late, new Promise<void>((done) => (src.onended = () => done()))]).then(() => {
    playing = playing.filter((p) => p !== node)
  })
  return { gain: g, ended, node }
}

/** The best Japanese voice on the device, if there is one. */
export function phoneVoice(): SpeechSynthesisVoice | null {
  if (!('speechSynthesis' in window)) return null
  const score = (v: SpeechSynthesisVoice) => (/premium|enhanced|プレミアム|拡張/i.test(v.name + v.voiceURI) ? 4 : 0) + (/kyoko|o-ren|hattori|otoya/i.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0)
  return speechSynthesis.getVoices().filter((v) => /^ja/i.test(v.lang)).sort((a, b) => score(b) - score(a))[0] ?? null
}

/** Resolves false if the phone stays silent, so the caller can fall back to the bundled clip. */
function speakByPhone(text: string, voice: SpeechSynthesisVoice, rate: number) {
  return new Promise<boolean>((done) => {
    const u = new SpeechSynthesisUtterance(text)
    u.voice = voice
    u.lang = 'ja-JP'
    u.rate = rate
    const silent = setTimeout(() => {
      speechSynthesis.cancel()
      done(false)
    }, 900)
    u.onstart = () => clearTimeout(silent)
    u.onend = () => (clearTimeout(silent), done(true))
    u.onerror = (e) => (clearTimeout(silent), done(e.error === 'interrupted' || e.error === 'canceled'))
    speechSynthesis.speak(u)
  })
}

export const clipOf = (text: string) => (KANA.has(text) ? `kana/${KANA.get(text)!.id}.mp3` : `words/${clipId(text)}.mp3`)

/** Says a kana or a word, after the main part of an effect asked for in the same tap. */
export const say = (text: string, source = getState().voice) =>
  // A lone は or へ can be read as a particle; katakana cannot.
  speak(clipOf(text), KANA.has(text) ? toKatakana(text) : (WORDS.get(text)?.jp ?? text), source)

/** Clips of words from the kana lessons and songs, by the way study/dictionary.ts writes them. */
const lent = new Map<string, string>()
export const lend = (text: string, clip: string) => void lent.set(text, clip)

/** Says text from content/exam or content/life, readings and marks included. Resolves when it has been said or cut short; false when nothing could be heard. */
export const sayLine = (text: string, voice: Voice = 'a', source = getState().voice) => speak(lent.get(text) ?? `say/${sayId(text, voice)}.mp3`, plain(text), source)

async function speak(clip: string, written: string, source: 'phone' | 'app'): Promise<boolean> {
  stopAll()
  unlock()
  const mine = turn
  const byPhone = async () => {
    const voice = phoneVoice()
    if (!voice || mine !== turn) return false
    const free = await hit
    await wait(Math.min(HOLD.done, Math.max(0, free - context().currentTime)) * 1000)
    if (mine !== turn) return true
    const said = await speakByPhone(written, voice, 0.8)
    // The phone's voice takes the sound away from the page.
    unlock()
    return said || mine !== turn
  }
  // The caller may ask for its effect only after this.
  await null
  if (source === 'phone' && (await byPhone())) return true
  try {
    const b = await load(clip)
    const c = await awake()
    const free = await hit
    if (!c || mine !== turn) return mine !== turn
    // Never later than the longest effect: a new context starts its clock again.
    const at = Math.max(c.currentTime, Math.min(free, c.currentTime + HOLD.done))
    for (const g of tails) g.gain.setTargetAtTime(0.3, Math.max(c.currentTime, at - 0.03), 0.04)
    const { ended, node } = playBuffer(b, { at })
    speaking = node
    await ended
    return true
  } catch {
    // No clip, or offline before it was cached. If the phone cannot say it either, reading still works.
    return source !== 'phone' && byPhone()
  }
}

const RIGHT = 10
const EFFECTS = ['wrong', 'tap', 'slap', 'done', ...Array.from({ length: RIGHT }, (_, i) => `right-${i + 1}`)]
/** Seconds an effect has to itself before a word may follow. */
const HOLD = { right: 0.34, best: 0.5, slap: 0.3, wrong: 0.32, done: 1.1, tap: 0 }
/** When the last effect leaves room for a word, on the context's clock. */
let hit: Promise<number> = Promise.resolve(0)
/** Volume of the last effect, turned down once a word follows. */
let tails: GainNode[] = []

/** The chime for this many right answers in a row: up a step each time, special at 3, 5 and 10, then 6 to 9 again. */
export const chime = (streak: number) => {
  const n = Math.max(1, Math.floor(streak))
  return `right-${n <= RIGHT ? n : n % 10 === 0 ? 10 : n % 5 === 0 ? 5 : 5 + (n % 5)}`
}

/**
 * Sound and touch for an answer. `streak` counts right answers in a row, this one included.
 * `slap` is `right` for the card game: the card hits the mat, then the chime.
 */
export function cue(kind: 'right' | 'wrong' | 'tap' | 'done' | 'slap', streak = 0) {
  if (!getState().effects) return
  if (kind !== 'tap') {
    touch(kind, streak)
    // The question has been answered: what is still being said would only bury the effect.
    if (speaking) fade(speaking)
    speaking = null
    tails = []
    if ('speechSynthesis' in window && speechSynthesis.speaking) speechSynthesis.cancel()
  }
  const ring = async (name: string, after = 0, gain = 1) => {
    const b = await load(`sfx/${name}.mp3`)
    const c = await awake()
    if (!c) return 0
    const at = c.currentTime + after
    const g = c.createGain()
    const src = c.createBufferSource()
    src.buffer = b
    g.gain.value = gain
    src.connect(g).connect(c.destination)
    src.start(at, silence(b))
    if (kind !== 'tap') tails.push(g)
    return at
  }
  const name = chime(streak)
  const struck = kind === 'right' ? ring(name) : ring(kind)
  if (kind === 'slap') void ring(name, 0.07, 0.75).catch(() => {})
  if (kind === 'tap') return void struck.catch(() => {})
  const hold = HOLD[kind === 'right' && ['right-3', 'right-5', 'right-10'].includes(name) ? 'best' : kind]
  hit = Promise.race([struck, wait(500).then(() => 0)]).then(
    (at) => (at ? at + hold : 0),
    () => 0,
  )
}

/** Some browsers leave the silence that MP3 puts in front; an effect must not wait for it. */
const starts = new WeakMap<AudioBuffer, number>()
function silence(b: AudioBuffer) {
  let s = starts.get(b)
  if (s === undefined) {
    const first = b.getChannelData(0).findIndex((v) => Math.abs(v) > 0.01)
    starts.set(b, (s = Math.max(0, first) / b.sampleRate))
  }
  return s
}
