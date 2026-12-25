/** Shapes of content/exam and content/life. `Jp` is text for ruby.ts, `Zh` is Traditional Chinese. */
export type Jp = string
export type Zh = string
export type Level = 'n5' | 'n4'
export type Example = [jp: Jp, zh: Zh]

/** content/exam/plan.json */
export interface UnitPlan {
  id: string
  title: Zh
  about: Zh
  /** One kanji for its stamp. */
  seal: string
  grammar: string[]
}

export const POS = ['名', '動1', '動2', '動3', 'い形', 'な形', '副', '代', '數量', '疑問', '連體', '接續', '感', '接頭尾', '片語'] as const
/** content/exam/<level>/words-*.json: { units: { [unit id]: ExamWord[] } } */
export interface ExamWord {
  jp: Jp
  zh: Zh
  pos: (typeof POS)[number]
  /** Only where a Chinese speaker would go wrong, or the use is not clear from the meaning. */
  note?: Zh
  /** The word, as it appears here, is in [ ]. */
  ex: Example
}
/** content/exam/<level>/kanji.json: { units: { [unit id]: ExamKanji[] } } */
export interface ExamKanji {
  ch: string
  zh: Zh
  /** The form used in Taiwan, when it differs. */
  trad?: string
  /** Katakana, and hiragana with a dot before the okurigana: た.べる */
  on: string[]
  kun: string[]
  words: Example[]
  tip?: Zh
}
export interface Quiz {
  /** ＿ is the gap. */
  q: Jp
  options: Jp[]
  answer: number
  why: Zh
}
/** content/exam/<level>/grammar.json: { points: GrammarPoint[] } */
export interface GrammarPoint {
  id: string
  unit: string
  title: string
  zh: Zh
  /** How it is put together: "動詞て形＋ください" */
  form: string
  explain: Zh
  watch?: Zh
  ex: Example[]
  quiz: Quiz[]
  /** A sentence in pieces, in the right order. */
  order: { parts: Jp[]; zh: Zh }[]
}

export interface Line {
  /** a: WhiteCUL, b: the other voice, n: narrator (voice a). */
  who: 'a' | 'b' | 'n'
  jp: Jp
  zh: Zh
}
export interface Question {
  q: Jp
  zh?: Zh
  options: Jp[]
  answer: number
  why: Zh
}
export interface Reading {
  id: string
  unit?: string
  title: Zh
  text: Example[]
  qs: Question[]
}
/** task: what to do; point: a detail; say: what to say here; reply: the right answer to one line. */
export interface Listening {
  id: string
  unit?: string
  kind: 'task' | 'point' | 'say' | 'reply'
  /** What the learner reads or sees first. */
  scene: Zh
  lines: Line[]
  /** Read aloud after the lines. For say and reply it may be empty: the options themselves are read aloud. */
  q: Jp
  options: Jp[]
  answer: number
  why: Zh
}
/** content/exam/<level>/practice.json: { reading: Reading[], listening: Listening[] }, one or more of each per unit */

export interface MockPart {
  /** "もんだい1" */
  name: string
  kind: 'pick' | 'read' | 'listen' | 'star'
  ask: Jp
  zh: Zh
  /** pick: options for a sentence, whose tested part is in [ ] or a ＿. star: four pieces, `answer` belongs at ★. */
  pick?: Question[]
  read?: Reading[]
  listen?: Listening[]
}
/** content/exam/<level>/mock-1.json, mock-2.json */
export interface Mock {
  id: string
  level: Level
  title: Zh
  sections: { id: 'vocab' | 'grammar' | 'listening'; name: string; zh: Zh; minutes: number; parts: MockPart[] }[]
}

/** content/life/<id>.json */
export interface Scene {
  id: string
  order: number
  title: Zh
  /** The sign over the shop. */
  sign: Jp
  pic: string
  color: string
  level: Level
  goal: Zh
  words: { jp: Jp; zh: Zh; pic: string }[]
  /** `swap` replaces the part in [ ] of both the sentence and its meaning. */
  phrases: { jp: Jp; zh: Zh; when: Zh; swap?: Example[] }[]
  /** The learner is `you`. */
  talks: { title: Zh; place: Zh; you: 'a'; lines: (Line & { tip?: Zh })[] }[]
  /** You hear this: what do you say? */
  replies: { hear: Example; options: { jp: Jp; zh: Zh; ok: boolean; why: Zh }[] }[]
  signs: { jp: Jp; zh: Zh; where: Zh }[]
  tips: Zh[]
}
/** content/life/numbers.json, for the listening game */
export interface Numbers {
  sets: { id: string; title: Zh; pic: string; items: { jp: Jp; zh: Zh; show: string }[] }[]
}
