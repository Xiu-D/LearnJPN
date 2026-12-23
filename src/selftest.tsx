// Runs inside the iOS simulator instead of the app when built with VITE_SELFTEST=1 (.github/workflows/ios.yml).
// Checks what only a real WebKit and the native half can show, and leaves the answers in Preferences.
import { Capacitor } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { KANA, UNITS, WORDS } from './data/course'
import strokeFile from './data/strokes.gen.json'
import { SONGS, clipOf, load } from './lib/audio'
import { record } from './lib/recorder'
import { askToHear, canHear, guesses, match } from './lib/speech'
import { Session } from './ui/Session'

const report: Record<string, unknown> = { platform: Capacitor.getPlatform(), canHear, audioSession: 'audioSession' in navigator, agent: navigator.userAgent }
const show = async () => {
  document.body.innerText = JSON.stringify(report, null, 1)
  await Preferences.set({ key: 'selftest', value: JSON.stringify(report) })
}
const within = <T,>(p: Promise<T>, seconds: number) => Promise.race([p, new Promise<string>((done) => setTimeout(() => done('timed out'), seconds * 1000))]).catch((e) => `failed: ${e?.message ?? e} ${e?.code ?? ''}`)

async function run() {
  const clips = [...[...KANA.keys(), ...WORDS.keys()].map(clipOf), ...Object.keys(SONGS).flatMap((s) => [`songs/${s}-voice.mp3`, `songs/${s}-band.mp3`])]
  const bad: string[] = []
  for (const c of clips) await load(c).then((b) => b.duration > 0.1 || bad.push(c), (e) => bad.push(`${c}: ${e}`))
  report.clips = { all: clips.length, bad }
  await show()
  report.allowed = await within(askToHear(), 10)
  await show()
  // The built-in voice stands in for a learner. Few words: a simulator asks Apple's servers, which soon refuse more.
  const heard: Record<string, string[]> = {}
  // Without hints the last five also show whether the clips themselves are clear: でんき must not sound like てんき.
  const open = ['でんき', 'ギター', 'バス', 'ぶた', 'ダンス']
  for (const k of ['さくら', 'ひこうき', 'びょういん', 'びよういん', ...open])
    for (const pad of open.includes(k) ? [0, 0.5] : [0]) {
      const w = WORDS.get(k)!
      const b = await load(clipOf(k))
      const samples = new Float32Array(b.length + 2 * pad * b.sampleRate)
      samples.set(b.getChannelData(0), pad * b.sampleRate)
      const g = await within(guesses(open.includes(k) ? [] : UNITS.find((u) => u.words.includes(w))!.words, samples, b.sampleRate), 20)
      ;(heard[k] ??= []).push(typeof g === 'string' ? g : `${match(w, g).grade}: ${g.slice(0, 3).map((h) => `${h.text}(${h.reading})`)}`)
      report.heard = heard
      await show()
    }
  report.microphone = await within(record(1).then((r) => r.result).then((b) => `${b.duration.toFixed(1)} s`), 10)
  await lesson()
  report.done = true
  await show()
}

/** Shows how きゃ is taught and writes it, stopping at each step for tools/ios_simulator.sh to take a picture. */
async function lesson() {
  const wait = (s: number) => new Promise((done) => setTimeout(done, s * 1000))
  const step = async (name: string) => {
    await Preferences.set({ key: 'selftest', value: JSON.stringify({ ...report, step: name }) })
    await wait(12)
  }
  document.body.innerHTML = '<div id="root"></div>'
  // Made-up touches cannot be captured.
  Element.prototype.setPointerCapture = () => {}
  createRoot(document.getElementById('root')!).render(<Session plan={{ title: '', list: [{ t: 'rule', list: ['きゃ', 'きゅ', 'きょ'] }, { t: 'write', ch: 'きゃ', level: 1 }] }} onClose={() => {}} />)
  await wait(2)
  await step('rule')
  document.querySelector<HTMLElement>('.exercise .main')!.click()
  await wait(1)
  const write = async (ch: string) => {
    for (const { p } of (strokeFile as Record<string, { p: number[] }[]>)[ch]!) {
      const pad = document.querySelector('.pad')!
      const at = document.querySelector<SVGGElement>('.pad .now')!.getScreenCTM()!
      const touch = (type: string, i: number) => pad.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, clientX: at.e + p[i]! * at.a, clientY: at.f + p[i + 1]! * at.d }))
      touch('pointerdown', 0)
      for (let i = 2; i < p.length; i += 2) touch('pointermove', i)
      touch('pointerup', p.length - 2)
      await wait(0.2)
    }
  }
  await write('き')
  await wait(0.6)
  await step('second')
  await write('ゃ')
  await wait(0.5)
  report.wrote = !!document.querySelector('.verdict-ok')
}
void run()
