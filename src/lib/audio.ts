import songFile from '../data/songs.gen.json'
import { KANA, WORDS, clipId, toKatakana } from '../data/course'
import { getState } from './store'

export interface Note {
  /** Lyric. */
  x: string
  /** Vowel, for the singer's mouth. */
  v: string
  m: number
  s: number
  e: number
}
export interface SongLine {
  row?: string
  zh?: string
  start: number
  end: number
  notes: Note[]
}
export interface Song {
  title: string
  zh: string
  credit: string
  beat: number
  intro: number
  length: number
  lines: SongLine[]
}
export const SONGS = songFile as Record<string, Song>
/** The song that sings this row. */
export const songWith = (row: string) => Object.keys(SONGS).find((id) => SONGS[id]!.lines.some((l) => l.row === row))!

type SessionType = 'playback' | 'play-and-record'
/** iOS mutes Web Audio with the ring switch, and routes it to the earpiece after recording, unless told otherwise. */
export function audioSession(type: SessionType) {
  const nav = navigator as Navigator & { audioSession?: { type: string } }
  if (nav.audioSession) nav.audioSession.type = type
}

let ctx: AudioContext | null = null
export function context() {
  if (!ctx) {
    audioSession('playback')
    ctx = new AudioContext()
  }
  return ctx
}
/** Browsers only start audio inside a tap, and iOS suspends it again after interruptions. */
export function unlock() {
  const c = context()
  if (c.state !== 'running') void c.resume().catch(() => {})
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
    // Songs are large once decoded; keep the cache small.
    if (buffers.size > 60) buffers.delete(buffers.keys().next().value!)
  }
  return b
}

let playing: AudioBufferSourceNode[] = []
let turn = 0
export function stopAll() {
  turn++
  for (const n of playing) {
    try {
      n.stop()
    } catch {
      // Never started.
    }
  }
  playing = []
  if ('speechSynthesis' in window) speechSynthesis.cancel()
}

export function playBuffer(buffer: AudioBuffer, { at = 0, offset = 0, duration: wanted = Infinity, gain = 1 } = {}) {
  const duration = Math.min(wanted, buffer.duration - offset)
  const c = context()
  const src = c.createBufferSource()
  const g = c.createGain()
  const start = at || c.currentTime
  src.buffer = buffer
  g.gain.setValueAtTime(gain, start)
  g.gain.setValueAtTime(gain, start + Math.max(0, duration - 0.05))
  g.gain.linearRampToValueAtTime(0, start + duration)
  src.connect(g).connect(c.destination)
  src.start(start, offset, duration)
  playing.push(src)
  const ended = new Promise<void>((done) => {
    src.onended = () => {
      playing = playing.filter((p) => p !== src)
      done()
    }
  })
  return { gain: g, ended }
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

/** Says a kana or a course word. */
export async function say(text: string, source = getState().voice): Promise<void> {
  stopAll()
  unlock()
  const mine = turn
  const voice = source === 'phone' ? phoneVoice() : null
  if (voice) {
    // A lone は or へ can be read as a particle; katakana cannot.
    const spoken = KANA.has(text) ? toKatakana(text) : (WORDS.get(text)?.jp ?? text)
    if (await speakByPhone(spoken, voice, 0.8)) return
    if (mine !== turn) return
  }
  try {
    const b = await load(clipOf(text))
    if (mine === turn) await playBuffer(b).ended
  } catch {
    // Offline before the clip was cached: the lesson still works by reading.
  }
}

/** Small wooden and koto-like cues, made on the spot. */
export function cue(kind: 'right' | 'wrong' | 'tap' | 'done', _streak = 1) {
  const c = context()
  const tone = (f: number, at: number, len: number, vol: number, type: OscillatorType = 'triangle') => {
    const o = c.createOscillator()
    const g = c.createGain()
    const t = c.currentTime + at
    o.type = type
    o.frequency.value = f
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(vol, t + 0.005)
    g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    o.connect(g).connect(c.destination)
    o.start(t)
    o.stop(t + len)
  }
  if (kind === 'right') [659, 880].forEach((f, i) => tone(f, i * 0.09, 0.4, 0.12))
  if (kind === 'wrong') [196, 165].forEach((f, i) => tone(f, i * 0.13, 0.3, 0.14, 'sine'))
  if (kind === 'tap') tone(1150, 0, 0.06, 0.08, 'sine')
  if (kind === 'done') [440, 494, 659, 740, 880].forEach((f, i) => tone(f, i * 0.12, 0.8, 0.12))
}
