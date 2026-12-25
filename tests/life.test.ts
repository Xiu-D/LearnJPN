import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { grade } from '../src/lib/srs'
import { wordItem } from '../src/lib/study/content'
import { PARTS, buildLifeReview, choicesOf, inkOn, lifeProgress, matchLine, nearMisses, nextScene, numberSteps, partId, phraseSteps, priceOf, replySteps, signSteps, swapped, wordSteps, type LifeStep } from '../src/lib/study/life'
import { plain, reading } from '../src/lib/study/ruby'
import { parseStudy, studyCard } from '../src/lib/study/state'
import type { Numbers, Scene } from '../src/lib/study/types'

const DIR = 'content/life/'
const read = <T>(f: string) => JSON.parse(readFileSync(DIR + f, 'utf8')) as T
const scenes = readdirSync(DIR).filter((f) => f !== 'numbers.json').map((f) => read<Scene>(f)).sort((a, b) => a.order - b.order)
const numbers = read<Numbers>('numbers.json')
const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
const [first, second] = scenes as [Scene, Scene]
const asks = (list: LifeStep[]) => list.flatMap((s) => (s.t === 'ask' ? [s] : []))

describe('the street', () => {
  it('counts lamps and names the next part', () => {
    expect(lifeProgress({ done: {} }, first)).toEqual({ lit: [false, false, false, false, false], count: 0, next: 'words' })
    expect(lifeProgress({ done: { [partId(first, 'words')]: 40, [partId(first, 'talk')]: 100, [`${partId(first, 'talk')}-1`]: 100 } }, first)).toMatchObject({ count: 2, next: 'phrases' })
  })
  it('sends the fox to a shop that was begun, then to a new one', () => {
    const all = Object.fromEntries(PARTS.map(([p]) => [partId(first, p), 100]))
    expect(nextScene({ done: {} }, scenes)).toBe(first)
    expect(nextScene({ done: { [partId(second, 'signs')]: 100 } }, scenes)).toBe(second)
    expect(nextScene({ done: all }, scenes)).toBe(second)
    expect(nextScene({ done: {} }, [])).toBeUndefined()
  })
  it('writes legibly on every curtain', () => {
    expect([inkOn('#000000'), inkOn('#ffffff')]).toEqual(['#fff', '#1c2b2d'])
  })
})

describe('questions of every scene', () => {
  it('have one right answer, and no option twice', () => {
    for (const s of scenes)
      for (const list of [wordSteps(s, dice(5)), phraseSteps(s, dice(6)), replySteps(s, dice(7)), signSteps(s, dice(8))]) {
        expect(asks(list).length, s.id).toBeGreaterThan(3)
        for (const q of asks(list)) {
          const seen = q.options.map((o) => o.zh ?? o.jp ?? '')
          expect(new Set(seen).size, `${s.id} ${seen}`).toBe(seen.length)
          expect(q.options.length, `${s.id} ${seen}`).toBeGreaterThan(2)
          const right = q.options[q.answer]!
          if (q.card || q.sign) expect(right.zh).toBe(q.after.zh)
        }
      }
  })
  it('meet each word before asking for it, by ear and by eye', () => {
    const list = wordSteps(first, dice(3))
    for (const w of first.words) {
      const met = list.findIndex((x) => x.t === 'meet' && x.word === w)
      const cards = (['listen', 'read'] as const).map((k) => list.findIndex((x) => x.t === 'ask' && x.card === studyCard(wordItem('life', w), k)))
      expect(Math.min(...cards)).toBeGreaterThan(met)
    }
  })
  it('swap the same part of a sentence and its meaning', () => {
    const p = { jp: '[{台湾|たいわん}]に{送|おく}りたいです。', zh: '我想寄到[台灣]。', when: '', swap: [['{大阪|おおさか}', '大阪'], ['{台湾|たいわん}', '台灣']] as [string, string][] }
    const all = choicesOf(p)
    expect(all.map(([jp]) => plain(jp))).toEqual(['台湾', '大阪'])
    expect(swapped(p, all[1]!)).toMatchObject({ jp: '[{大阪|おおさか}]に{送|おく}りたいです。', zh: '我想寄到[大阪]。' })
    expect(choicesOf({ ...p, swap: undefined })).toEqual([])
  })
})

it('reviews due words with others of their own scene', () => {
  const w = first.words[0]!
  const id = wordItem('life', w)
  const cards = { [studyCard(id, 'read')]: grade(undefined, true, 10), [studyCard(id, 'listen')]: { box: 1, due: 90 }, 'life|無|ない:read': { box: 0, due: 1 }, 'n5|家|いえ:read': { box: 0, due: 1 } }
  expect(parseStudy({ cards }).cards).toEqual(cards)
  expect(buildLifeReview(cards, 10, scenes, dice(1))).toEqual([])
  const list = asks(buildLifeReview(cards, 11, scenes, dice(1)))
  expect(list.map((q) => q.card)).toEqual([studyCard(id, 'read')])
  expect(list[0]!.options).toHaveLength(4)
})

describe('numbers by ear', () => {
  it('twists what was said', () => {
    const many = (show: string, n = 40) => new Set(Array.from({ length: n }, (_, i) => nearMisses(show, [], dice(i + 1))).flat())
    expect([...many('1,280円')]).toEqual(expect.arrayContaining(['1,820円', '1,208円']))
    expect([...many('4日')]).toContain('8日')
    expect([...many('午前7:15')]).toContain('午後7:15')
    for (const x of many('7:55')) expect(x).toMatch(/^([1-9]|1[0-2]):[0-5]\d$/)
    for (const x of many('12月31日')) expect(x).toMatch(/^([1-9]|1[0-2])月([1-9]|[12]\d|3[01])日$/)
    // No day or hour that does not exist: it would be out at once.
    for (const x of many('8月31日')) expect(x).not.toMatch(/^([469]|11)月31日|^2月3/)
    for (const x of many('14:20')) expect(x).toMatch(/^(1?\d|2[0-3]):/)
    for (const x of many('090-1234-5678')) expect(x).toMatch(/^090-\d{4}-\d{4}$/)
  })
  it('offers four different answers for everything in the game', () => {
    for (const set of numbers.sets)
      for (const [i, item] of set.items.entries()) {
        const wrong = nearMisses(item.show, set.items.filter((x) => reading(x.jp) !== reading(item.jp)).map((x) => x.show), dice(i + 9))
        expect(new Set([item.show, ...wrong]).size, item.show).toBe(4)
      }
  })
  it('asks ten in a round, and only prices on the keypad', () => {
    expect([priceOf('1,280円'), priceOf('¥500'), priceOf('4日'), priceOf('500')]).toEqual(['1280', '500', null, null])
    for (const q of asks(numberSteps(numbers.sets, false, dice(2)))) expect(q.options).toHaveLength(4)
    const typed = numberSteps(numbers.sets, true, dice(2))
    expect(typed).toHaveLength(10)
    expect(typed.every((s) => s.t === 'keys' && priceOf(s.show))).toBe(true)
    expect(numberSteps([], true, dice(2))).toEqual([])
  })
})

it('does not give a reply away by its length', () => {
  const sizes = scenes.flatMap((s) => s.replies.map((r) => r.options.map((o) => ({ ok: o.ok, n: reading(o.jp).length }))))
  const longest = sizes.filter((all) => all.every((o) => o.ok || o.n < all.find((x) => x.ok)!.n))
  expect(longest.length / sizes.length).toBeLessThan(0.4)
})

describe('a whole sentence', () => {
  const want = '{私|わたし}は{水|みず}を{二|ふた}つお{願|ねが}いします。'
  const hear = (text: string, r = text) => matchLine(want, [{ text, reading: r }]).grade
  it('is understood however iOS writes it', () => {
    expect(hear('私は水を2つお願いします', 'わたしはみずをふたつおねがいします')).toBe('clear')
    expect(hear('私は水を二つお願いします', 'わたくしわみずおにつおねがいします')).toBe('clear')
    expect(hear('えっと、わたしはみずをふたつおねがいします')).toBe('clear')
  })
  it('allows a slip, but not another sentence', () => {
    expect(hear('みずをふたつおねがいします')).toBe('close')
    expect(matchLine(want, [{ text: 'トイレはどこですか', reading: 'トイレはどこですか' }])).toEqual({ grade: 'other', text: 'トイレはどこですか' })
    expect(matchLine(want, [])).toEqual({ grade: 'none' })
    expect(matchLine('はい。', [{ text: 'いいえ', reading: 'いいえ' }]).grade).toBe('other')
  })
  it('does not take one word for another', () => {
    const grade = (line: string, text: string, r: string) => matchLine(line, [{ text, reading: r }]).grade
    expect(grade('{薬|くすり}のアレルギーがあります。', '薬のアレルギーがありません', 'くすりのアレルギーがありません')).toBe('other')
    expect(grade('{M|エム}サイズでお{願|ねが}いします。', 'Lサイズでお願いします', 'エルサイズでおねがいします')).toBe('other')
    expect(grade('{昨日|きのう}から{熱|ねつ}があります。', '明日から熱があります', 'あしたからねつがあります')).toBe('other')
    expect(grade('{三|みっ}つ、お{願|ねが}いします。', '4つお願いします', 'よっつおねがいします')).toBe('other')
    expect(grade('はい、わかりました。', 'はい、入ります', 'はいはいります')).toBe('other')
    // Read otherwise, but the same word.
    expect(grade('{昨日|きのう}から{熱|ねつ}があります。', '昨日から熱があります', 'さくじつからねつがあります')).toBe('clear')
    expect(grade('{二人|ふたり}です。', '2人です', 'ににんです')).toBe('clear')
    expect(grade('{一万円札|いちまんえんさつ}は{使|つか}えますか。', '10,000円札は使えますか', 'いちまんえんさつはつかえますか')).toBe('clear')
  })
  it('understands every line said right, also without its beginning', () => {
    for (const { jp, who } of scenes.flatMap((s) => s.talks.flatMap((t) => t.lines))) {
      if (who !== 'a') continue
      expect(matchLine(jp, [{ text: plain(jp), reading: reading(jp) }]).grade, jp).toBe('clear')
      const rest = (s: string) => s.replace(/^(はい|いいえ|すみません)[、。]/, '')
      if (reading(rest(jp)).length > 4) expect(matchLine(jp, [{ text: plain(rest(jp)), reading: reading(rest(jp)) }]).grade, jp).not.toBe('other')
    }
  })
  it("tells the learner's lines of each talk apart", () => {
    for (const s of scenes)
      for (const t of s.talks) {
        const mine = [...new Set(t.lines.filter((l) => l.who === 'a').map((l) => l.jp))]
        for (const a of mine) for (const b of mine) if (a !== b) expect(matchLine(a, [{ text: plain(b), reading: reading(b) }]).grade, `${a} / ${b}`).not.toBe('clear')
      }
  })
})
