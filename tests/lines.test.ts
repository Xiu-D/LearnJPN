import { existsSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LEVELS, loadLevel, loadMock, loadNumbers, loadScenes, mocksOf } from '../src/lib/study/content'
import { buildStep, levelSteps, missOf, type StudyEx } from '../src/lib/study/exam'
import { choicesOf, numberSteps, phraseSteps, replySteps, signSteps, swapped, wordSteps, type LifeStep } from '../src/lib/study/life'
import { scriptOf } from '../src/lib/study/mock'
import { sayId, type Voice } from '../src/lib/study/ruby'
import { clipsOf } from '../src/lib/study/spoken'

const levels = await Promise.all(LEVELS.map(loadLevel))
const mocks = await Promise.all(LEVELS.flatMap(mocksOf).map(loadMock))
const scenes = await loadScenes('all')
const numbers = await loadNumbers('all')
// Throws when two texts would share a clip.
const clips = clipsOf({ levels, mocks, scenes, numbers })
const DIR = 'public/audio/say'

/** What the screens pass to sayLine: a list of texts, some with the other voice. */
type Said = [jp: string, voice?: Voice]
const inExercise = (ex: StudyEx): Said[] => {
  switch (ex.t) {
    case 'meet': return [[ex.word.jp], ...(ex.word.ex ? [[ex.word.ex[0]] as Said] : [])]
    case 'pick': return [[ex.sound], ...(ex.full ? [[ex.full] as Said] : [])]
    case 'pairs': return ex.pairs.map((p) => [p.jp])
    case 'kanji': return ex.kanji.words.map((w) => [w[0]])
    case 'grammar': return ex.point.ex.map((e) => [e[0]])
    case 'order': return [[ex.parts.join('')]]
    case 'reading': return ex.text.text.map((l) => [l[0]])
    case 'listening': return [...scriptOf(ex.item).map((s): Said => [s.jp, s.voice]), ...(ex.item.q ? [[ex.item.options[ex.item.answer]!] as Said] : [])]
  }
}
const said = (one?: Said): Said[] => (one ? [one] : [])
const inStep = (s: LifeStep): Said[] => {
  const x = s as { word?: { jp: string }; sound?: { jp: string; voice: Voice }; after?: { jp: string } }
  return [...(x.word ? [[x.word.jp] as Said] : []), ...(x.sound ? [[x.sound.jp, x.sound.voice] as Said] : []), ...(x.after?.jp ? [[x.after.jp, x.sound?.voice] as Said] : [])]
}

describe('spoken lines', () => {
  const ids = new Set(clips.map((c) => c.id))
  const missing = (said: Said[]) => [...new Set(said.filter(([jp, voice]) => !ids.has(sayId(jp, voice))).map(([jp, voice = 'a']) => `${voice}: ${jp}`))]
  it('covers what the exam lessons say', () => {
    for (const data of levels) expect(missing(levelSteps(data).flatMap((step) => buildStep(step, data).flatMap((ex) => [...inExercise(ex), ...said(missOf(ex)?.say)])))).toEqual([])
  }, 60_000)
  it('covers what the mock exams say', () => {
    const lines = mocks.flatMap((m) => m.sections.flatMap((s) => s.parts.flatMap((p) => p.listen ?? [])))
    expect(missing(lines.flatMap((l) => [...scriptOf(l).map((s): Said => [s.jp, s.voice]), ...l.lines.map((x): Said => [x.jp, x.who === 'b' ? 'b' : 'a'])]))).toEqual([])
  })
  it('covers what the everyday scenes say', () => {
    for (const s of scenes) {
      const steps = [wordSteps, phraseSteps, replySteps, signSteps].flatMap((f) => [1, 2, 3].flatMap(() => f(s, Math.random)))
      const talks = s.talks.flatMap((t) => t.lines.map((l): Said => [l.jp, l.who === 'b' ? 'b' : 'a']))
      expect(missing([...steps.flatMap(inStep), ...talks, ...s.phrases.flatMap((p) => choicesOf(p).map((c): Said => [swapped(p, c).jp]))]), s.id).toEqual([])
    }
    expect(missing(numbers.sets.flatMap((set) => numberSteps([set], false, Math.random).concat(numberSteps([set], true, Math.random))).flatMap(inStep))).toEqual([])
  })
  const have = existsSync(DIR) ? new Set(readdirSync(DIR).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4))) : null
  it.skipIf(!have)(`has a clip for each${have ? '' : `: nothing recorded yet in ${DIR}, run tools/build_lines.py`}`, () => {
    expect(clips.filter((c) => !have!.has(c.id)).map((c) => `${c.id} ${c.at}: ${c.text}`).slice(0, 20)).toEqual([])
    expect([...have!].filter((id) => !ids.has(id)).slice(0, 20)).toEqual([])
  })
})
