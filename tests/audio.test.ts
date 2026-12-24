import { existsSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/** One second of sound per clip; the clock runs only while the context does. */
class FakeContext {
  static all: FakeContext[] = []
  static state = 'running'
  static clockRuns = true
  state = FakeContext.state
  born = Date.now()
  resumed = 0
  destination = {}
  played: { path: string; at: number }[] = []
  onstatechange: (() => void) | null = null
  constructor() {
    FakeContext.all.push(this)
  }
  get currentTime() {
    return FakeContext.clockRuns ? (Date.now() - this.born) / 1000 + 5 : 5
  }
  async resume() {
    this.resumed++
    this.state = 'running'
    this.onstatechange?.()
  }
  async close() {
    this.state = 'closed'
  }
  async decodeAudioData(path: unknown) {
    return { path, duration: 1, sampleRate: 1000, getChannelData: () => new Float32Array(1000).fill(0.5, 40) }
  }
  createGain() {
    const gain = { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} }
    return { gain, connect: (x: unknown) => x }
  }
  createBufferSource() {
    const src = {
      buffer: null as unknown as { path: string },
      context: this,
      connect: (x: unknown) => x,
      stop() {},
      start: (at: number) => void this.played.push({ path: src.buffer.path, at }),
    }
    return src
  }
}
const now = () => FakeContext.all.at(-1)!
const flush = () => vi.advanceTimersByTimeAsync(5)

async function audio(state: object = {}) {
  vi.resetModules()
  FakeContext.all = []
  FakeContext.state = 'running'
  FakeContext.clockRuns = true
  vi.stubGlobal('AudioContext', FakeContext)
  vi.stubGlobal('window', {})
  vi.stubGlobal('document', new EventTarget())
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ v: 1, ...state }), setItem() {} })
  vi.stubGlobal('fetch', async (url: string) => ({ status: 200, arrayBuffer: async () => url.replace(/.*audio\//, '') }))
  const a = await import('../src/lib/audio')
  a.unlock()
  await flush()
  return a
}

describe('effects', () => {
  beforeEach(() => void vi.useFakeTimers())

  it('has a file for every effect', async () => {
    const { chime } = await audio()
    const names = [...Array.from({ length: 40 }, (_, i) => chime(i)), 'wrong', 'tap', 'slap', 'done']
    expect(names.filter((n) => !existsSync(`public/audio/sfx/${n}.mp3`))).toEqual([])
    expect([3, 5, 10, 15, 20, 11, 14].map(chime)).toEqual(['right-3', 'right-5', 'right-10', 'right-5', 'right-10', 'right-6', 'right-9'])
  })
  it('is heard before the word, whichever is asked for first', async () => {
    for (const wordFirst of [true, false]) {
      const a = await audio()
      if (wordFirst) void a.say('あ')
      a.cue('right', 1)
      if (!wordFirst) void a.say('あ')
      await flush()
      const [chime, word] = now().played
      expect([chime!.path, word!.path]).toEqual(['sfx/right-1.mp3', 'kana/a.mp3'])
      expect(word!.at - chime!.at).toBeGreaterThan(0.3)
      expect(word!.at - chime!.at).toBeLessThan(0.4)
    }
  })
  it('does not hold back a word that comes later, or after a tap', async () => {
    const a = await audio()
    a.cue('tap')
    void a.say('あ')
    await flush()
    a.cue('right', 1)
    await vi.advanceTimersByTimeAsync(2000)
    void a.say('い')
    await flush()
    const at = Object.fromEntries(now().played.map((p) => [p.path, p.at]))
    expect(at['kana/a.mp3']! - at['sfx/tap.mp3']!).toBeLessThan(0.05)
    expect(at['kana/i.mp3']! - at['sfx/right-1.mp3']!).toBeLessThan(2.05)
  })
  it('wakes a context that iOS stopped', async () => {
    const a = await audio()
    now().state = 'interrupted'
    a.cue('wrong')
    await flush()
    expect(now().resumed).toBeGreaterThan(0)
    expect(now().played.map((p) => p.path)).toEqual(['sfx/wrong.mp3'])
  })
  it('replaces a context whose clock stands still although it claims to run', async () => {
    const a = await audio()
    FakeContext.clockRuns = false
    await vi.advanceTimersByTimeAsync(300)
    a.unlock()
    await vi.advanceTimersByTimeAsync(300)
    a.unlock()
    FakeContext.clockRuns = true
    expect(FakeContext.all.length).toBeGreaterThan(1)
    expect(FakeContext.all[0]!.state).toBe('closed')
    a.cue('right', 2)
    await flush()
    expect(now().played.map((p) => p.path)).toEqual(['sfx/right-2.mp3'])
  })
  it('can be switched off', async () => {
    const a = await audio({ effects: false, voice: 'app' })
    a.cue('right', 1)
    void a.say('あ')
    await flush()
    expect(now().played.map((p) => p.path)).toEqual(['kana/a.mp3'])
  })
  it('asks the phone to say what has no clip', async () => {
    const a = await audio()
    const spoken: string[] = []
    const speechSynthesis = { cancel() {}, getVoices: () => [{ lang: 'ja-JP', name: 'Kyoko', voiceURI: '', localService: true }], speak: (u: { text: string; onstart(): void; onend(): void }) => (spoken.push(u.text), u.onstart(), u.onend()) }
    vi.stubGlobal('window', { speechSynthesis })
    vi.stubGlobal('speechSynthesis', speechSynthesis)
    vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(readonly text: string) {} })
    vi.stubGlobal('fetch', async () => ({ status: 404 }))
    void a.say('ねこがいる')
    void a.say('ねこがいます')
    await flush()
    // The first was cut short by the second.
    expect(spoken).toEqual(['ねこがいます'])
  })
  it('lets a lesson go on when the clock dies in the middle of a word', async () => {
    const a = await audio()
    const done = vi.fn()
    void a.say('あ').then(done)
    await vi.advanceTimersByTimeAsync(1600)
    expect(done).toHaveBeenCalled()
  })
})
