import { describe, expect, it } from 'vitest'
import { loadMock, mocksOf } from '../src/lib/study/content'
import { choose, itemsOf, nextSection, pagesOf, parseMocks, place, printOf, scoreOf, scriptOf, starSlot, startRun, toPractise, type Answers, type SectionId } from '../src/lib/study/mock'
import type { Mock, Question } from '../src/lib/study/types'

const q = (text: string, options: string[], answer = 0): Question => ({ q: text, options, answer, why: '說明' })
const listen = { scene: '在店裡', why: '說明', answer: 1 }
const mock: Mock = {
  id: 'mock-n5-1',
  level: 'n5',
  title: '第一回',
  sections: [
    {
      id: 'vocab', name: '{文字|もじ}', zh: '文字、語彙', minutes: 20,
      parts: [
        { name: 'もんだい1', kind: 'pick', ask: 'よみます', zh: '選讀音', pick: [q('[{水|みず}]をください。', ['みず', 'すい', 'みす', 'みつ']), q('{朝|あさ}、[{学校|がっこう}]へ{行|い}きます。', ['がこう', 'がっこう', 'がっこ', 'かっこう'], 1)] },
        { name: 'もんだい2', kind: 'pick', ask: 'かきます', zh: '選寫法', pick: [q('[みず]をください。', ['{氷|こおり}', '{水|みず}', '{木|き}', '{永|なが}'], 1)] },
        { name: 'もんだい3', kind: 'pick', ask: 'えらびます', zh: '選單字', pick: [q('お{茶|ちゃ}を＿。', ['のみます', 'たべます', 'かきます', 'よみます'])] },
        { name: 'もんだい4', kind: 'pick', ask: 'おなじ', zh: '意思相近', pick: [q('[{毎朝|まいあさ}コーヒーを{飲|の}みます。]', ['あさは いつも のみます。', 'b', 'c', 'd'])] },
      ],
    },
    {
      id: 'grammar', name: '{文法|ぶんぽう}', zh: '文法、讀解', minutes: 40,
      parts: [
        { name: 'もんだい1', kind: 'star', ask: '★', zh: '排句子', pick: [q('{私|わたし}は＿＿★＿です。', ['a', 'b', 'c', 'd'], 2)] },
        { name: 'もんだい2', kind: 'read', ask: 'よみます', zh: '讀短文', read: [{ id: 'r', title: '信', text: [['{町|まち}に{（1）|いち}。', '啊']], qs: [q('いつ？', ['a', 'b', 'c', 'd']), q('どこ？', ['a', 'b', 'c', 'd'], 3)] }] },
      ],
    },
    {
      id: 'listening', name: '{聴解|ちょうかい}', zh: '聽解', minutes: 30,
      parts: [
        { name: 'もんだい1', kind: 'listen', ask: 'ききます', zh: '聽', listen: [{ ...listen, id: 'a', kind: 'task', lines: [{ who: 'a', jp: 'ね。', zh: '欸' }, { who: 'b', jp: 'はい。', zh: '是' }], q: 'なにをしますか。', options: ['a', 'b', 'c', 'd'] }] },
        { name: 'もんだい2', kind: 'listen', ask: 'ききます', zh: '聽', listen: [{ ...listen, id: 'b', kind: 'reply', lines: [{ who: 'a', jp: 'なんじですか。', zh: '幾點' }], q: '', options: ['a', 'b', 'c'] }] },
      ],
    },
  ],
}
const [vocab, grammar, hearing] = mock.sections as [Mock['sections'][0], Mock['sections'][0], Mock['sections'][0]]
const ALL: SectionId[] = ['vocab', 'grammar', 'listening']
const right = (ids: SectionId[], share = 1): Answers => Object.fromEntries(mock.sections.filter((s) => ids.includes(s.id)).flatMap((s) => itemsOf(s).slice(0, Math.ceil(itemsOf(s).length * share))).map((x) => [x.key, x.q.answer]))

describe('the paper', () => {
  it('numbers written questions through, and listening by part', () => {
    expect(itemsOf(vocab).map((x) => x.no)).toEqual([1, 2, 3, 4, 5])
    expect(itemsOf(hearing).map((x) => x.no)).toEqual([1, 1])
    expect(new Set(mock.sections.flatMap(itemsOf).map((x) => x.key)).size).toBe(10)
  })
  it('keeps a passage and its questions on one page', () => {
    expect(pagesOf(grammar).map((p) => p.items.length)).toEqual([1, 2])
    expect(pagesOf(vocab).map((p) => p.first)).toEqual([true, false, true, true, true])
  })
  it('hides readings only where they are the answer', () => {
    expect(itemsOf(vocab).map((x) => [x.skill, x.bare])).toEqual([['read', true], ['read', true], ['write', true], ['fill', false], ['same', false]])
  })
  it('tells a text with gaps from one with questions about it', () => {
    expect(itemsOf(grammar).map((x) => x.skill)).toEqual(['order', 'text', 'text'])
  })
  it('notices that the questions changed', () => {
    const other = structuredClone(mock)
    other.sections[0]!.parts[0]!.pick![0]!.answer = 2
    expect(printOf(other)).not.toBe(printOf(mock))
  })
})

it('says what the real exam says, in order', () => {
  const [task, reply] = itemsOf(hearing).map((x) => scriptOf(x.listen!))
  expect(task!.map((s) => s.jp)).toEqual(['ね。', 'はい。', 'なにをしますか。'])
  expect(reply!.map((s) => [s.option, s.voice])).toEqual([[undefined, 'a'], [0, 'b'], [0, 'b'], [1, 'b'], [1, 'b'], [2, 'b'], [2, 'b']])
})

describe('points', () => {
  it('fill the whole scale, and none without answers', () => {
    expect(scoreOf(mock, ALL, right(ALL))).toMatchObject({ language: 120, listening: 60, total: 180, passed: true, sum: { right: 10, all: 10 } })
    expect(scoreOf(mock, ALL, {})).toMatchObject({ total: 0, passed: false })
  })
  it('need every scale, not only the total', () => {
    expect(scoreOf(mock, ALL, right(['vocab', 'grammar']))).toMatchObject({ total: 120, passed: false })
  })
  it('come only from sections that were taken', () => {
    expect(scoreOf(mock, ['listening'], right(ALL))).toMatchObject({ language: null, listening: 60, total: null, passed: null })
    expect(scoreOf(mock, ['vocab'], right(['vocab'])).language).toBeNull()
  })
  it('point to the weakest parts first', () => {
    const answers = right(ALL)
    delete answers['vocab-3-0']
    delete answers['vocab-0-0']
    expect(toPractise(scoreOf(mock, ALL, answers)).map((s) => s.skill)).toEqual(['same', 'read'])
  })
})

describe('a run', () => {
  const run = startRun(mock, ALL, true)
  const star = itemsOf(grammar)[0]!
  it('goes through its sections, each with its own time', () => {
    const second = nextSection(mock, { ...run, left: 3, page: 4 })!
    expect(second).toMatchObject({ at: 1, rest: true, page: 0, left: 2400 })
    expect(nextSection(mock, { ...run, at: 2 })).toBeNull()
  })
  it('takes the piece at the star as the answer', () => {
    expect(starSlot(star.q.q)).toBe(2)
    let r = [3, 0, 2].reduce((r, i) => place(r, star, i), run)
    expect(r.answers[star.key]).toBe(2)
    r = place(r, star, 2)
    expect(star.key in r.answers).toBe(false)
    r = place(r, star, 1)
    expect(r.orders[star.key]).toEqual([3, 0, 1, -1])
    expect(choose(r, star, 0)).toMatchObject({ answers: { [star.key]: 0 }, orders: {} })
  })
  it('survives saving, and damage costs only what is damaged', () => {
    const r = { ...place(choose(run, itemsOf(vocab)[0]!, 3), star, 1), flags: ['vocab-0-0'] }
    const text = (x: unknown) => JSON.stringify({ v: 1, runs: { 'n5-mock-1': x, bad: { print: 3 } }, last: {} })
    expect(parseMocks(text(r)).runs).toEqual({ 'n5-mock-1': r })
    expect(parseMocks(text({ ...r, answers: { a: 9, b: 1 }, flags: 4, orders: { c: [1] } })).runs['n5-mock-1']).toMatchObject({ answers: { b: 1 }, flags: [], orders: {} })
    expect(parseMocks(text({ ...r, left: 'x' })).runs).toEqual({})
    for (const t of [null, '', '{', '[]', '{"v":2}']) expect(parseMocks(t)).toEqual({ runs: {}, last: {} })
  })
})

it('knows what each part of the shipped papers tests', async () => {
  const written = { n5: ['read', 'write', 'fill', 'same'], n4: ['read', 'write', 'fill', 'same', 'use'] }
  for (const level of ['n5', 'n4'] as const) {
    expect(mocksOf(level)).toHaveLength(2)
    for (const id of mocksOf(level)) {
      const items = (await loadMock(id)).sections.flatMap(itemsOf)
      expect([...new Set(items.map((x) => x.skill))], id).toEqual([...written[level], 'grammar', 'order', 'text', 'passage', 'task', 'point', 'say', 'reply'])
      expect(new Set(items.filter((x) => x.bare).map((x) => x.skill)), id).toEqual(new Set(['read', 'write']))
    }
  }
})
