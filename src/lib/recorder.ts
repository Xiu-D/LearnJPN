import { audioSession, context } from './audio'

export type MicError = 'denied' | 'unavailable'

export interface Recording {
  stop(): void
  result: Promise<AudioBuffer>
}

export async function record(maxSeconds: number): Promise<Recording> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw 'unavailable' satisfies MicError
  audioSession('play-and-record')
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } })
  } catch (e) {
    audioSession('playback')
    throw (e instanceof DOMException && e.name === 'NotAllowedError' ? 'denied' : 'unavailable') satisfies MicError
  }
  const release = () => {
    stream.getTracks().forEach((t) => t.stop())
    audioSession('playback')
  }
  try {
    const rec = new MediaRecorder(stream)
    const chunks: Blob[] = []
    rec.ondataavailable = (e) => chunks.push(e.data)
    const stopped = new Promise<void>((done, fail) => {
      rec.onstop = () => done()
      rec.onerror = () => fail(new Error('recording failed'))
    }).finally(release)
    rec.start()
    const timer = setTimeout(() => rec.state !== 'inactive' && rec.stop(), maxSeconds * 1000)
    return {
      stop: () => rec.state !== 'inactive' && rec.stop(),
      result: stopped.then(async () => {
        clearTimeout(timer)
        return context().decodeAudioData(await new Blob(chunks, { type: rec.mimeType }).arrayBuffer())
      }),
    }
  } catch {
    release()
    throw 'unavailable' satisfies MicError
  }
}

/** Loudness over time, 0 to 1, with the silence at both ends removed. Empty when nothing was said. */
export function loudness(samples: Float32Array, rate: number, bars: number): { bars: number[]; from: number; to: number } {
  const hop = Math.max(1, Math.round(rate / 100))
  const env: number[] = []
  for (let i = 0; i + hop <= samples.length; i += hop) {
    let s = 0
    for (let j = i; j < i + hop; j++) s += samples[j]! ** 2
    env.push(Math.sqrt(s / hop))
  }
  const peak = Math.max(0, ...env)
  if (peak < 0.008) return { bars: [], from: 0, to: 0 }
  const loud = env.map((e) => e > peak * 0.12)
  const a = loud.indexOf(true)
  const b = loud.lastIndexOf(true) + 1
  const out = Array.from({ length: bars }, (_, i) => {
    const from = a + Math.floor(((b - a) * i) / bars)
    const to = Math.max(from + 1, a + Math.floor(((b - a) * (i + 1)) / bars))
    return Math.max(...env.slice(from, to)) / peak
  })
  return { bars: out, from: (a * hop) / rate, to: (b * hop) / rate }
}
