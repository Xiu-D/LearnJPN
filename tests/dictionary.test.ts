import { existsSync } from 'node:fs'
import { beforeAll, expect, test } from 'vitest'
import { clipId } from '../src/data/course'
import { kanjiOf, buildPractice, loadDictionary, lookUp, settled, starred, type Dictionary } from '../src/lib/study/dictionary'
import { fromRomaji, loosely } from '../src/lib/study/kana'
import { plain, reading, sayId } from '../src/lib/study/ruby'
import { cardOf } from '../src/lib/study/exam'

let d: Dictionary
beforeAll(async () => void (d = await loadDictionary()))
const top = (q: string, n = 1) => lookUp(d, q).slice(0, n).map((e) => plain(e.jp))
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

test('Latin letters become kana', () => {
  const want = { taberu: 'たべる', gakkou: 'がっこう', konnichiha: 'こんにちは', konnnichiha: 'こんにちは', onna: 'おんな', "hon'ya": 'ほんや', shinbun: 'しんぶん', shimbun: 'しんぶん', ryokou: 'りょこう', matcha: 'まっちゃ', 'ko-hi-': 'こーひー', tōkyō: 'とうきょう', tuki: 'つき', ji: 'じ', kinn: 'きん', hon: 'ほん' }
  for (const [typed, kana] of Object.entries(want)) expect(fromRomaji(typed), typed).toBe(kana)
  // On the way to a word.
  expect(['t', 'ta', 'tab', 'tabe', 'gakk', 'ky'].map(fromRomaji)).toEqual([null, 'た', 'た', 'たべ', 'が', null])
  expect(fromRomaji('jlpt')).toBeNull()
  expect(fromRomaji('食べ')).toBeNull()
})
test('what the ear misses does not count', () => {
  for (const [a, b] of [['とうきょう', 'ときょ'], ['こーひー', 'こひ'], ['おおきい', 'おき'], ['がっこう', 'がこ'], ['こんにちは', 'こんにちわ']]) expect(loosely(a!)).toBe(loosely(b!))
  expect(loosely('いえ')).toBe('いえ')
})

test.each([
  ['家', ['家']], ['食べる', ['食べる']], ['たべる', ['食べる']], ['taberu', ['食べる']], ['tabe', ['食べる', '食べ物']], ['TABERU', ['食べる']],
  ['學校', ['学校']], ['学校', ['学校']], ['がっこう', ['学校']], ['gakko', ['学校']], ['コーヒー', ['コーヒー']], ['こーひー', ['コーヒー']], ['kohi', ['コーヒー']], ['ｔａｂｅｒｕ', ['食べる']],
  ['吃', ['食べる']], ['謝謝', ['ありがとう']], ['てください', ['〜てください']], ['向日葵', ['向日葵']],
])('%s finds %j', (typed, want) => {
  const found = lookUp(d, typed).slice(0, 4).map((e) => plain(e.jp))
  for (const w of want) expect(found.some((f) => f.includes(w)), `${typed}: ${found}`).toBe(true)
})
test('the thing itself comes first', () => {
  expect(lookUp(d, '家')[0]!.kind).toBe('kanji')
  expect(lookUp(d, '氣')[0]!.keys).toEqual(['字|気'])
  expect(top('たべる')).toEqual(['食べる'])
  expect(top('學校')).toEqual(['学校'])
  expect(lookUp(d, 'たべる')[0]!.kind).toBe('word')
})
test('half a character does not empty the list', () => {
  expect(settled('家ㄗㄨ')).toBe('家')
  expect(settled('たb')).toBe('た')
  expect(settled('ㄐㄧ')).toBe('')
  expect(lookUp(d, 'たb')).toEqual(lookUp(d, 'た'))
  expect(lookUp(d, '  ')).toEqual([])
  expect(lookUp(d, '〜')).toEqual([])
  expect(lookUp(d, 'qqqq')).toEqual([])
})
test('everything can be found by its spelling, its reading and its meaning', () => {
  const lost = d.all.flatMap((e) => {
    const by = e.kind === 'grammar' ? [e.zh] : e.kind === 'kanji' ? [e.kanji!.ch, e.zh] : [plain(e.jp), reading(e.jp), e.zh]
    return by.filter((q) => !lookUp(d, q).slice(0, 60).includes(e)).map((q) => `${e.jp}: ${q}`)
  })
  expect(lost).toEqual([])
})
test('a word comes up once, with every place it is taught in', () => {
  const keys = d.all.flatMap((e) => e.keys)
  expect(new Set(keys).size).toBe(keys.length)
  const same = d.all.filter((e) => e.kind === 'word').map((e) => `${plain(e.jp)}|${reading(e.jp)}`)
  expect(new Set(same).size).toBe(same.length)
  for (const e of d.all) expect(e.places.length, e.jp).toBeGreaterThan(0)
  const sakura = d.byKey.get('詞|桜|さくら')!
  expect(sakura.places).toContain('假名課')
  expect(sakura.pic).toBe('🌸')
  // Merging must not touch the others of the same scene.
  expect(d.all.filter((e) => e.places.length > 6).map((e) => [e.jp, e.places])).toEqual([])
})
test('each word and phrase can be heard', () => {
  const silent = d.all.filter((e) => (e.kind === 'word' || e.kind === 'phrase') && !existsSync(`public/audio/say/${sayId(e.jp)}.mp3`) && !existsSync(`public/audio/words/${clipId(reading(e.jp))}.mp3`))
  expect(silent.map((e) => e.jp)).toEqual([])
})
test('the kanji of a word lead to their pages', () => {
  expect(kanjiOf(d, d.byKey.get('詞|学校|がっこう')!).map((e) => e.jp)).toEqual(['学', '校'])
  expect(kanjiOf(d, d.byKey.get('字|学')!)).toEqual([])
})

test('stars: newest first, and what is gone is left out', () => {
  const [a, b] = [d.byKey.get('詞|学校|がっこう')!, d.byKey.get('字|気')!]
  expect(starred(d, { [a.keys[0]!]: 5, [b.keys[0]!]: 9, '詞|無い|ない': 10 })).toEqual([b, a])
})
test('practice asks about what is starred and nothing else', () => {
  const rng = seeded()
  for (const kind of ['word', 'kanji', 'grammar', 'phrase'] as const) {
    const list = d.all.filter((e) => e.kind === kind)
    for (let i = 0; i < 40; i++) {
      const e = list[Math.floor(rng() * list.length)]!
      const ex = buildPractice(d, { [e.keys[0]!]: 1 }, {}, rng)
      expect(ex.length, e.jp).toBe(kind === 'word' || kind === 'phrase' ? 2 : 1)
      for (const x of ex) {
        if (x.t !== 'pick' && x.t !== 'order') throw new Error(x.t)
        expect(cardOf(x)?.replace(/:.*/, '') ?? undefined, e.jp).toBe(e.item)
        if (x.t === 'pick') expect(new Set(x.options).size).toBe(x.options.length), expect(x.options.length).toBeGreaterThan(2)
      }
    }
  }
})
test('practice: many stars once, the least known first', () => {
  const words = d.all.filter((e) => e.kind === 'word' && e.item).slice(0, 30)
  const stars = Object.fromEntries(words.map((e, i) => [e.keys[0]!, i]))
  const known = words.slice(0, 20)
  const cards = Object.fromEntries(known.flatMap((e) => ['read', 'listen'].map((s) => [`${e.item}:${s}`, { box: 4, due: 1 }])))
  const ex = buildPractice(d, stars, cards, seeded(7))
  expect(ex.length).toBe(12)
  const asked = ex.map((x) => cardOf(x)!.replace(/:.*/, ''))
  expect(new Set(asked).size).toBe(12)
  for (const e of words.slice(20)) expect(asked).toContain(e.item)
  expect(buildPractice(d, {}, {})).toEqual([])
})
