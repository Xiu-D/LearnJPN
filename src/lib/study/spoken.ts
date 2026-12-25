import type { LevelData } from './content'
import { choicesOf, swapped } from './life'
import { scriptOf } from './mock'
import { plain, reading, sayId, unmark, type Voice } from './ruby'
import type { Jp, Listening, Mock, Numbers, Scene } from './types'

/** Everything the screens say with sayLine, so that each has a clip: tools/study.py records this list. */
export interface Clip {
  id: string
  voice: Voice
  text: Jp
  /** How it is said: a word slowly, a line at an easy pace, exam as in a listening test. */
  kind: 'word' | 'line' | 'exam'
  /** Where it comes from first. */
  at: string
}
type Said = [jp: Jp, kind: Clip['kind'], voice?: Voice]

const inListening = (l: Listening): Said[] => scriptOf(l).map((s) => [s.jp, 'exam', s.voice])

function* inLevel(d: LevelData): Generator<[string, Said[]]> {
  for (const [unit, words] of Object.entries(d.words)) yield [`${unit} words`, words.flatMap((w): Said[] => [[w.jp, 'word'], [w.ex[0], 'line']])]
  for (const [unit, kanji] of Object.entries(d.kanji)) yield [`${unit} kanji`, kanji.flatMap((k) => k.words.map(([jp]): Said => [jp, 'word']))]
  for (const p of Object.values(d.grammar).flat())
    yield [
      `${p.id} grammar`,
      [...p.ex.map(([jp]) => jp), ...p.quiz.map((q) => q.q.replace('＿', unmark(q.options[q.answer]!))), ...p.order.map((o) => o.parts.join(''))].map((jp): Said => [jp, 'line']),
    ]
  for (const r of Object.values(d.reading).flat()) yield [`${r.id} reading`, r.text.map(([jp]): Said => [jp, 'line'])]
  // In practice the right answer is said once more, also where the options were only read.
  for (const l of Object.values(d.listening).flat()) yield [`${l.id} listening`, l.kind === 'say' || l.kind === 'reply' ? inListening(l) : [...inListening(l), [l.options[l.answer]!, 'exam']]]
}
const inMock = (m: Mock): [string, Said[]][] => m.sections.flatMap((s) => s.parts.flatMap((p) => (p.listen ?? []).map((l): [string, Said[]] => [`${l.id} listening`, inListening(l)])))
const inScene = (s: Scene): [string, Said[]][] => [
  [`life ${s.id} words`, [...s.words, ...s.signs, { jp: s.sign }].map(({ jp }): Said => [jp, 'word'])],
  [`life ${s.id} phrases`, s.phrases.flatMap((p) => [p, ...choicesOf(p).map((c) => swapped(p, c))]).map(({ jp }): Said => [jp, 'line'])],
  [`life ${s.id} talks`, s.talks.flatMap((t) => t.lines).map((l): Said => [l.jp, 'line', l.who === 'b' ? 'b' : 'a'])],
  [`life ${s.id} replies`, s.replies.flatMap((r): Said[] => [[r.hear[0], 'line', 'b'], ...r.options.map((o): Said => [o.jp, 'line'])])],
]
const inNumbers = (n: Numbers): [string, Said[]][] => n.sets.map((s) => [`life numbers ${s.id}`, s.items.map((x): Said => [x.jp, 'word', 'b'])])

/** One clip for each id. What is said in two places is said the slower way. */
export function clipsOf({ levels, mocks, scenes, numbers }: { levels: LevelData[]; mocks: Mock[]; scenes: Scene[]; numbers: Numbers }): Clip[] {
  const out = new Map<string, Clip>()
  const pace = ['word', 'line', 'exam']
  for (const [at, said] of [...levels.flatMap((d) => [...inLevel(d)]), ...mocks.flatMap(inMock), ...scenes.flatMap(inScene), ...inNumbers(numbers)])
    for (const [jp, kind, voice = 'a'] of said) {
      const text = unmark(jp)
      const id = sayId(text, voice)
      const old = out.get(id)
      if (!old) out.set(id, { id, voice, text, kind, at })
      else {
        if (old.voice !== voice || plain(old.text) !== plain(text) || reading(old.text) !== reading(text)) throw new Error(`${text} (${at}) and ${old.text} (${old.at}) would share the clip ${id}: change one of them a little`)
        if (pace.indexOf(kind) < pace.indexOf(old.kind)) old.kind = kind
      }
    }
  return [...out.values()]
}
