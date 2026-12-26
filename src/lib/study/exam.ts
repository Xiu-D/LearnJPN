import { shuffle, type Rng } from '../lesson'
import { INTERVALS, dayNumber, dueCards, type Cards } from '../srs'
import { PLAN, grammarItem, kanjiItem, wordItem, type LevelData } from './content'
import { answerVoice } from './mock'
import { marked, plain, reading, unmark, type Voice } from './ruby'
import { STUDY_SKILLS, studyCard, type Study } from './state'
import type { Example, ExamKanji, ExamWord, GrammarPoint, Jp, Listening, Reading, Zh } from './types'

/** A word to learn: from the exam lists, or from content/life with less to say about it. */
export type StudyWord = Pick<ExamWord, 'jp' | 'zh'> & Partial<ExamWord> & { pic?: string }

/**
 * mean: what it means. heard: the same, by ear. yomi: how the kanji are read. hyoki: how the kana are written.
 * gap: the word missing from a sentence. form: the grammar missing from one.
 */
export type Ask = 'mean' | 'heard' | 'yomi' | 'hyoki' | 'gap' | 'form'
/** Every question with options, texts and listening apart. */
export interface PickEx {
  t: 'pick'
  ask: Ask
  /** Graded by the answer. */
  card: string | null
  /** The question; what it is about is in [ ]. */
  q: Jp
  /** Read aloud. */
  sound: Jp
  /** Shown with the question. */
  zh?: Zh
  options: string[]
  answer: number
  /** Shown once answered: the sentence as it should be, its meaning, and the reason. */
  full?: Jp
  after?: Zh
  why?: Zh
  /** For the list of what to look at again. */
  miss: Example
}
export type StudyEx =
  | { t: 'meet'; word: StudyWord }
  | PickEx
  | { t: 'pairs'; pairs: { jp: Jp; zh: Zh; card: string | null }[] }
  | { t: 'kanji'; kanji: ExamKanji }
  | { t: 'grammar'; point: GrammarPoint }
  | { t: 'order'; parts: Jp[]; tiles: number[]; zh: Zh; card: string | null; miss: Example }
  /** One question about a text. With the last one answered, the translation is shown. */
  | { t: 'reading'; text: Reading; at: number; last: boolean }
  | { t: 'listening'; item: Listening }

export type StepKind = 'words' | 'kanji' | 'grammar' | 'reading' | 'listening' | 'check'
export interface Step {
  /** "n5-01/words-1" */
  id: string
  unit: string
  kind: StepKind
  /** Which set, from 0. */
  n: number
  title: Zh
  note: string
}
export const PASS = 80
const SET = 7
const MINUTES: Record<StepKind, number> = { words: 6, kanji: 4, grammar: 5, reading: 4, listening: 3, check: 6 }
export const minutesOf = (s: Step) => MINUTES[s.kind]

/** Sets of about `size`, none of them with just one or two left over. */
export function split<T>(list: T[], size = SET): T[][] {
  const n = Math.max(1, Math.ceil((list.length - 1) / size))
  const out: T[][] = []
  for (let i = 0, from = 0; i < n; i++) out.push(list.slice(from, (from += Math.ceil((list.length - from) / (n - i)))))
  return list.length ? out : []
}

const of = <T>(list: Record<string, T[]>, unit: string) => list[unit] ?? []

/** What there is to do in a unit, in the order in which it builds up. The check can be taken at any time. */
export function stepsOf(unit: string, data: LevelData): Step[] {
  const words = split(of(data.words, unit))
  const kanji = split(of(data.kanji, unit))
  const step = (kind: StepKind, n: number, title: string, note: string, single = false): Step => ({ id: `${unit}/${kind}${single ? '' : `-${n + 1}`}`, unit, kind, n, title, note })
  const steps = [
    ...words.map((w, n) => step('words', n, words.length > 1 ? `單字 ${n + 1}` : '單字', `${w.slice(0, 4).map((x) => plain(x.jp)).join('、')}${w.length > 4 ? '…' : ''}`)),
    ...kanji.map((k, n) => step('kanji', n, kanji.length > 1 ? `漢字 ${n + 1}` : '漢字', k.map((x) => x.ch).join(' '))),
    ...of(data.grammar, unit).map((p, n) => step('grammar', n, plain(p.title), p.zh)),
    ...of(data.reading, unit).map((r, n) => step('reading', n, '閱讀', r.title)),
    ...(of(data.listening, unit).length ? [step('listening', 0, '聽力', `${of(data.listening, unit).length} 題`, true)] : []),
  ]
  return steps.length ? [...steps, step('check', 0, '單元測驗', `答對 ${PASS}% 就蓋章`, true)] : []
}
const stepsKept = new WeakMap<LevelData, Step[]>()
export function levelSteps(data: LevelData): Step[] {
  let all = stepsKept.get(data)
  if (!all) stepsKept.set(data, (all = PLAN[data.level].flatMap((u) => stepsOf(u.id, data))))
  return all
}

/** Goes on in the unit of the step finished last; then after it; then with whatever was skipped. */
export function nextStep(study: Pick<Study, 'done' | 'when'>, data: LevelData): Step | null {
  const all = levelSteps(data)
  const open = all.filter((s) => !(s.id in study.done))
  // Of steps finished on the same day, the furthest.
  const last = all.reduce((a, s, i) => (s.id in study.done && (a < 0 || (study.when[s.id] ?? 0) >= (study.when[all[a]!.id] ?? 0)) ? i : a), -1)
  const unit = all[last]?.unit
  return open.find((s) => s.unit === unit) ?? open.find((s) => all.indexOf(s) > last) ?? open[0] ?? null
}

// ---- Words that are near enough to be tempting, and never right as well

/** The same few thousand short texts are compared again and again. */
function memo<T>(f: (s: string) => T) {
  const kept = new Map<string, T>()
  return (s: string) => {
    if (!kept.has(s)) kept.set(s, f(s))
    return kept.get(s)!
  }
}
const written = memo(plain)
const read = memo(reading)
const glosses = memo((zh) =>
  zh
    .replace(/（[^）]*）|\([^)]*\)/g, '')
    .split(/[、，；;/・]/)
    .map((g) => g.trim())
    .filter(Boolean),
)
/** 看 and 看見, 爸爸（自己的） and 爸爸（別人的）: too close to tell which one was meant. */
const sameMeaning = (a: string, b: string) => glosses(a).some((x) => glosses(b).some((y) => x === y || (Math.min(x.length, y.length) > 1 && (x.includes(y) || y.includes(x)))))
/** Words whose Chinese differs though either would do in the same sentence. Written as in the word lists. */
const SYNONYMS = [
  '最近 このごろ',
  'できるだけ なるべく',
  'やっと とうとう ついに',
  '驚く びっくりする',
  '赤ちゃん 赤ん坊',
  'どちら どっち',
  'こちら こっち ここ',
  'そちら そっち そこ',
  'あちら あっち あそこ',
  'とても 大変 非常に ずいぶん',
  '必ず きっと ぜひ',
  'たぶん きっと',
  'だいたい ほとんど',
  'たくさん いっぱい 十分',
  'すぐ もうすぐ そろそろ',
  'どんどん だんだん',
  'でも しかし けれど けれども',
  'それから そして それに',
  'きれい 美しい',
  '変 おかしい',
  '簡単 やさしい 易しい',
  'おいしい うまい 上手',
  '丁寧 親切',
  '一生懸命 熱心',
  '無理 だめ',
  'にぎやか 盛ん',
  '少し ちょっと',
  '誰 どなた',
  '妻 家内 奥さん',
  '女の人 女 女性',
  '男の人 男 男性',
  '娘 お嬢さん',
  '家 お宅',
  '晩 夜',
  '理由 原因 訳',
  '場所 所',
  '周り 近所 近く',
  '隣 横 そば',
  '気分 気持ち',
  '食事 ご飯',
  '暖房 ストーブ',
  '上着 コート',
  'レポート 作文',
  '亡くなる 死ぬ',
  '寝る 眠る',
  '帰る 戻る',
  '話す 言う',
  '聞く 尋ねる',
  '習う 勉強する',
  '参る 伺う',
  '出かける 出発する 出る',
  '取り替える 変える',
  '壊れる 故障する',
  '落とす なくす',
  '写す 撮る',
  '手伝う 助ける',
  '連絡する 知らせる',
  '見る 見物する',
  'あげる やる',
  'ええ うん はい',
  '用事 用',
  'しっかり なるべく できるだけ',
  '嫌 嫌い',
  '祈る 願う',
  'チェックする 確認する',
  '少々 しばらく',
  'すごい ひどい 素晴らしい',
].map((g) => new Set(g.split(' ')))
const synonymsOf = memo((w) => SYNONYMS.filter((g) => g.has(w)))
const synonyms = (a: string, b: string) => synonymsOf(a).some((g) => g.has(b))
export const clash = (a: StudyWord, b: StudyWord) => written(a.jp) === written(b.jp) || read(a.jp) === read(b.jp) || sameMeaning(a.zh, b.zh) || synonyms(written(a.jp), written(b.jp))

const isVerb = (w: StudyWord) => w.pos?.startsWith('動') ?? false
interface Pooled {
  word: StudyWord
  unit?: string
}
const poolKept = new WeakMap<LevelData, Pooled[]>()
export function poolOf(data: LevelData): Pooled[] {
  let all = poolKept.get(data)
  if (!all) poolKept.set(data, (all = Object.entries(data.words).flatMap(([unit, list]) => list.map((word) => ({ word, unit })))))
  return all
}
/** Other words, the most tempting first: the same part of speech, then the same theme, then about as long. */
export function near(w: StudyWord, pool: Pooled[], n: number, rng: Rng): StudyWord[] {
  const unit = pool.find((p) => p.word === w)?.unit
  const rank = ({ word, unit: u }: Pooled) =>
    (word.pos === w.pos || (isVerb(word) && isVerb(w)) ? 4 : 0) + (unit !== undefined && u === unit ? 2 : 0) + (Math.abs(word.zh.length - w.zh.length) < 2 ? 1 : 0)
  const out: StudyWord[] = []
  const ranked = shuffle(pool, rng).map((p) => ({ word: p.word, rank: rank(p) }))
  for (const { word } of ranked.sort((a, b) => b.rank - a.rank)) if (out.length < n && !clash(word, w) && !out.some((o) => clash(o, word))) out.push(word)
  return out
}

// ---- Readings and spellings that look right

const ROWS = { a: 'あかがさざただなはばぱまやらわゃ', i: 'いきぎしじちぢにひびぴみり', u: 'うくぐすずつづぬふぶぷむゆるゅ', e: 'えけげせぜてでねへべぺめれ', o: 'おこごそぞとどのほぼぽもよろょ' }
const VOICED = { か: 'が', き: 'ぎ', く: 'ぐ', け: 'げ', こ: 'ご', さ: 'ざ', し: 'じ', す: 'ず', せ: 'ぜ', そ: 'ぞ', た: 'だ', て: 'で', と: 'ど', は: 'ば', ひ: 'び', ふ: 'ぶ', へ: 'べ', ほ: 'ぼ' }
const SWITCH: Record<string, string> = { ...VOICED, ...Object.fromEntries(Object.entries(VOICED).map(([a, b]) => [b, a])), ゅ: 'ょ', ょ: 'ゅ' }
/** Kanji whose voiced or short forms are also in use: 三階 is read さんがい and さんかい, 本当 also ほんと. */
const LOOSE_VOICE = /[階所替換軒]/
const LOOSE_LENGTH = /本当|格好|女王|面倒/

/** The slips the exam tests: a long vowel, a small っ, the two dots, ゅ for ょ. */
export function misread(kana: string, kanji: string): string[] {
  const out = new Set<string>()
  for (let i = 0; i < kana.length; i++) {
    const [c, next, before] = [kana[i]!, kana[i + 1], kana[i - 1]]
    const cut = kana.slice(0, i) + kana.slice(i + 1)
    const put = (s: string) => kana.slice(0, i + 1) + s + kana.slice(i + 1)
    const long = before && ((c === 'う' && (ROWS.o + ROWS.u).includes(before)) || (c === 'い' && ROWS.e.includes(before)))
    if (c === 'っ' && i) out.add(cut)
    if (!LOOSE_LENGTH.test(kanji)) {
      if (long) out.add(cut)
      else if ((ROWS.o + 'ゅ').includes(c) && c !== 'お' && !'うっゃゅょ'.includes(next ?? '')) out.add(put('う'))
    }
    if (next && 'かきくけこさしすせそたちつてとぱぴぷぺぽ'.includes(next) && !'っん'.includes(c)) out.add(put('っ'))
    if (SWITCH[c] && !(LOOSE_VOICE.test(kanji) && !'ゅょ'.includes(c))) out.add(kana.slice(0, i) + SWITCH[c] + kana.slice(i + 1))
  }
  out.delete(kana)
  return [...out]
}

const PIECE = /\{([^|}]+)\|([^}]+)\}/
const PIECES = new RegExp(PIECE, 'g')
export const hasKanji = (s: Jp) => /[\u3400-\u9fff々]/.test(plain(s))
/** First written part of a word, its reading, and whether kana follow. */
const first = memo((s: Jp) => {
  const [all = '', text = '', kana = ''] = PIECE.exec(s) ?? []
  return { text, kana, tail: !s.endsWith(all) }
})

/** Readings for the kanji in `s`, wrong but likely: for the part with `ch`, or the first. What follows the kanji stays the same. `others` begins with the nearest. */
function readings(s: Jp, others: Jp[], n: number, rng: Rng, ch = ''): string[] {
  const asked = [...s.matchAll(PIECES)].find((m) => m[1]!.includes(ch))
  if (!asked) return []
  const [all, text, kana] = asked as unknown as [string, string, string]
  const tail = !s.endsWith(all)
  const put = (r: string) => reading(s.slice(0, asked.index) + r + s.slice(asked.index + all.length))
  const slips = shuffle(misread(kana, text), rng).map(put)
  const rank = (o: ReturnType<typeof first>) => Math.abs(o.kana.length - kana.length) + (o.tail === tail ? 0 : 3)
  const rest = others.map(first).filter((o) => o.kana && o.text !== text).sort((a, b) => rank(a) - rank(b)).map((o) => put(o.kana))
  return [...new Set([...slips.slice(0, 2), ...rest.slice(0, 1), ...slips, ...rest])].filter((r) => r !== reading(s)).slice(0, n)
}
/** Spellings for the kana in `s`: another word's kanji before the same ending. Never one that is read the same. */
function spellings(s: Jp, others: Jp[], n: number): string[] {
  const { text, kana, tail } = first(s)
  const has = new Set([...text])
  const rank = (o: ReturnType<typeof first>) => (o.text.length === text.length ? 0 : 2) + (o.tail === tail ? 0 : 3) - ([...o.text].some((c) => has.has(c)) ? 1 : 0)
  const list = others.map(first).filter((o) => o.kana !== kana && hasKanji(o.text)).sort((a, b) => rank(a) - rank(b))
  return [...new Set(list.map((o) => plain(s.replace(PIECE, o.text))))].filter((t) => t !== plain(s)).slice(0, n)
}

// ---- The same form of another word, so that only the meaning tells them apart

const U = 'うくぐすつぬぶむる'
const ENDS = { i: 'いきぎしちにびみり', a: 'わかがさたなばまら', ba: 'えけげせてねべめれ', o: 'おこごそとのぼもろ' }
const TE: Record<string, string> = { う: 'って', つ: 'って', る: 'って', く: 'いて', ぐ: 'いで', す: 'して', ぬ: 'んで', ぶ: 'んで', む: 'んで' }
type Stem = 'dict' | 'te' | 'ta' | keyof typeof ENDS
/** What may follow each stem; in 食べ all stems look alike. Beyond ない the groups part ways: 書かれる, 食べられる. */
const AFTER: Record<Stem, RegExp> = { dict: /^$/, te: /^/, ta: /^/, i: /^(ます|まし|ませ|たい|たく|ながら|に|すぎ|やす|にく)/, a: /^な[いくけ]/, ba: /^ば/, o: /^う/ }
function stem(w: StudyWord, s: Stem): Jp | null {
  const { jp, pos } = w
  if (s === 'dict') return jp
  const body = jp.slice(0, -1)
  const last = jp.at(-1)!
  if (pos === '動3') {
    if (jp.endsWith('する')) return jp.slice(0, -2) + { te: 'して', ta: 'した', i: 'し', a: 'し', ba: 'すれ', o: 'しよ' }[s]
    const come = { te: '{来|き}て', ta: '{来|き}た', i: '{来|き}', a: '{来|こ}', ba: '{来|く}れ', o: '{来|こ}よ' }[s]
    return /\{来\|く\}る$/.test(jp) ? jp.replace(/\{来\|く\}る$/, come) : null
  }
  if (pos === '動2') return body + { te: 'て', ta: 'た', i: '', a: '', ba: 'れ', o: 'よ' }[s]
  const at = U.indexOf(last)
  if (at < 0) return null
  if (s === 'i' && /(くださ|いらっしゃ|なさ|おっしゃ|ござ)る$/.test(jp)) return body + 'い'
  if (s !== 'te' && s !== 'ta') return s === 'a' && jp === 'ある' ? null : body + ENDS[s][at]
  const te = /(\{行\|い\}|^い)く$/.test(jp) ? 'って' : TE[last]!
  return body + (s === 'te' ? te : te.replace('て', 'た').replace('で', 'だ'))
}
/** The given form of `w`, taken over by each of the others; null when the form is not one we know. */
/** The forms in which a learner meets a word, for looking it up: 食べます, 食べた, 高くない, 静かな. */
export function formsOf(w: StudyWord): Jp[] {
  if (isVerb(w)) {
    const add = (s: Stem, ...ends: string[]) => {
      const own = stem(w, s)
      return own === null ? [] : ends.map((e) => own + e)
    }
    const can = w.pos === '動2' ? add('dict', '').map((d) => d.slice(0, -1) + 'られ') : /する$/.test(w.jp) ? [w.jp.slice(0, -2) + 'でき'] : w.pos === '動1' ? add('ba', '') : []
    return [
      ...add('i', 'ます', 'ました', 'ません', 'ませんでした', 'ましょう', 'たい', 'ながら'),
      ...add('te', '', 'います', 'いる', 'ください'),
      ...add('ta', '', 'ら'),
      ...add('a', 'ない', 'なかった', 'なくて'),
      ...add('ba', 'ば'),
      ...add('o', 'う'),
      ...can.flatMap((c) => [c + 'る', c + 'ます']),
    ]
  }
  if (w.pos === 'い形' && w.jp.endsWith('い')) {
    // いい bends as よい does.
    const body = w.jp.replace(/(\{良\|い\}|い)い$/, 'よい').slice(0, -1)
    return ['く', 'くない', 'かった', 'くて', 'くなかった', 'ければ'].map((e) => body + e)
  }
  return w.pos === 'な形' ? ['な', 'に', 'で', 'だ', 'です'].map((e) => w.jp + e) : []
}
export function inForm(form: Jp, w: StudyWord, others: StudyWord[]): Jp[] | null {
  if (isVerb(w)) {
    for (const s of ['dict', 'te', 'ta', 'i', 'a', 'ba', 'o'] as Stem[]) {
      const own = stem(w, s)
      if (own === null || !form.startsWith(own) || !AFTER[s].test(form.slice(own.length))) continue
      const rest = form.slice(own.length)
      return others.flatMap((o) => (isVerb(o) ? (stem(o, s) ?? []) : [])).map((x) => x + rest)
    }
    return null
  }
  if (w.pos === 'い形' && w.jp.endsWith('い') && !/(いい|良\|い\}い)$/.test(w.jp) && form.startsWith(w.jp.slice(0, -1))) {
    const rest = form.slice(w.jp.length - 1)
    return others.filter((o) => o.pos === 'い形' && (rest === 'い' || !o.jp.endsWith('いい'))).map((o) => o.jp.slice(0, -1) + rest)
  }
  // Only 別 takes の, 複雑 and 残念 take な.
  if (w.pos === 'い形' || !form.startsWith(w.jp) || (w.pos === 'な形' && form.slice(w.jp.length).startsWith('の'))) return null
  return others.filter((o) => o.pos === w.pos).map((o) => o.jp + form.slice(w.jp.length))
}

// ---- Questions

const OPTIONS = 4
/** Puts the right option among the wrong ones; null when there is nothing to choose from. */
function choose(right: string, wrong: string[], rng: Rng) {
  const options = shuffle([right, ...new Set(wrong.filter((w) => w !== right))].slice(0, OPTIONS), rng)
  return options.length > 1 ? { options, answer: options.indexOf(right) } : null
}

/** One question about a word; null when the word has nothing to ask that way. `item` is its id for the review card. */
export function askWord(ask: Exclude<Ask, 'form'>, w: StudyWord, item: string | null, pool: Pooled[], rng: Rng): PickEx | null {
  const others = near(w, pool, 12, rng)
  const [sentence, after] = w.ex ?? [`[${w.jp}]`, undefined]
  const target = marked(sentence) || w.jp
  const base = { t: 'pick' as const, ask, card: item && studyCard(item, ask === 'heard' ? 'listen' : 'read'), sound: w.jp, miss: [w.jp, w.zh] as Example }
  if (ask === 'mean' || ask === 'heard') {
    const c = choose(w.zh, others.slice(0, 3).map((o) => o.zh), rng)
    return c && { ...base, q: w.jp, ...c }
  }
  if (ask === 'gap') {
    const forms = w.ex && inForm(target, w, near(w, pool, 30, rng).filter((o) => !/[〜～]/.test(o.jp)))
    const c = forms && forms.length > 2 && choose(target, forms.slice(0, 3), rng)
    return c ? { ...base, sound: unmark(sentence), q: sentence.replace(/\[[^\]]*\]/, '＿'), zh: after, ...c, full: sentence } : null
  }
  if (!hasKanji(first(target).text)) return null
  const more = [...others, ...shuffle(pool, rng).slice(0, 60).map((p) => p.word)].map((o) => o.jp)
  // 歌 in {歌|うた}を{歌|うた}う: the reading above the other one would tell.
  const twice = [...plain(target)].some((c) => hasKanji(c) && plain(sentence.replace(/\[[^\]]*\]/, '')).includes(c))
  const shown = { ...base, q: twice ? `[${target}]` : sentence, after: after ? `${after}　${plain(w.jp)}：${w.zh}` : w.zh }
  const c = ask === 'yomi' ? choose(reading(target), readings(target, more, 3, rng), rng) : choose(plain(target), spellings(target, more, 3), rng)
  return c && { ...shown, ...c }
}
/** The first way of asking that works for this word. */
const askFirst = (asks: Exclude<Ask, 'form'>[], w: StudyWord, item: string | null, pool: Pooled[], rng: Rng) => {
  for (const a of asks) {
    const q = askWord(a, w, item, pool, rng)
    if (q) return [q]
  }
  return []
}

const kanjiKept = new WeakMap<LevelData, { kanji: ExamKanji; unit: string }[]>()
function allKanji(data: LevelData) {
  let all = kanjiKept.get(data)
  if (!all) kanjiKept.set(data, (all = Object.entries(data.kanji).flatMap(([unit, list]) => list.map((kanji) => ({ kanji, unit })))))
  return all
}
export function askKanji(ask: 'yomi' | 'hyoki', k: ExamKanji, data: LevelData, rng: Rng): PickEx[] {
  const [jp, zh] = shuffle(k.words, rng)[0] ?? []
  if (!jp || !zh) return []
  const all = allKanji(data)
  const unit = all.find((x) => x.kanji === k)?.unit
  const others = shuffle(all.filter((x) => x.kanji !== k), rng).sort((a, b) => Number(b.unit === unit) - Number(a.unit === unit))
  const base = { t: 'pick' as const, ask, card: studyCard(kanjiItem(data.level, k), 'read'), sound: jp, miss: [jp, zh] as Example, q: `[${jp}]` }
  if (ask === 'yomi') {
    const c = choose(reading(jp), readings(jp, others.flatMap((o) => o.kanji.words.map(([x]) => x)), 3, rng, k.ch), rng)
    return c ? [{ ...base, ...c, after: `${plain(jp)}：${zh}` }] : []
  }
  // The form used in Taiwan is the mistake a reader of Chinese makes.
  const swap = (ch: string) => plain(jp).replaceAll(k.ch, ch)
  const c = choose(plain(jp), [...(k.trad && k.trad !== k.ch ? [swap(k.trad)] : []), ...others.filter((o) => !jp.includes(o.kanji.ch)).map((o) => swap(o.kanji.ch))], rng)
  // 電車 means 電車: shown before, the meaning would give the answer away.
  return c ? [{ ...base, ...c, ...(zh.includes(k.ch) ? { after: zh } : { zh }), why: k.trad && k.trad !== k.ch ? `日本寫「${k.ch}」，不寫「${k.trad}」。` : undefined }] : []
}

const askForm = (p: GrammarPoint, i: number, rng: Rng): PickEx[] => {
  const q = p.quiz[i]
  if (!q) return []
  const right = q.options[q.answer]!
  const options = shuffle(q.options, rng)
  const full = q.q.replace('＿', `[${right}]`)
  return [{ t: 'pick', ask: 'form', card: studyCard(grammarItem(p), 'read'), q: q.q, sound: unmark(full), options, answer: options.indexOf(right), full, why: q.why, miss: [p.title, p.zh] }]
}
function mixed(n: number, rng: Rng): number[] {
  const order = Array.from({ length: n }, (_, i) => i)
  for (let tries = 0; tries < 9; tries++) {
    const tiles = shuffle(order, rng)
    if (tiles.some((t, i) => t !== i)) return tiles
  }
  return order.reverse()
}
const askOrder = (p: GrammarPoint, i: number, rng: Rng): StudyEx[] => {
  const o = p.order[i]
  return o ? [{ t: 'order', parts: o.parts, tiles: mixed(o.parts.length, rng), zh: o.zh, card: studyCard(grammarItem(p), 'read'), miss: [p.title, p.zh] }] : []
}
const askText = (text: Reading): StudyEx[] => text.qs.map((_, at) => ({ t: 'reading', text, at, last: at === text.qs.length - 1 }))

/** Meets a few, asks about them, then the rest; asks for all of them by the other sense, and pairs them up. */
export function buildWords(words: StudyWord[], item: (w: StudyWord) => string | null, pool: Pooled[], rng: Rng): StudyEx[] {
  const list: StudyEx[] = []
  const sense = new Map(shuffle(words, rng).map((w, i) => [w, i % 2 ? 'mean' : 'heard'] as const))
  for (const part of split(words, 4)) {
    list.push(...part.map((word): StudyEx => ({ t: 'meet', word })))
    list.push(...shuffle(part, rng).flatMap((w) => askFirst([sense.get(w)!], w, item(w), pool, rng)))
  }
  const pairs = shuffle(words, rng).reduce<StudyWord[]>((a, w) => (a.length < 5 && !a.some((x) => clash(x, w)) ? [...a, w] : a), [])
  if (pairs.length > 2) list.push({ t: 'pairs', pairs: pairs.map((w) => ({ jp: w.jp, zh: w.zh, card: null })) })
  list.push(...shuffle(words, rng).flatMap((w, i) => (sense.get(w) === 'mean' ? askFirst(['heard'], w, item(w), pool, rng) : askFirst(i % 2 ? ['gap', 'yomi', 'mean'] : ['yomi', 'gap', 'mean'], w, item(w), pool, rng))))
  return list
}

export function buildStep(step: Step, data: LevelData, rng: Rng = Math.random): StudyEx[] {
  const { unit, kind, n } = step
  const pool = poolOf(data)
  const item = (w: StudyWord) => wordItem(data.level, w)
  if (kind === 'words') return buildWords(split(of(data.words, unit))[n] ?? [], item, pool, rng)
  if (kind === 'kanji') {
    const set = split(of(data.kanji, unit))[n] ?? []
    return [...set.map((kanji): StudyEx => ({ t: 'kanji', kanji })), ...shuffle(set, rng).flatMap((k) => askKanji('yomi', k, data, rng)), ...shuffle(set, rng).flatMap((k) => askKanji('hyoki', k, data, rng))]
  }
  if (kind === 'grammar') {
    const p = of(data.grammar, unit)[n]
    if (!p) return []
    const quiz = p.quiz.map((_, i) => askForm(p, i, rng))
    const order = p.order.map((_, i) => askOrder(p, i, rng))
    return [{ t: 'grammar', point: p }, ...quiz.slice(0, 2).flat(), ...(order[0] ?? []), ...quiz.slice(2).flat(), ...order.slice(1).flat()]
  }
  if (kind === 'reading') return of(data.reading, unit).slice(n, n + 1).flatMap(askText)
  if (kind === 'listening') return of(data.listening, unit).map((l): StudyEx => ({ t: 'listening', item: l }))
  const words = shuffle(of(data.words, unit), rng).slice(0, 8)
  return [
    ...words.flatMap((w, i) => askFirst(i % 4 === 0 ? ['heard'] : i % 4 === 1 ? ['yomi', 'mean'] : i % 4 === 2 ? ['gap', 'mean'] : ['mean'], w, item(w), pool, rng)),
    ...shuffle(of(data.kanji, unit), rng).slice(0, 3).flatMap((k, i) => askKanji(i % 2 ? 'hyoki' : 'yomi', k, data, rng)),
    ...of(data.grammar, unit).flatMap((p) => shuffle(p.quiz.map((_, i) => i), rng).slice(0, 2).flatMap((i) => askForm(p, i, rng))),
    ...of(data.reading, unit).slice(0, 1).flatMap(askText),
    ...shuffle(of(data.listening, unit), rng).slice(0, 2).map((l): StudyEx => ({ t: 'listening', item: l })),
  ]
}

// ---- Review

export const REVIEW_SIZE = 15
interface Known {
  word?: StudyWord
  kanji?: ExamKanji
  point?: GrammarPoint
  data: LevelData
}
const itemsKept = new WeakMap<LevelData, Map<string, Known>>()
/** Every item a level has cards for, by item id. */
export function itemsOf(data: LevelData): Map<string, Known> {
  let all = itemsKept.get(data)
  if (!all) {
    all = new Map([
      ...poolOf(data).map(({ word }): [string, Known] => [wordItem(data.level, word), { word, data }]),
      ...allKanji(data).map(({ kanji }): [string, Known] => [kanjiItem(data.level, kanji), { kanji, data }]),
      ...Object.values(data.grammar).flat().map((point): [string, Known] => [grammarItem(point), { point, data }]),
    ])
    itemsKept.set(data, all)
  }
  return all
}

/** Harder ways of asking the higher the card has climbed. */
function ask(k: Known, skill: 'read' | 'listen', item: string, box: number, rng: Rng): StudyEx[] {
  if (k.word) {
    if (skill === 'listen') return askFirst(['heard'], k.word, item, poolOf(k.data), rng)
    const hard = rng() < 0.5
    return askFirst(box < 2 ? ['mean'] : box === 2 ? ['yomi', 'gap', 'mean'] : hard ? ['gap', 'hyoki', 'mean'] : ['hyoki', 'gap', 'mean'], k.word, item, poolOf(k.data), rng)
  }
  if (k.kanji) return askKanji(box < 2 ? 'yomi' : 'hyoki', k.kanji, k.data, rng)
  const p = k.point!
  return box >= 2 && rng() < 0.5 ? askOrder(p, Math.floor(rng() * p.order.length), rng) : askForm(p, Math.floor(rng() * p.quiz.length), rng)
}
/** A question about one item of a level, whether or not it is due. */
export const askItem = (data: LevelData, item: string, skill: 'read' | 'listen', box: number, rng: Rng = Math.random): StudyEx[] => {
  const known = itemsOf(data).get(item)
  return known ? ask(known, skill, item, box, rng) : []
}

/** Cards of these levels that are due, the longest overdue first. */
export function dueStudy(cards: Cards, today: number, data: LevelData[]) {
  return dueCards(cards, today).flatMap(({ ch: item, skill, box }) => {
    const known = data.map((d) => itemsOf(d).get(item)).find(Boolean)
    return known ? [{ item, skill: skill as 'read' | 'listen', box, known }] : []
  })
}
/** The next questions of a review. One question per item: reading a word gives away what it sounds like. */
export function buildStudyReview(cards: Cards, today: number, data: LevelData[], rng: Rng = Math.random, size = REVIEW_SIZE): StudyEx[] {
  const seen = new Set<string>()
  const due = dueStudy(cards, today, data).filter((c) => !seen.has(c.item) && seen.add(c.item))
  return shuffle(due.slice(0, size), rng).flatMap((c) => ask(c.known, c.skill, c.item, c.box, rng))
}

// ---- Answers

export const cardOf = (ex: StudyEx) => (ex.t === 'pick' || ex.t === 'order' ? ex.card : null)
/** For the list of what to look at again. */
export interface Miss {
  jp: Jp
  zh: Zh
  /** Said for it, where there is something to say: an example for a grammar point. */
  say?: [jp: Jp, voice?: Voice]
}
export function missOf(ex: StudyEx): Miss | null {
  if (ex.t === 'pick') return { jp: ex.miss[0], zh: ex.miss[1], say: [ex.ask === 'form' ? ex.sound : ex.miss[0]] }
  if (ex.t === 'order') return { jp: ex.miss[0], zh: ex.miss[1], say: [ex.parts.join('')] }
  if (ex.t === 'reading') {
    const q = ex.text.qs[ex.at]!
    return { jp: q.q, zh: `答案：${q.options[q.answer]}` }
  }
  if (ex.t !== 'listening') return null
  const { q, scene, options, answer } = ex.item
  const right = options[answer]!
  return q ? { jp: q, zh: `答案：${right}`, say: [right] } : { jp: right, zh: scene, say: [right, answerVoice(ex.item)] }
}

/** The same question after a mistake, its options in a new order. */
export function askAgain(ex: StudyEx, rng: Rng = Math.random): StudyEx {
  if (ex.t === 'order') return { ...ex, tiles: mixed(ex.parts.length, rng) }
  if (ex.t !== 'pick') return ex
  const options = shuffle(ex.options, rng)
  return { ...ex, options, answer: options.indexOf(ex.options[ex.answer]!) }
}

/** What passing a unit's check changes: all its steps are done, and what has no card yet starts at box 2, spread over four days. */
export function passUnit(study: Study, unit: string, percent: number, data: LevelData, today = dayNumber()): Partial<Study> {
  const steps = stepsOf(unit, data).map((s) => s.id)
  const items = [...of(data.words, unit).map((w) => wordItem(data.level, w)), ...of(data.kanji, unit).map((k) => kanjiItem(data.level, k)), ...of(data.grammar, unit).map(grammarItem)]
  const skills = (item: string) => (item.includes('|字|') || item.includes('|文|') ? (['read'] as const) : STUDY_SKILLS)
  const cards = items.flatMap((item) => skills(item).map((s) => studyCard(item, s))).filter((id) => !study.cards[id])
  const best = (id: string) => (id.endsWith('/check') ? Math.max(study.done[id] ?? 0, Math.round(percent)) : (study.done[id] ?? Math.round(percent)))
  return {
    done: { ...study.done, ...Object.fromEntries(steps.map((id) => [id, best(id)])) },
    when: { ...Object.fromEntries(steps.map((id) => [id, today])), ...study.when },
    cards: { ...study.cards, ...Object.fromEntries(cards.map((id, i) => [id, { box: 2, due: today + INTERVALS[2]! + (i % 14) }])) },
  }
}

export interface SkillProgress {
  id: 'words' | 'grammar' | 'reading' | 'listening'
  name: Zh
  /** Learned, out of `total`; `unit` is the measure word and noun. */
  known: number
  total: number
  unit: Zh
}
/** Progress in the four parts of the exam. */
export function skillsOf(study: Study, data: LevelData): SkillProgress[] {
  const met = (item: string) => studyCard(item, 'read') in study.cards
  const steps = levelSteps(data)
  const words = [...poolOf(data).map((p) => wordItem(data.level, p.word)), ...allKanji(data).map((k) => kanjiItem(data.level, k.kanji))]
  const count = (kind: StepKind) => {
    const all = steps.filter((s) => s.kind === kind)
    return { known: all.filter((s) => s.id in study.done).length, total: all.length }
  }
  return [
    { id: 'words', name: '文字語彙', known: words.filter(met).length, total: words.length, unit: '個字' },
    { id: 'grammar', name: '文法', ...count('grammar'), unit: '項' },
    { id: 'reading', name: '讀解', ...count('reading'), unit: '篇' },
    { id: 'listening', name: '聽解', ...count('listening'), unit: '組' },
  ]
}
