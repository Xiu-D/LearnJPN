import { dayNumber, type Cards } from '../srs'
import { sounds, type Heard } from '../speech'
import { wordItem } from './content'
import { plain, reading, unmark, type Voice } from './ruby'
import { studyCard, type Study } from './state'
import type { Example, Jp, Numbers, Scene, Zh } from './types'

export const PARTS = [
  ['words', '單字'],
  ['phrases', '常用句'],
  ['talk', '對話'],
  ['replies', '應對'],
  ['signs', '看懂標示'],
] as const
export type Part = (typeof PARTS)[number][0]
export const partId = (scene: { id: string }, part: Part) => `life-${scene.id}/${part}`
/** One talk of the part 對話, which is finished once all of them have been acted. */
export const talkId = (scene: { id: string }, i: number) => `${partId(scene, 'talk')}-${i + 1}`

export function lifeProgress(study: Pick<Study, 'done'>, scene: { id: string }) {
  const lit = PARTS.map(([p]) => partId(scene, p) in study.done)
  const at = lit.indexOf(false)
  return { lit, count: lit.filter(Boolean).length, next: at < 0 ? null : PARTS[at]![0] }
}
/** The shop to go to: one that was begun, else the first untouched one, else the first. */
export function nextScene<T extends { id: string }>(study: Pick<Study, 'done'>, scenes: T[]): T | undefined {
  const count = (s: T) => lifeProgress(study, s).count
  return scenes.find((s) => count(s) > 0 && count(s) < PARTS.length) ?? scenes.find((s) => !count(s)) ?? scenes[0]
}

export type Rng = () => number
export type LifeWord = Scene['words'][number]
export interface Option {
  jp?: Jp
  zh?: Zh
  pic?: string
  /** A number as it is written on a tag or a clock. */
  show?: string
  /** Shown once answered; without one, a right answer moves on by itself. */
  why?: Zh
}
export type LifeStep =
  | { t: 'meet'; word: LifeWord }
  | {
      t: 'ask'
      ask: Zh
      sound?: { jp: Jp; voice: Voice }
      /** What is seen from the start. */
      jp?: Jp
      zh?: Zh
      note?: Zh
      sign?: { jp: Jp; look: SignLook }
      /** What is shown once answered. */
      after: { jp?: Jp; zh?: Zh; note?: Zh }
      options: Option[]
      answer: number
      card: string | null
    }
  | { t: 'keys'; ask: Zh; sound: { jp: Jp; voice: Voice }; show: string; after: { jp: Jp }; card: null }
export type Ask = Extract<LifeStep, { t: 'ask' }>

export function shuffle<T>(list: readonly T[], rng: Rng): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}
/** The right one and up to `n` others that differ from it, and from each other, in everything `key` returns. */
function among<T>(right: T, others: readonly T[], n: number, key: (x: T) => string[], rng: Rng) {
  const taken = new Set(key(right))
  const list = [right]
  for (const o of shuffle(others, rng)) {
    if (list.length > n) break
    const k = key(o)
    if (k.some((x) => taken.has(x))) continue
    k.forEach((x) => taken.add(x))
    list.push(o)
  }
  const options = shuffle(list, rng)
  return { options, answer: options.indexOf(right) }
}

function wordAsk(w: LifeWord, all: LifeWord[], skill: 'listen' | 'read', rng: Rng): Ask {
  const { options, answer } = among(w, all, 3, (x) => [x.zh, x.pic, `:${reading(x.jp)}`], rng)
  return {
    t: 'ask',
    ask: skill === 'listen' ? '聽到什麼？' : '這是什麼意思？',
    ...(skill === 'listen' ? { sound: { jp: w.jp, voice: 'a' as const } } : { jp: w.jp }),
    after: { jp: w.jp, zh: w.zh },
    // The picture belongs to the sound; reading has to lead to the meaning by itself.
    options: options.map((o) => (skill === 'listen' ? { pic: o.pic, zh: o.zh } : { zh: o.zh })),
    answer,
    card: studyCard(wordItem('life', w), skill),
  }
}
/** Four words at a time: meet them, hear them, and read them once the next four are under way. */
export function wordSteps(scene: Scene, rng: Rng): LifeStep[] {
  const { words } = scene
  const out: LifeStep[] = []
  let before: LifeWord[] = []
  for (let i = 0; i < words.length; i += 4) {
    const four = words.slice(i, i + 4)
    out.push(...four.map((word) => ({ t: 'meet' as const, word })))
    out.push(...shuffle([...four.map((w) => wordAsk(w, words, 'listen', rng)), ...before.map((w) => wordAsk(w, words, 'read', rng))], rng))
    before = four
  }
  return [...out, ...shuffle(before, rng).map((w) => wordAsk(w, words, 'read', rng))]
}

export type Phrase = Scene['phrases'][number]
/** What may stand in the brackets, the original first. */
export const choicesOf = (p: Phrase): Example[] => {
  const own: Example = [/\[([^\]]*)\]/.exec(p.jp)?.[1] ?? '', /\[([^\]]*)\]/.exec(p.zh)?.[1] ?? '']
  return p.swap ? [own, ...p.swap.filter(([jp]) => plain(jp) !== plain(own[0]))] : []
}
export const swapped = (p: Phrase, [jp, zh]: Example): Phrase => ({ ...p, jp: p.jp.replace(/\[[^\]]*\]/, () => `[${unmark(jp)}]`), zh: p.zh.replace(/\[[^\]]*\]/, () => `[${unmark(zh)}]`) })

export function phraseSteps(scene: Scene, rng: Rng, most = 6): LifeStep[] {
  return shuffle(scene.phrases, rng).slice(0, most).map((p, i): LifeStep => {
    const { options, answer } = among(p, scene.phrases, 2, (x) => [unmark(x.zh), plain(x.jp)], rng)
    const about = { after: { jp: unmark(p.jp), zh: unmark(p.zh) }, answer, card: null }
    return i % 2
      ? { t: 'ask', ask: '這時候怎麼說？', zh: unmark(p.zh), note: p.when, options: options.map((o) => ({ jp: unmark(o.jp) })), ...about }
      : { t: 'ask', ask: '這句是什麼意思？', sound: { jp: unmark(p.jp), voice: 'a' }, options: options.map((o) => ({ zh: unmark(o.zh) })), ...about }
  })
}

export const replySteps = (scene: Scene, rng: Rng): LifeStep[] =>
  shuffle(scene.replies, rng).map((r): LifeStep => {
    const options = shuffle(r.options, rng)
    return {
      t: 'ask',
      ask: '對方這樣說，你怎麼回？',
      sound: { jp: r.hear[0], voice: 'b' },
      after: { jp: r.hear[0], zh: r.hear[1] },
      options: options.map(({ jp, zh, why }) => ({ jp, zh, why })),
      answer: options.findIndex((o) => o.ok),
      card: null,
    }
  })

/** What a sign is made of. `men` and `women` are the blue and red curtains of a bath, `led` the lit boards of trains, `phone` a screen. */
export type SignLook = 'price' | 'stop' | 'halt' | 'care' | 'exit' | 'men' | 'women' | 'led' | 'phone' | 'way' | 'plate' | 'paper'
const LOOKS: [SignLook, RegExp, RegExp?][] = [
  ['men', /^男湯?$/],
  ['women', /^女湯?$/],
  ['halt', /^止まれ$/],
  ['exit', /非常口|避難/],
  ['led', /回送|遅延|空車|到着|出発/],
  ['price', /円$|割引|引き$|セール|無料|半額|特売|お得|税込|税抜|免税/],
  ['stop', /禁|止|ご遠慮|ないで|不可|お断り/],
  ['care', /注意|危険|故障|非常|緊急/],
  ['phone', /既読|未読|送信|受信/, /手機|畫面|預報|App/],
  ['plate', /営業|準備中|診[察療]中|開店|閉店|定休|休診|本日|支度|予約席|満[室席]|^[押引]/],
  ['way', /[口場所室席階線]$|風呂|のりば|トイレ|手洗|受付$|案内|会計|精算|レジ|方面|行き|番|専用|〒/, /指示|標示|標誌|上方|看板|招牌|通道|大廳/],
  ['plate', /^$/, /門上|門口/],
]
export function signLook(jp: Jp, where: Zh): SignLook {
  const s = plain(jp)
  return LOOKS.find(([, text, place]) => text.test(s) || place?.test(where))?.[0] ?? 'paper'
}
export const signSteps = (scene: Scene, rng: Rng): LifeStep[] =>
  shuffle(scene.signs, rng).map((s): LifeStep => {
    const { options, answer } = among(s, scene.signs, 3, (x) => [x.zh, plain(x.jp)], rng)
    return { t: 'ask', ask: '這塊牌子在說什麼？', sign: { jp: s.jp, look: signLook(s.jp, s.where) }, after: { jp: s.jp, zh: s.zh, note: s.where }, options: options.map((o) => ({ zh: o.zh })), answer, card: null }
  })

/** Due words of everyday life. Cards exist only for words that were met, so scenes not visited stay out. */
export function buildLifeReview(cards: Cards, today = dayNumber(), scenes: Scene[], rng: Rng = Math.random, most = 30): LifeStep[] {
  const home = new Map<string, { word: LifeWord; scene: Scene }>()
  for (const scene of scenes) for (const word of scene.words) if (!home.has(wordItem('life', word))) home.set(wordItem('life', word), { word, scene })
  return Object.entries(cards)
    .filter(([id, c]) => id.startsWith('life|') && c.due <= today)
    .sort(([, a], [, b]) => a.due - b.due || a.box - b.box)
    .flatMap(([id]) => {
      const cut = id.lastIndexOf(':')
      const at = home.get(id.slice(0, cut))
      return at ? [wordAsk(at.word, at.scene.words, id.slice(cut + 1) === 'read' ? 'read' : 'listen', rng)] : []
    })
    .slice(0, most)
}

/* Numbers by ear */

/** Digits that are taken for each other when heard: いち and しち, よん and はち. */
const LIKE: Record<string, string> = { 0: '', 1: '78', 2: '31', 3: '48', 4: '87', 5: '96', 6: '83', 7: '18', 8: '461', 9: '65' }
/** Days have names of their own: よっか and ようか, ふつか and はつか. */
const DAYS: Record<number, number[]> = { 1: [7, 11], 2: [20, 12], 3: [6, 4], 4: [8, 14], 5: [9, 15], 6: [3, 8], 7: [1, 8], 8: [4, 18], 9: [5, 10], 10: [9, 20], 20: [2, 8], 14: [4, 18], 18: [8, 14], 24: [14, 28] }

/** One number changed a little, nearest first: digits that trade places, then digits that sound alike. */
function twists(n: string, most: number, pad: boolean, day: boolean, rng: Rng): string[] {
  const digits = n.replace(/,/g, '')
  const swaps: string[] = []
  for (let i = 0; i + 1 < digits.length; i++) swaps.push(digits.slice(0, i) + digits[i + 1] + digits[i] + digits.slice(i + 2))
  const alike = [...digits].flatMap((d, i) => [...LIKE[d]!].map((x) => digits.slice(0, i) + x + digits.slice(i + 1)))
  const near = most < 100 && digits.length > 1 ? [-10, 10, -1, 1].map((x) => String(Number(digits) + x)) : []
  const all = day && DAYS[Number(digits)] ? [...DAYS[Number(digits)]!.map(String), ...shuffle(alike, rng)] : [...shuffle(swaps, rng).slice(0, 2), ...shuffle([...alike, ...near], rng)]
  const ok = (s: string) => /^\d+$/.test(s) && s !== digits && (digits[0] === '0' || s[0] !== '0' || s === '0') && Number(s) <= most && (most === Infinity || pad || Number(s) > 0)
  return all.map((s) => (pad ? s.padStart(digits.length, '0') : s)).filter(ok).map((s) => (n.includes(',') || (!pad && s.length > 4 && digits.length > 4) ? s.replace(/\B(?=(\d{3})+$)/g, ',') : s))
}
/** Up to three wrong answers close to what was said. `others` fill in where there is nothing to twist. */
export function nearMisses(show: string, others: string[], rng: Rng, n = 3): string[] {
  const parts = [...show.normalize('NFKC').matchAll(/(\d[\d,]*)([^\d]?)/g)]
  const text = show.normalize('NFKC')
  const each = parts.map((m, i) => {
    const before = text[m.index - 1] ?? ''
    const unit = m[2]!
    // Area codes are never the hard part.
    if (i === 0 && unit === '-') return []
    const clock = before === ':' || unit === ':'
    const v = Number(m[1]!.replace(/,/g, ''))
    const most = unit === '月' ? 12 : unit === '日' ? 31 : before === ':' || unit === '分' || unit === '秒' ? 59 : unit === '時' || clock ? (v > 12 ? 23 : 12) : Infinity
    return twists(m[1]!, most, before === ':', unit === '日', rng).map((s) => text.slice(0, m.index) + s + text.slice(m.index + parts[i]![1]!.length))
  })
  const half = /午[前後]/.test(text) ? [text.replace(/午[前後]/, (x) => (x === '午前' ? '午後' : '午前'))] : []
  // 4月31日 would give itself away.
  const real = (s: string) => {
    const [, month, day] = /(\d+)月(\d+)日/.exec(s) ?? []
    return !month || Number(day) <= new Date(2028, Number(month), 0).getDate()
  }
  const out = new Set<string>()
  // In turn from every number in it, so that both the hour and the minutes matter.
  for (let i = 0; i < 12 && out.size < n; i++) for (const list of shuffle(each, rng)) if (list[i] && real(list[i]!) && out.size < n) out.add(list[i]!)
  if (half[0] && !out.has(half[0])) out.size >= n ? (out.delete([...out].at(-1)!), out.add(half[0])) : out.add(half[0])
  for (const o of shuffle(others, rng)) if (out.size < n && o !== show && !out.has(o)) out.add(o)
  out.delete(text)
  return [...out].slice(0, n)
}

export type NumberSet = Numbers['sets'][number]
const PRICE = /^[¥￥]?\s*[\d,，]+\s*円?$/
/** What to type on the keypad, or null when it is not a price. */
export const priceOf = (show: string) => (PRICE.test(show) && /[¥￥円]/.test(show) ? show.replace(/\D/g, '') : null)
export const PER_ROUND = 10
export function numberSteps(sets: NumberSet[], typed: boolean, rng: Rng): LifeStep[] {
  const all = sets.flatMap((s) => s.items.filter((x) => !typed || priceOf(x.show)).map((item) => ({ item, set: s })))
  if (!all.length) return []
  const list = shuffle(all, rng)
  while (list.length < PER_ROUND) list.push(...shuffle(all, rng))
  return list.slice(0, PER_ROUND).map(({ item, set }): LifeStep => {
    const about = { sound: { jp: item.jp, voice: 'b' as const }, card: null }
    if (typed) return { t: 'keys', ask: '多少錢？', show: item.show, after: { jp: item.jp }, ...about }
    const options = shuffle([item.show, ...nearMisses(item.show, set.items.filter((x) => reading(x.jp) !== reading(item.jp)).map((x) => x.show), rng)], rng)
    return { t: 'ask', ask: '聽到的是哪一個？', after: { jp: item.jp, zh: item.zh }, options: options.map((show) => ({ show })), answer: options.indexOf(item.show), ...about }
  })
}

/* What the phone understood of a whole sentence */

const COUNTED: Record<string, string> = { ひとつ: '1つ', ふたつ: '2つ', みっつ: '3つ', よっつ: '4つ', いつつ: '5つ', むっつ: '6つ', ななつ: '7つ', やっつ: '8つ', ここのつ: '9つ', ひとり: '1人', ふたり: '2人' }
const UNITS: Record<string, number> = { 十: 10, 百: 100, 千: 1000, 万: 10000 }
/** Every number in digits, for iOS writes 2人, 二人 and 1万円 as it pleases. */
const inDigits = (s: string) =>
  s
    .normalize('NFKC')
    .replace(new RegExp(Object.keys(COUNTED).join('|'), 'g'), (w) => COUNTED[w]!)
    .replace(/(\d),(?=\d{3})/g, '$1')
    .replace(/[\d〇零一二三四五六七八九十百千万]+/g, (run) => {
      let all = 0
      let part = 0
      let n: number | null = null
      for (const c of run) {
        const unit = UNITS[c]
        if (!unit) n = (n ?? 0) * 10 + (/\d/.test(c) ? Number(c) : Math.max(0, '〇一二三四五六七八九'.indexOf(c)))
        else if (unit < 10000) (part += (n ?? 1) * unit), (n = null)
        else (all += (part + (n ?? (part ? 0 : 1))) * unit), (part = 0), (n = null)
      }
      return String(all + part + (n ?? 0))
    })
/** は and へ are written one way and said another; which one iOS gives as the reading varies. */
const flat = (s: string) => sounds(inDigits(s)).toLowerCase().replace(/は/g, 'わ').replace(/へ/g, 'え').replace(/^(えっと|えと|あのお|あの|ええ)+(?=.{3})/, '')

/** How alike two lines are, 0 to 1, and what stands in one in place of what in the other. */
function compare(a: string, b: string): { like: number; swaps: [string, string][] } {
  const cost = [Array.from({ length: b.length + 1 }, (_, j) => j)]
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(row[j - 1]! + 1, cost[i - 1]![j]! + 1, cost[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
    cost.push(row)
  }
  const swaps: [string, string][] = []
  let [x, y] = ['', '']
  const cut = () => (x && y && swaps.push([x, y]), ([x, y] = ['', '']))
  for (let i = a.length, j = b.length; i || j; ) {
    const here = cost[i]![j]!
    if (i && j && a[i - 1] === b[j - 1] && here === cost[i - 1]![j - 1]) cut(), i--, j--
    else if (i && j && here === cost[i - 1]![j - 1]! + 1) (x = a[--i]! + x), (y = b[--j]! + y)
    else if (i && here === cost[i - 1]![j]! + 1) x = a[--i]! + x
    else y = b[--j]! + y
  }
  cut()
  return { like: 1 - cost[a.length]![b.length]! / Math.max(a.length, b.length, 1), swaps }
}
/** Another word, not a sound misheard. A kanji or a digit is a word by itself. */
const another = ([x, y]: [string, string]) => /[\p{Script=Han}\da-z]/u.test(x + y) || (Math.min(x.length, y.length) > 1 && Math.max(x.length, y.length) > 2)
const NOT = /(?<!すみ)ません|ない|なかった/g
const count = (s: string, what: RegExp) => s.match(what)?.length ?? 0
const all = (s: string, what: RegExp) => [...inDigits(s).toUpperCase().matchAll(what)].map((m) => m[0])
/** Whether one says yes, M or 3 where the other says no, L or 4: a small change of sound, but nobody would take it for the same. */
function against(want: Jp, { text, reading: read }: Heard) {
  const said = reading(want)
  if (count(said, NOT) !== count(read, NOT)) return true
  if ((/^はい/.test(said) && /^いいえ/.test(read)) || (/^いいえ/.test(said) && /^はい/.test(read))) return true
  return [/\d+/g, /[A-Z]+/g].some((what) => {
    const [a, b] = [all(plain(want), what), all(text, what)]
    return a.some((x) => !b.includes(x)) && b.some((x) => !a.includes(x))
  })
}

export type LineGrade = { grade: 'clear' | 'close' | 'none' } | { grade: 'other'; text: string }
/** How much of the line came through. A sentence with a sound misheard or a part left out was still understood; one with another word in it was not. */
export function matchLine(want: Jp, heard: Heard[]): LineGrade {
  if (!heard.length) return { grade: 'none' }
  const goals = [reading(want), plain(want)]
  // Stretches of it from one comma or stop to another: iOS may lose what comes before a pause.
  const parts = goals.flatMap((g) => {
    const each = g.split(/(?<=[、。！？])/)
    return each.flatMap((_, i) => each.slice(i).map((_, n) => flat(each.slice(i, i + n + 1).join(''))))
  })
  let best = 0
  for (const h of heard.slice(0, 3))
    for (const said of [h.reading, h.text].map(flat)) {
      if (goals.some((g) => flat(g) === said)) return { grade: 'clear' }
      if (said.length > 3 && parts.includes(said)) best = Math.max(best, 0.7)
      if (against(want, h)) continue
      for (const g of goals) {
        const { like, swaps } = compare(said, flat(g))
        if (!swaps.some(another)) best = Math.max(best, !swaps.length && like >= 0.6 ? Math.max(like, 0.7) : like)
      }
    }
  return best >= 0.85 ? { grade: 'clear' } : best >= 0.7 ? { grade: 'close' } : { grade: 'other', text: heard[0]!.text }
}

/** Black or white, whichever is easier to read on a colour. */
export function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.22 ? '#1c2b2d' : '#fff'
}
