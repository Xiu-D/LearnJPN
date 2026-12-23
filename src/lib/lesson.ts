import { KANA, UNITS, WORDS, enlarge, kanaIn, kanaOf, lookalikes, sizeTwin, soundOf, unitOf, type Stage, type Unit, type Word } from '../data/course'
import { cardId, dueCards, type Cards, type Skill } from './srs'
import type { Level } from './stroke'

export type ChoiceMode = 'kana-romaji' | 'romaji-kana' | 'sound-kana' | 'word-picture' | 'sound-picture'

export type Exercise =
  | { t: 'song'; row: string }
  | { t: 'meet'; ch: string }
  /** Kana that follow one rule, shown together: か行 with dots, or き with each small letter. */
  | { t: 'rule'; list: string[] }
  | { t: 'word'; word: string }
  | { t: 'choice'; mode: ChoiceMode; answer: string; options: string[] }
  | { t: 'karuta'; board: string[]; calls: string[] }
  /** `heard`: dictation, so it grades listening rather than writing. */
  | { t: 'write'; ch: string; level: Level; heard?: boolean }
  /** `sound`: a kana such as きゃ, put together from its two letters. */
  | { t: 'order'; answer: string[]; tiles: string[]; word?: string; sound?: string }
  /** `recall`: only the picture is shown, so the word has to come from memory. */
  | { t: 'speak'; word: string; recall?: boolean }

export type Rng = () => number

export function shuffle<T>(list: readonly T[], rng: Rng): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}

/** Everything taught up to and including this unit, in the same script. */
const unitsThrough = (u: Unit) => UNITS.filter((x) => x.script === u.script).slice(0, UNITS.filter((x) => x.script === u.script).indexOf(u) + 1)

/** The answer plus up to `n - 1` distractors: lookalikes first, then the same row, then anything known. */
export function options(answer: string, known: string[], n: number, rng: Rng): string[] {
  const pool = known.filter((c) => c !== answer && soundOf(c) !== soundOf(answer))
  const alike = new Set(lookalikes(answer))
  const row = kanaOf(answer).row
  const rank = (c: string) => (alike.has(c) ? 0 : kanaOf(c).row === row ? 1 : 2)
  const picked: string[] = []
  for (const c of shuffle(pool, rng).sort((a, b) => rank(a) - rank(b)))
    if (picked.length < n - 1 && !picked.some((p) => soundOf(p) === soundOf(c))) picked.push(c)
  return shuffle([answer, ...picked], rng)
}

export function pictures(answer: string, known: Word[], rng: Rng): string[] {
  const twin = sizeTwin(WORDS.get(answer)!)
  const others = shuffle(known.filter((w) => w.kana !== answer), rng).sort((a, b) => Number(b === twin) - Number(a === twin)).slice(0, 3)
  return shuffle([answer, ...others.map((w) => w.kana)], rng)
}

const choice = (mode: ChoiceMode, answer: string, opts: string[]): Exercise => ({ t: 'choice', mode, answer, options: opts })

function karuta(must: string[], known: string[], size: number, calls: number, rng: Rng): Exercise {
  const board: string[] = []
  const alike = new Set(must.flatMap(lookalikes))
  for (const c of [...must, ...shuffle(known, rng).sort((a, b) => Number(alike.has(b)) - Number(alike.has(a)))])
    if (board.length < size && !board.some((b) => soundOf(b) === soundOf(c))) board.push(c)
  return { t: 'karuta', board: shuffle(board, rng), calls: shuffle(board.slice(0, calls), rng) }
}

function spell(word: string, known: string[], rng: Rng): Exercise {
  const answer = kanaIn(word)
  // The word is read aloud, so a tile that sounds like one of its kana would be a second right answer.
  const sounds = new Set(answer.filter((c) => KANA.has(c)).map(soundOf))
  // One tile that could pass for a right one, か for が say, and the rest at random.
  const pool = shuffle(known.filter((c) => !sounds.has(soundOf(c))), rng)
  const alike = pool.find((c) => answer.some((a) => a !== 'ー' && lookalikes(a).includes(c)))
  const extra = [...new Set([...(alike ? [alike] : []), ...pool])].slice(0, Math.max(1, Math.min(3, 6 - answer.length)))
  return { t: 'order', word, answer, tiles: shuffle([...answer, ...extra], rng) }
}

/** きゃ from き and ゃ, with the full-size や, another small letter and another first letter in the way. */
function build(ch: string, known: string[], rng: Rng): Exercise {
  const [first, small] = [...ch] as [string, string]
  const otherSmall = shuffle([...(kanaOf(ch).script === 'h' ? 'ゃゅょ' : 'ャュョ')].filter((c) => c !== small), rng)[0]!
  const otherFirst = lookalikes(first).find((c) => known.includes(c)) ?? shuffle(known.filter((c) => c.length === 1 && c !== first && c !== enlarge(small)), rng)[0]!
  return { t: 'order', sound: ch, answer: [first, small], tiles: shuffle([first, small, enlarge(small), otherSmall, otherFirst], rng) }
}

function notInOrder(list: string[], rng: Rng) {
  let out = shuffle(list, rng)
  while (list.length > 1 && out.join() === list.join()) out = shuffle(list, rng)
  return out
}

/** `hears`: the device can recognise speech, so words can be asked for out loud. */
export function buildLesson(unit: Unit, stage: Stage, seen: Record<string, number>, rng: Rng, cards: Cards = {}, hears = false): Exercise[] {
  const path = unitsThrough(unit)
  const row = unit.kana.map((k) => k.ch)
  const older = path.slice(0, -1).flatMap((u) => u.kana.map((k) => k.ch))
  const known = [...older, ...row]

  if (unit.kind !== 'plain' && stage < 2) {
    // These follow a rule, so they come in groups: five with dots, or three with small letters.
    const size = unit.kind === 'voiced' ? 5 : 3
    const groups = Array.from({ length: row.length / size }, (_, i) => row.slice(i * size, (i + 1) * size))
    if (stage === 0) {
      const out: Exercise[] = [{ t: 'song', row: unit.row }]
      const bases = [...new Set(unit.kana.map((k) => k.from!))]
      for (const ch of shuffle(bases, rng).slice(0, 2)) out.push(choice('romaji-kana', ch, options(ch, older.filter((c) => c.length === 1), 4, rng)))
      const met = [...older]
      for (const group of groups) {
        met.push(...group)
        out.push({ t: 'rule', list: group })
        for (const ch of shuffle(group, rng)) out.push(choice('kana-romaji', ch, options(ch, met, 4, rng)))
      }
      const listen = groups.length > 2 ? groups.map((g) => shuffle(g, rng)[0]!) : row
      for (const ch of shuffle(listen, rng)) out.push(choice('sound-kana', ch, options(ch, known, 4, rng)))
      const board = Math.max(8, row.length)
      out.push(karuta(row, older, board, Math.min(board, row.length + 2), rng))
      return out
    }
    const out: Exercise[] = unit.kind === 'blend' ? groups.map((g) => build(shuffle(g, rng)[0]!, older, rng)) : []
    // Tracing one of each group shows where the dots or the small letter go.
    for (const [first, ...rest] of groups) out.push({ t: 'write', ch: first!, level: 0 }, ...rest.map((ch): Exercise => ({ t: 'write', ch, level: 1 })))
    const firsts = groups.map((g) => g[0]!)
    const byHeart = unit.kind === 'voiced' ? row : [...firsts, ...shuffle(row.filter((c) => !firsts.includes(c)), rng)].slice(0, 3)
    for (const ch of shuffle(byHeart, rng)) out.push({ t: 'write', ch, level: 2 })
    if (unit.kind === 'voiced') out.push({ t: 'order', answer: row, tiles: notInOrder(row, rng) })
    return out
  }

  if (stage === 0) {
    const out: Exercise[] = [{ t: 'song', row: unit.row }]
    const met = [...older]
    // Open with a little recall of earlier rows, weakest first, before anything new.
    const box = (c: string) => cards[cardId(c, 'read')]?.box ?? 0
    for (const ch of shuffle(older, rng).sort((a, b) => box(a) - box(b)).slice(0, 2)) out.push(choice('romaji-kana', ch, options(ch, older, 4, rng)))
    for (const group of [row.slice(0, 2), row.slice(2)]) {
      for (const ch of group) out.push({ t: 'meet', ch })
      met.push(...group)
      for (const ch of shuffle(group, rng)) out.push(choice('kana-romaji', ch, options(ch, met, 4, rng)))
    }
    for (const ch of shuffle(row, rng)) out.push(choice('sound-kana', ch, options(ch, known, 4, rng)))
    if (row.length < 5) for (const ch of shuffle(row, rng)) out.push(choice('romaji-kana', ch, options(ch, known, 4, rng)))
    out.push(karuta(row, older, 8, row.length + Math.min(2, older.length), rng))
    return out
  }

  if (stage === 1) {
    const out: Exercise[] = []
    for (const group of [row.slice(0, 2), row.slice(2)]) {
      for (const ch of group) out.push({ t: 'write', ch, level: 0 })
      for (const ch of shuffle(group, rng)) out.push({ t: 'write', ch, level: 1 })
    }
    for (const ch of shuffle([...row, ...shuffle(older, rng).slice(0, 2)], rng)) out.push({ t: 'write', ch, level: 2 })
    out.push({ t: 'order', answer: row, tiles: notInOrder(row, rng) })
    return out
  }

  const words = shuffle(unit.words, rng).sort((a, b) => (seen[a.kana] ?? 0) - (seen[b.kana] ?? 0)).slice(0, 4).map((w) => w.kana)
  const knownWords = path.flatMap((u) => u.words)
  // The first katakana row has too few words for four pictures, so borrow hiragana ones.
  const picturePool = knownWords.length > 3 ? knownWords : [...knownWords, ...UNITS[0]!.words]
  const out: Exercise[] = []
  for (const group of [words.slice(0, 2), words.slice(2)]) {
    for (const w of group) out.push({ t: 'word', word: w }, spell(w, known, rng))
    for (const w of shuffle(group, rng)) out.push(choice(rng() < 0.5 ? 'word-picture' : 'sound-picture', w, pictures(w, picturePool, rng)))
  }
  for (const w of words.slice(0, 2)) out.push({ t: 'speak', word: w })
  if (hears) for (const w of words.slice(2).filter((x) => x.length > 1)) out.push({ t: 'speak', word: w, recall: true })
  out.push(karuta(row, older, 9, Math.min(7, known.length), rng))
  return out
}

function ask(ch: string, skill: Skill, box: number, known: string[], canWrite: boolean, rng: Rng): Exercise {
  if (skill === 'write') return { t: 'write', ch, level: box > 0 ? 2 : 1 }
  // Picking from a list is the easiest kind of remembering; once that holds, ask for the kana from nothing.
  if (skill === 'listen' && box > 1 && canWrite) return { t: 'write', ch, level: 2, heard: true }
  if (skill === 'listen') return choice('sound-kana', ch, options(ch, known, 4, rng))
  return choice(box > 1 ? 'romaji-kana' : 'kana-romaji', ch, options(ch, known, 4, rng))
}

export const REVIEW_SIZE = 15

/** Due cards first. With nothing due, `extra` practises the weakest ones instead. */
export function buildReview(cards: Cards, today: number, rng: Rng, extra = false): Exercise[] {
  let queue = dueCards(cards, today)
  if (!queue.length && extra) queue = dueCards(cards, Infinity).sort((a, b) => a.box - b.box)
  const met = [...new Set(Object.keys(cards).map((id) => id.split(':')[0]!))].filter((c) => KANA.has(c))
  return shuffle(queue.slice(0, REVIEW_SIZE), rng).map(({ ch, skill, box }) => {
    const script = kanaOf(ch).script
    const known = [...new Set([...met.filter((c) => kanaOf(c).script === script), ...unitOf(ch).kana.map((k) => k.ch)])]
    return ask(ch, skill, box, known, cardId(ch, 'write') in cards, rng)
  })
}

/** The card an exercise grades, if it grades exactly one. */
export function cardFor(ex: Exercise): string | null {
  if (ex.t === 'write') return ex.heard ? cardId(ex.ch, 'listen') : ex.level > 0 ? cardId(ex.ch, 'write') : null
  if (ex.t !== 'choice' || !KANA.has(ex.answer)) return null
  return cardId(ex.answer, ex.mode === 'sound-kana' ? 'listen' : 'read')
}

/** The same question again after a mistake, with its options in a new order. */
export function again(ex: Exercise, rng: Rng): Exercise {
  if (ex.t === 'choice') return { ...ex, options: shuffle(ex.options, rng) }
  if (ex.t === 'order') return { ...ex, tiles: notInOrder(ex.tiles, rng) }
  if (ex.t === 'write') return { ...ex, level: Math.max(0, ex.level - 1) as Level }
  return ex
}

export const colorsOf = (ex: Exercise): { color: string; on: string } | null => {
  const ch = ex.t === 'meet' || ex.t === 'write' ? ex.ch : ex.t === 'rule' ? ex.list[0]! : ex.t === 'choice' && KANA.has(ex.answer) ? ex.answer : null
  if (ch) return unitOf(ch)
  const w = ex.t === 'word' || ex.t === 'speak' ? ex.word : null
  return w ? (UNITS.find((u) => u.words.some((x) => x === WORDS.get(w))) ?? null) : null
}
