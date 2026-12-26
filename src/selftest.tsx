// Runs inside the iOS simulator instead of the app when built with VITE_SELFTEST=1 (.github/workflows/ios.yml).
// Checks what only a real WebKit and the native half can show, and leaves the answers in Preferences.
import { Capacitor, registerPlugin } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { KANA, UNITS, WORDS } from './data/course'
import strokeFile from './data/strokes.gen.json'
import { clipOf, context, cue, load, say, sayLine } from './lib/audio'
import { record } from './lib/recorder'
import { askToHear, canHear, guesses, match } from './lib/speech'
import { TRACKS, trackOf, type Track } from './lib/songs'
import { parseLyrics, tokenize } from './lib/songs-lyrics'
import { setState } from './lib/store'
import { LEVELS, loadLevel, loadMock, loadNumbers, loadScenes, mocksOf } from './lib/study/content'
import { plain, sayId } from './lib/study/ruby'
import { clipsOf } from './lib/study/spoken'
import { openVideo, type Phase, type Trouble } from './lib/video'
import { App } from './ui/App'
import { Session } from './ui/Session'
import { Catch } from './ui/songs/Catch'
import './songs.css'

const report: Record<string, unknown> = { platform: Capacitor.getPlatform(), canHear, audioSession: 'audioSession' in navigator, agent: navigator.userAgent }
const save = () => Preferences.set({ key: 'selftest', value: JSON.stringify(report) })
const show = async () => {
  document.body.innerText = JSON.stringify(report, null, 1)
  await save()
}
const within = <T,>(p: Promise<T>, seconds: number) => Promise.race([p, new Promise<string>((done) => setTimeout(() => done('timed out'), seconds * 1000))]).catch((e) => `failed: ${e?.message ?? e} ${e?.code ?? ''}`)

async function run() {
  const clips = [...KANA.keys(), ...WORDS.keys()].map(clipOf)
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
  // After a recording iOS may leave the sound off: is the chime's word still said, and how long does the pair take?
  const from = performance.now()
  cue('right', 3)
  report.sound = await within(say('さくら').then(() => `${context().state}, ${((performance.now() - from) / 1000).toFixed(1)} s`), 10)
  report.readings = await within(tokenize(parseLyrics('夏の 海で、花火を見る\n新しい花')), 5)
  await show()
  await lines()
  await video()
  await lesson()
  await areas()
  report.done = true
  await show()
}

const wait = (s: number) => new Promise((done) => setTimeout(done, s * 1000))
/** Stops for tools/ios_simulator.sh to take a picture. */
const step = async (name: string) => {
  await Preferences.set({ key: 'selftest', value: JSON.stringify({ ...report, step: name }) })
  await wait(location.hash === '#areas' ? 3 : 12)
}

/**
 * Plays the songs' videos through ios/App/App/VideoPlayer.swift. On GitHub's Macs YouTube answers "Sign in to confirm
 * you're not a bot", whatever the video, and the player reports that as error 150: only a phone can show real playback.
 */
async function video() {
  document.body.innerHTML = '<div id="box" style="position:absolute;top:70px;left:0;width:100%;aspect-ratio:16/9"></div>'
  const box = document.getElementById('box')!
  const watch = (t: Track) => {
    const seen: { phases: Phase[]; trouble?: `${Trouble} ${number}` } = { phases: [] }
    const v = openVideo(box, t.video, { phase: (p) => seen.phases.push(p), trouble: (t, code) => (seen.trouble = `${t} ${code}`) })
    const until = async (ok: () => boolean, seconds: number) => {
      for (let i = 0; i < seconds * 10 && !ok() && !seen.trouble; i++) await wait(0.1)
      return ok()
    }
    return { v, seen, until }
  }
  // One song in detail.
  const { v, seen, until } = watch(trackOf('gurenge'))
  const r: Record<string, unknown> = { ...seen, ready: await until(() => seen.phases.includes('ready'), 25) }
  report.video = r
  const note = (o: object) => (Object.assign(r, seen, o), save())
  v.play()
  await note({ plays: await until(v.moving, 40), time: v.time(), length: v.length() })
  await step('video')
  v.seek(60)
  await wait(3)
  await note({ after60: v.time() })
  v.setRate(0.75)
  await wait(1.5)
  const [from, at] = [v.time(), performance.now()]
  await wait(4)
  await note({ slow: ((v.time() - from) * 1000) / (performance.now() - at) })
  v.pause()
  await wait(1)
  await note({ moving: v.moving() })
  v.close()
  // Then each one just long enough to see that it starts, unless YouTube refuses this machine.
  const all: Record<string, string> = {}
  report.videos = all
  for (const t of r.plays ? TRACKS : []) {
    const { v, seen, until } = watch(t)
    v.play()
    const ok = await until(v.moving, 12)
    all[t.id] = ok ? `plays, ${Math.round(v.length())} s` : `${seen.trouble ?? 'does not start'} (${seen.phases})`
    v.close()
    await save()
  }
  // The real screen: is the player where the page left room for it?
  document.body.innerHTML = '<div id="root"></div>'
  const root = createRoot(document.getElementById('root')!)
  root.render(<Catch track={trackOf('gurenge')} replay={false} onBack={() => {}} />)
  await wait(6)
  await registerPlugin<{ run(o: { what: string }): Promise<void> }>('VideoPlayer').run({ what: 'play' })
  await wait(4)
  await step('catch')
  root.unmount()
}

/** Shows how きゃ is taught and writes it. */
async function lesson() {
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

/** A sample of the sentences, and one of each voice said aloud. */
async function lines() {
  const [levels, mocks, scenes, numbers] = await Promise.all([Promise.all(LEVELS.map(loadLevel)), Promise.all(LEVELS.flatMap(mocksOf).map(loadMock)), loadScenes('all'), loadNumbers('all')])
  const all = clipsOf({ levels, mocks, scenes, numbers })
  const bad: string[] = []
  const some = all.filter((_, i) => i % 97 === 0)
  for (const c of some) await load(`say/${c.id}.mp3`).then((b) => b.duration > 0.2 || bad.push(c.text), (e) => bad.push(`${c.text}: ${e}`))
  report.lines = { all: all.length, tried: some.length, bad }
  // Two sentences with a second of silence between them: does iOS keep the first?
  const talk = scenes.find((s) => s.id === 'konbini')!.talks.flatMap((t) => t.lines).filter((l) => l.who === 'a').slice(0, 2)
  const [one, two] = await Promise.all(talk.map((l) => load(`say/${sayId(l.jp)}.mp3`)))
  const both = new Float32Array(one!.length + two!.length + one!.sampleRate)
  both.set(one!.getChannelData(0))
  both.set(two!.getChannelData(0), one!.length + one!.sampleRate)
  report.twoSentences = { said: talk.map((l) => plain(l.jp)).join(' '), heard: await within(guesses([], both, one!.sampleRate).then((g) => g.map((h) => h.text)), 25) }
  for (const voice of ['a', 'b'] as const) {
    const from = performance.now()
    const one = all.find((c) => c.voice === voice && c.kind === 'line')!
    report[`voice ${voice}`] = await within(sayLine(one.text, voice).then(() => `${((performance.now() - from) / 1000).toFixed(1)} s`), 15)
  }
  await show()
}

/** Pictures of the exam and everyday areas: WebKit lays out readings over kanji in its own way. */
async function areas() {
  setState((s) => ({ hideInstall: true, study: { ...s.study, level: 'n5', exam: '2027-07-04', since: 20812 } }))
  const tap = async (what: string, text = '') => {
    for (let i = 0; i < 50; i++) {
      const el = [...document.querySelectorAll<HTMLElement>(what)].find((e) => e.textContent!.includes(text) && !(e as HTMLButtonElement).disabled)
      if (el) return el.click(), wait(1)
      await wait(0.2)
    }
    ;((report.notFound as string[] | undefined) ?? (report.notFound = [] as string[])).push(`${what} ${text}`)
  }
  const show = async (name: string, ...taps: [what: string, text?: string][]) => {
    document.body.innerHTML = '<div id="root"></div>'
    const root = createRoot(document.getElementById('root')!)
    root.render(<App />)
    for (const t of taps) await tap(...t)
    await wait(1)
    await step(name)
    root.unmount()
  }
  const exam: [string, string] = ['.tabs button', '檢定']
  const life: [string, string] = ['.tabs button', '生活']
  const inUnit = (kind: string): [string, string?][] => [exam, ['[data-unit=n5-12]'], [`[data-step*="/${kind}"]`]]
  await show('exam', exam)
  await show('word', ...inUnit('words'))
  await show('grammar', ...inUnit('grammar'))
  await show('reading', ...inUnit('reading'))
  await show('find', ['[aria-label="查單字"]'], ['.find-none li button', '駅'], ['.find-rows li > button', '駅'])
  await show('mock', exam, ['.mk-list button'], ['.mk-foot .main'], ['.mk-turn button:last-child'])
  await show('street', life)
  await show('talk', life, ['[data-shop=konbini]'], ['[data-part=talk]'], ['.lf-toggle', '中文'])
}
// Any browser can show the areas alone: add #areas to the address.
void (location.hash === '#areas' ? lines().then(areas).then(() => ((report.done = true), save())) : run())
