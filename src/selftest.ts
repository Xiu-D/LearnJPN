// Runs inside the iOS simulator instead of the app when built with VITE_SELFTEST=1 (.github/workflows/ios.yml).
// Checks what only a real WebKit and the native half can show, and leaves the answers in Preferences.
import { Capacitor } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'
import { KANA, UNITS, WORDS } from './data/course'
import { SONGS, clipOf, load } from './lib/audio'
import { record } from './lib/recorder'
import { askToHear, canHear, guesses, match } from './lib/speech'

const report: Record<string, unknown> = { platform: Capacitor.getPlatform(), canHear, audioSession: 'audioSession' in navigator, agent: navigator.userAgent }
const show = async () => {
  document.body.innerText = JSON.stringify(report, null, 1)
  await Preferences.set({ key: 'selftest', value: JSON.stringify(report) })
}
const within = <T>(p: Promise<T>, seconds: number) => Promise.race([p, new Promise<string>((done) => setTimeout(() => done('timed out'), seconds * 1000))]).catch((e) => `failed: ${e?.message ?? e} ${e?.code ?? ''}`)

async function run() {
  const clips = [...[...KANA.keys(), ...WORDS.keys()].map(clipOf), ...Object.keys(SONGS).flatMap((s) => [`songs/${s}-voice.mp3`, `songs/${s}-band.mp3`])]
  const bad: string[] = []
  for (const c of clips) await load(c).then((b) => b.duration > 0.1 || bad.push(c), (e) => bad.push(`${c}: ${e}`))
  report.clips = { all: clips.length, bad }
  await show()
  report.allowed = await within(askToHear(), 10)
  await show()
  // The built-in voice stands in for a learner who says every word well.
  for (const [name, pad, hinted] of [['plain', 0, true], ['padded', 0.5, true], ['padded, no hints', 0.5, false]] as const) {
    const grades: Record<string, number> = {}
    const missed: string[] = []
    const mixedUp: string[] = []
    const began = performance.now()
    for (const w of WORDS.values()) {
      if (w.kana.length < 2) continue
      const b = await load(clipOf(w.kana))
      const samples = new Float32Array(b.length + 2 * pad * b.sampleRate)
      samples.set(b.getChannelData(0), pad * b.sampleRate)
      const hints = hinted ? UNITS.find((u) => u.words.includes(w))!.words : []
      const heard = await within(guesses(hints, samples, b.sampleRate), 20)
      const grade = typeof heard === 'string' ? heard : match(w, heard).grade
      grades[grade] = (grades[grade] ?? 0) + 1
      if (typeof heard === 'string') continue
      if (grade !== 'clear') missed.push(`${w.kana}: ${heard.slice(0, 4).map((h) => `${h.text}(${h.reading})`)}`)
      for (const o of WORDS.values()) if (o !== w && ['clear', 'close'].includes(match(o, heard).grade)) mixedUp.push(`${w.kana} as ${o.kana}`)
    }
    report[name] = { grades, missed, mixedUp, msEach: Math.round((performance.now() - began) / WORDS.size) }
    await show()
  }
  report.microphone = await within(record(1).then((r) => r.result).then((b) => `${b.duration.toFixed(1)} s`), 10)
  report.done = true
  await show()
}
void run()
