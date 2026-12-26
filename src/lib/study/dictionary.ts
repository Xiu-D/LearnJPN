import { WORDS, clipId } from '../../data/course'
import { lend } from '../audio'
import { shuffle, type Rng } from '../lesson'
import { TRACKS } from '../songs'
import type { Cards } from '../srs'
import { LEVELS, grammarItem, grammarKey, kanjiItem, kanjiKey, loadLevel, loadScenes, phraseKey, unitPlan, wordItem, wordKey, type LevelData } from './content'
import { askItem, askWord, formsOf, type StudyEx, type StudyWord } from './exam'
import { fromRomaji, loosely, spread } from './kana'
import { choicesOf, swapped } from './life'
import { plain, reading, unmark } from './ruby'
import { studyCard } from './state'
import type { ExamKanji, Example, GrammarPoint, Jp, Level, Scene, Zh } from './types'

export type Phrase = Scene['phrases'][number]
/** Something to look up. */
export interface Entry {
  /** For stars; the first is its own, the others belong to what was merged into it. */
  keys: string[]
  kind: 'word' | 'kanji' | 'grammar' | 'phrase'
  jp: Jp
  zh: Zh
  pic?: string
  level?: Level
  /** Where it comes up, as the learner knows the places. */
  places: string[]
  word?: StudyWord
  kanji?: ExamKanji
  point?: GrammarPoint
  phrase?: Phrase
  /** What this phrase has in place of the part that can be swapped: only this finds it. */
  swap?: Example
  /** Other spellings, and what else it means where it comes up again: かばん and 鞄, カード for 信用卡. */
  also: { jp: Jp[]; zh: Zh[] }
  /** Id of its review cards. Words of the kana lessons and of songs have none. */
  item?: string
  find: { jp: string[]; read: string[]; loose: string[]; forms: string[]; zh: string[]; within: string }
}

const hiragana = (s: string) => s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96))
/** Only what is compared: no spaces, dots or dashes, and katakana as hiragana. */
const bare = (s: string) => hiragana(s.normalize('NFKC').toLowerCase()).replace(/[\s~〜～、。・,.!?「」『』()[\]…＿_+:;/]/g, '')
/** One wording for what is written in several ways in Taiwan. */
const chinese = (zh: string) =>
  zh
    .replace(/(禮拜|週|周)(?=[一二三四五六日天])/g, '星期')
    .replace(/星期天/g, '星期日')
    .replace(/[臺姐唸裏妳祂牠]/g, (c) => '台姊念裡你他他'['臺姐唸裏妳祂牠'.indexOf(c)]!)
/** A meaning such as 家人、家庭（自己的）in its parts. */
const parts = (zh: string) => chinese(zh).replace(/[（(][^）)]*[）)]/g, '').split(/[、；，,;/／。？！…\s]+/).map(bare).filter(Boolean)
/** The same, and 難的 as 難 too. */
const senses = (zh: string) => parts(zh).flatMap((p) => (/.[的地]$/.test(p) ? [p, p.slice(0, -1)] : [p]))
/** What people say for something that is taught in other words. */
const SAME: Record<string, string[]> = {
  地鐵: ['捷運', '地下鐵'], 買單: ['結帳'], 老婆: ['太太', '妻子'], 老公: ['丈夫', '先生'], 單車: ['腳踏車'], 自行車: ['腳踏車'], 讀書: ['念書', '學習'], 念書: ['讀書', '學習'], 用功: ['學習'],
  被動: ['受身形', '被'], 使役: ['使役形'], 開心: ['高興'], 快樂: ['高興', '愉快'], 漂亮: ['美麗'], 美麗: ['漂亮'], 醫師: ['醫生'], 醫生: ['醫師'], 洗手間: ['廁所'], 化妝室: ['廁所'], 冷氣: ['空調'], 空調: ['冷氣'],
  巴士: ['公車'], 計程車: ['出租車'], 飯店: ['旅館'], 旅館: ['飯店'], 影片: ['電影'], 相片: ['照片'], 機車: ['摩托車'], 摩托車: ['機車'], 垃圾桶: ['垃圾'], 爸爸: ['父親'], 媽媽: ['母親'], 父親: ['爸爸'], 母親: ['媽媽'],
  爺爺: ['祖父'], 奶奶: ['祖母'], 外公: ['祖父'], 外婆: ['祖母'], 發燒: ['燒'], 不好意思: ['對不起', '抱歉'], 抱歉: ['對不起'], 拜拜: ['再見'], 掰掰: ['再見'], 筷子: ['免洗筷'], 薪水: ['薪資'], 上班: ['工作'], 知道: ['了解', '懂'],
}

type Found = Omit<Entry, 'find'>
const findable = (e: Found, title = ''): Entry => {
  const names = e.point ? [e.point.title, ...e.point.title.split(/[〜・（）]/)] : e.swap ? [e.swap[0]] : [e.jp, ...e.also.jp]
  const kana = e.kanji ? [...e.kanji.on, ...e.kanji.kun].flatMap((r) => [r.replace('.', ''), r.split('.')[0]!]) : names.map(reading)
  const set = (list: string[]) => [...new Set(list.map(bare))].filter(Boolean)
  const read = [...new Set(set(kana).map(spread))]
  const forms = e.word ? names.flatMap((jp) => formsOf({ ...e.word!, jp })) : []
  const zh = e.swap ? [e.swap[1]] : [e.zh, ...e.also.zh]
  return { ...e, find: { jp: e.kanji ? [e.kanji.ch] : set(names.map(plain)), read, loose: read.map(loosely), forms: [...set(forms.map(plain)), ...set(forms.map(reading))], zh: zh.flatMap(senses), within: bare(chinese(`${zh.join(' ')} ${e.point ? `${plain(e.point.form)} ${title}` : ''}`)) } }
}

const kanjiIn = (jp: Jp): string[] => plain(jp).match(/[\u3400-\u9fff]/g) ?? []
/** Spellings a keyboard offers for words that are taught in kana. */
const SPELLED = `{美味|おい}しい {綺麗|きれい} {可愛|かわい}い {有難|ありがと}う {出来|でき}る {沢山|たくさん} {下|くだ}さい {頂|いただ}く {煙草|たばこ} {御飯|ごはん} {勿論|もちろん} {丁度|ちょうど} {多分|たぶん}
{段々|だんだん} {色々|いろいろ} {皆|みんな} {居|い}る {有|あ}る {凄|すご}い {酷|ひど}い {不味|まず}い {貰|もら}う {叱|しか}る {褒|ほ}める {是非|ぜひ} {全然|ぜんぜん} {何処|どこ} {此処|ここ} {貴方|あなた} {誰|だれ}
{煩|うるさ}い {直|す}ぐ {珈琲|コーヒー} {硝子|ガラス} {林檎|りんご} {苺|いちご} {蜜柑|みかん} {葡萄|ぶどう} {人参|にんじん} {醤油|しょうゆ} {寿司|すし} {眼鏡|めがね} {鍵|かぎ} {箸|はし} {挨拶|あいさつ} {拉麺|ラーメン}`.split(/\s+/)
/** Whether two spellings can be one word: 友達 and 友だち, 鞄 and かばん, but not 熱い and 暑い. */
const kin = (a: Jp, b: Jp) => !kanjiIn(a).length || !kanjiIn(b).length || kanjiIn(a).some((c) => kanjiIn(b).includes(c))

export interface Dictionary {
  all: Entry[]
  byKey: Map<string, Entry>
  /** The kanji of Taiwan and the one Japan writes: 氣 to 気. */
  japanese: Map<string, string>
  levels: LevelData[]
  scenes: Scene[]
}

export function buildDictionary(levels: LevelData[], scenes: Scene[]): Dictionary {
  const list: Found[] = []
  const byKey = new Map<string, Found>()
  const byReading = new Map<string, Found[]>()
  const add = (e: Omit<Found, 'also'>) => {
    const key = e.keys[0]!
    const read = bare(reading(e.jp))
    // The same word may be spelled otherwise in another place, and be there as a phrase: ごちそうさまでした。
    const same =
      byKey.get(key) ??
      (e.kind === 'word' || e.kind === 'phrase' ? byReading.get(read)?.find((o) => kin(o.jp, e.jp) && (o.kind !== e.kind || parts(o.zh).some((p) => parts(e.zh).includes(p)))) : undefined)
    if (same) {
      if (!same.keys.includes(key)) same.keys.push(key)
      byKey.set(key, same)
      same.pic ??= e.pic
      same.phrase ??= e.phrase
      if (plain(same.jp) !== plain(e.jp) && e.kind === 'word' && !same.also.jp.some((o) => plain(o) === plain(e.jp))) same.also.jp.push(e.jp)
      const known = [same.zh, ...same.also.zh].flatMap(parts)
      if (e.kind === 'word' && !parts(e.zh).every((p) => known.includes(p))) same.also.zh.push(e.zh)
      for (const p of e.places) if (!same.places.includes(p)) same.places.push(p)
      return
    }
    const found = { ...e, also: { jp: [], zh: [] } }
    list.push(found)
    byKey.set(key, found)
    if (e.kind === 'word' || e.kind === 'phrase') byReading.set(read, [...(byReading.get(read) ?? []), found])
  }
  const titles = new Map<GrammarPoint, string>()
  const unit = (d: LevelData, id: string) => `${d.level.toUpperCase()} 第 ${Number(id.slice(3))} 單元「${unitPlan(id)?.title}」`
  for (const d of levels) {
    for (const [u, words] of Object.entries(d.words)) for (const word of words) add({ keys: [wordKey(word.jp)], kind: 'word', jp: word.jp, zh: word.zh, level: d.level, places: [unit(d, u)], word, item: wordItem(d.level, word) })
    for (const [u, kanji] of Object.entries(d.kanji)) for (const k of kanji) add({ keys: [kanjiKey(k)], kind: 'kanji', jp: k.ch, zh: k.zh, level: d.level, places: [unit(d, u)], kanji: k, item: kanjiItem(d.level, k) })
    for (const [u, points] of Object.entries(d.grammar))
      for (const point of points) {
        titles.set(point, unitPlan(u)?.title ?? '')
        add({ keys: [grammarKey(point)], kind: 'grammar', jp: point.title, zh: point.zh, level: d.level, places: [unit(d, u)], point, item: grammarItem(point) })
      }
  }
  for (const s of scenes) for (const w of s.words) add({ keys: [wordKey(w.jp)], kind: 'word', jp: w.jp, zh: w.zh, pic: w.pic, places: [`生活「${s.title}」`], word: w, item: wordItem('life', w) })
  const spelled = (kana: string, jp: string): Jp => (/[\u3400-\u9fff々]/.test(jp) ? `{${jp}|${kana}}` : kana)
  const plainWord = (w: { kana: string; jp: string; zh: string; pic?: string; note?: string }, place: string) => {
    const jp = spelled(w.kana, w.jp)
    const before = list.length
    add({ keys: [wordKey(jp)], kind: 'word', jp, zh: w.zh, pic: w.pic, places: [place], word: { jp, zh: w.zh, pic: w.pic, note: w.note } })
    // It has no clip of its own among those of the exam and everyday areas.
    if (list.length > before) lend(jp, `words/${clipId(w.kana)}.mp3`)
  }
  for (const w of WORDS.values()) plainWord(w, '假名課')
  for (const t of TRACKS) for (const w of t.words) plainWord(w, `歌曲〈${t.title}〉`)
  for (const s of scenes) for (const p of s.phrases) add({ keys: [phraseKey(p.jp)], kind: 'phrase', jp: unmark(p.jp), zh: unmark(p.zh), places: [`生活「${s.title}」`], phrase: p })
  for (const s of scenes)
    for (const p of s.phrases)
      for (const c of choicesOf(p)) {
        const { jp, zh } = swapped(p, c)
        if (!byKey.has(phraseKey(jp))) add({ keys: [phraseKey(jp)], kind: 'phrase', jp: unmark(jp), zh: unmark(zh), places: [`生活「${s.title}」`], phrase: p, swap: c })
      }

  for (const jp of SPELLED) for (const e of byReading.get(bare(reading(jp))) ?? []) if (e.kind === 'word' && !kanjiIn(e.jp).length && !e.also.jp.some((o) => plain(o) === plain(jp))) e.also.jp.push(jp)

  const all = list.map((e) => findable(e, e.point && titles.get(e.point)))
  const found = new Map(all.flatMap((e) => e.keys.map((k) => [k, e] as const)))
  const japanese = new Map(all.flatMap((e) => (e.kanji?.trad && e.kanji.trad !== e.kanji.ch ? [[e.kanji.trad, e.kanji.ch] as const] : [])))
  return { all, byKey: found, japanese, levels, scenes }
}

let kept: Promise<Dictionary> | null = null
export const loadDictionary = () => {
  kept ??= Promise.all([Promise.all(LEVELS.map(loadLevel)), loadScenes('all')]).then(([levels, scenes]) => buildDictionary(levels, scenes))
  kept.catch(() => (kept = null))
  return kept
}

// ---- Looking up

/** What is typed on the way to a character: the end of 家ㄗㄨ, or of たb. */
const UNFINISHED = /[\u3105-\u312f\u02c9\u02ca\u02c7\u02cb\u02d9]+$|(?<=[\u3041-\u30ff\u3400-\u9fff])[a-z]+$/
export const settled = (typed: string) => typed.normalize('NFKC').trim().toLowerCase().replace(UNFINISHED, '')

const KINDS: Entry['kind'][] = ['word', 'kanji', 'grammar', 'phrase']
const AREAS = ['n5', 'n4', undefined]

/** Best first: the word itself, then what begins with it, then what contains it. Kana, kanji, Chinese and Latin letters all go. */
export function lookUp(d: Dictionary, typed: string): Entry[] {
  const text = settled(typed)
  const q = bare(text)
  if (!q) return []
  const latin = /^[a-z'’\-\sāīūēōâîûêô]+$/.test(text)
  const kana = spread(latin ? bare(fromRomaji(text) ?? '') : /^[\u3041-\u3096ー]+$/.test(q) ? q : '')
  const written = latin ? '' : q
  // 學校 is written 学校 in Japan.
  const japanese = [...written].map((c) => d.japanese.get(c) ?? c).join('')
  const inChinese = written && !kana ? chinese(written) : ''
  const others = (SAME[inChinese] ?? []).map(chinese)
  const loose = kana.length > 1 ? loosely(kana) : ''
  const rank = (e: Entry): number => {
    const { jp, read, loose: heard, forms, zh, within } = e.find
    const any = (list: string[], test: (s: string) => boolean) => list.some(test)
    const form = (test: (s: string, q: string) => boolean) => any(forms, (s) => (written !== '' && (test(s, written) || test(s, japanese))) || (kana !== '' && test(s, kana)))
    if (written) {
      if (e.kind === 'kanji' && jp[0] === japanese) return 0
      if (any(jp, (s) => s === written || s === japanese)) return 1
    }
    if (kana && any(read, (s) => s === kana)) return e.kind === 'kanji' ? 3 : 1
    if (inChinese && zh.includes(inChinese)) return bare(e.zh).replace(/(.)的$/, '$1') === written ? 2 : 2.5
    if (form((s, q) => s === q)) return 2.7
    if (others.some((o) => zh.includes(o))) return 3.5
    if (loose && latin && any(heard, (s) => s === loose)) return 4
    if ((written && any(jp, (s) => s.startsWith(written) || s.startsWith(japanese))) || (kana && any(read, (s) => s.startsWith(kana)))) return 5
    if (q.length > 1 && form((s, q) => s.startsWith(q))) return 5.5
    if (inChinese && any(zh, (s) => s.startsWith(inChinese))) return 6
    if (loose && any(heard, (s) => s === loose || (latin && s.startsWith(loose)))) return 7
    if ((written && any(jp, (s) => s.includes(written) || s.includes(japanese))) || (kana.length > 1 && any(read, (s) => s.includes(kana)))) return 8
    return written && (!kana || e.point) && (within.includes(inChinese || written) || others.some((o) => within.includes(o))) ? 9 : 99
  }
  const found = d.all.map((e) => ({ e, at: rank(e) })).filter((x) => x.at < 99)
  // A swapped phrase comes after the words themselves.
  for (const x of found) if (x.e.swap) x.at = Math.max(x.at, 4.5)
  return found
    .sort((a, b) => a.at - b.at || KINDS.indexOf(a.e.kind) - KINDS.indexOf(b.e.kind) || a.e.find.read[0]!.length - b.e.find.read[0]!.length || AREAS.indexOf(a.e.level) - AREAS.indexOf(b.e.level))
    .map((x) => x.e)
}

/** When nothing is found: the words inside what was typed, in its order. 喝水 has 喝 and 水, 学校に行きます has 学校 and 行く. */
export function lookInside(d: Dictionary, typed: string): Entry[] {
  const q = bare(settled(typed))
  const texts = [[...q].map((c) => d.japanese.get(c) ?? c).join(''), chinese(q)] as const
  const at = new Map<string, Entry[]>()
  const note = (s: string, e: Entry) => at.set(s, [...(at.get(s) ?? []), e])
  for (const e of d.all) {
    if (e.kind !== 'word') continue
    const kanji = kanjiIn(e.jp).length > 0
    for (const s of new Set([...e.find.jp, ...e.find.forms])) {
      const i = texts[0].indexOf(s)
      if (i < 0) continue
      // Kana alone say little: かった is not 買った inside 美味しかった.
      if (kanjiIn(s).length ? true : !kanji && s.length > 2 && (i === 0 || /[はがをにでともへの]/.test(texts[0][i - 1]!))) note(s, e)
    }
    for (const s of new Set(e.find.zh)) if (kanjiIn(s).length && texts[1].includes(s)) note(s, e)
  }
  const covered = new Set<number>()
  const out: { i: number; e: Entry }[] = []
  for (const [s, entries] of [...at].sort((a, b) => b[0].length - a[0].length)) {
    const i = Math.max(texts[0].indexOf(s), texts[1].indexOf(s))
    const spots = [...s].map((_, n) => i + n)
    // 手 says nothing about 手機.
    if (spots.every((n) => covered.has(n))) continue
    spots.forEach((n) => covered.add(n))
    out.push(...entries.slice(0, 3).map((e) => ({ i, e })))
  }
  return [...new Set(out.sort((a, b) => a.i - b.i).map((x) => x.e))].slice(0, 12)
}

/** What it means, with what it also means elsewhere: カード is 卡片 and, in the shop, 信用卡. */
export function meaningOf(e: Entry): string {
  const known = parts(e.zh)
  const more = e.also.zh.flatMap((zh) => zh.replace(/[（(][^）)]*[）)]/g, '').split(/[、；]/)).filter((p) => p && !known.some((k) => k.includes(p) || p.includes(k)) && known.push(p))
  return [e.zh, ...more].join('、')
}

/** The kanji of a word that have a page of their own. */
export const kanjiOf = (d: Dictionary, e: Entry): Entry[] => (e.kind === 'kanji' ? [] : [...new Set(plain(e.jp))].flatMap((c) => d.byKey.get(kanjiKey({ ch: c })) ?? []))

// ---- Stars

/** By key, when it was starred. */
export type Stars = Record<string, number>
export const isStarred = (stars: Stars, e: Entry) => e.keys.some((k) => k in stars)
/** Newest first. A star for what is no longer in the app shows nothing. */
export const starred = (d: Dictionary, stars: Stars): Entry[] => {
  const at = (e: Entry) => Math.max(...e.keys.map((k) => stars[k] ?? 0))
  return [...new Set(Object.keys(stars).flatMap((k) => d.byKey.get(k) ?? []))].sort((a, b) => at(b) - at(a))
}

/** Share of the characters two sentences have in common. */
const alike = (a: string, b: string) => {
  const [x, y] = [new Set(bare(a)), new Set(bare(b))]
  return [...x].filter((c) => y.has(c)).length / Math.min(x.size, y.size)
}

export const PRACTICE = 12
/** A round about starred things: those known least first, each by eye and by ear while there are few. */
export function buildPractice(d: Dictionary, stars: Stars, cards: Cards, rng: Rng = Math.random, size = PRACTICE): StudyEx[] {
  const box = (e: Entry, skill: 'read' | 'listen') => (e.item ? (cards[studyCard(e.item, skill)]?.box ?? 0) : 0)
  const pools = {
    life: d.scenes.flatMap((s) => s.words.map((word) => ({ word: word as StudyWord }))),
    other: d.all.filter((e) => e.kind === 'word' && !e.item).map((e) => ({ word: e.word! })),
    phrase: d.all.filter((e) => e.kind === 'phrase' && !e.swap).map((e) => ({ word: { jp: e.jp, zh: e.zh } as StudyWord })),
  }
  const ask = (e: Entry, skill: 'read' | 'listen'): StudyEx[] => {
    const data = d.levels.find((l) => l.level === e.level)
    if (data && e.item) return askItem(data, e.item, skill, box(e, skill), rng)
    // Two sentences that say almost the same would both be right.
    const pool = e.kind === 'phrase' ? pools.phrase.filter((p) => alike(p.word.zh, e.zh) < 0.5) : e.item ? pools.life : pools.other
    const word = e.word ?? { jp: e.jp, zh: e.zh }
    return [askWord(skill === 'listen' ? 'heard' : 'mean', word, e.item ?? null, pool, rng)].filter((x) => x !== null)
  }
  /** Kanji and grammar are asked by eye only. */
  const skills = (e: Entry) => (e.kind === 'word' || e.kind === 'phrase' ? (['read', 'listen'] as const) : (['read'] as const))
  const least = (e: Entry) => Math.min(...skills(e).map((s) => box(e, s)))
  const chosen = shuffle(starred(d, stars), rng).sort((a, b) => least(a) - least(b)).slice(0, size)
  const first = shuffle(chosen, rng).map((e) => ({ e, skill: shuffle([...skills(e)], rng).sort((a, b) => box(e, a) - box(e, b))[0]! }))
  // The other sense later, and never right after the first.
  const again = chosen.length * 2 <= size ? [...shuffle(first.slice(0, -1), rng), ...first.slice(-1)] : []
  return [...first, ...again.flatMap(({ e, skill }) => skills(e).filter((s) => s !== skill).map((s) => ({ e, skill: s })))].flatMap(({ e, skill }) => ask(e, skill))
}
