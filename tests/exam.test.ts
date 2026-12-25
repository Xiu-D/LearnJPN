import { describe, expect, it } from 'vitest'
import { LEVELS, PLAN, grammarItem, loadLevel, wordItem, type LevelData } from '../src/lib/study/content'
import { askAgain, askKanji, askWord, buildStep, buildStudyReview, cardOf, clash, inForm, levelSteps, misread, near, nextStep, passUnit, poolOf, skillsOf, split, stepsOf, type StudyEx, type StudyWord } from '../src/lib/study/exam'
import { dateOf, dayOf, examDays, pace } from '../src/lib/study/plan'
import { plain, reading, unmark } from '../src/lib/study/ruby'
import { freshStudy, parseStudy, type Study } from '../src/lib/study/state'

/** Repeatable chance. */
const chance = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const data = Object.fromEntries(await Promise.all(LEVELS.map(async (l) => [l, await loadLevel(l)]))) as Record<'n5' | 'n4', LevelData>
const n5 = data.n5
const word = (jp: string, d = n5) => poolOf(d).find((p) => plain(p.word.jp) === jp)!.word
const today = dayOf('2027-01-10')
const study = (x: Partial<Study> = {}): Study => ({ ...freshStudy(), level: 'n5', exam: '2027-07-04', since: today, ...x })
const doneAll = (ids: string[], day: number) => ({ done: Object.fromEntries(ids.map((i) => [i, 100])), when: Object.fromEntries(ids.map((i) => [i, day])) })

describe('steps', () => {
  it('splits words into sets without leaving a lone one', () => {
    const sizes = (n: number) => split(Array.from({ length: n })).map((s) => s.length)
    expect(sizes(0)).toEqual([])
    expect(sizes(8)).toEqual([8])
    expect(sizes(29)).toEqual([8, 7, 7, 7])
    for (let n = 1; n < 60; n++) expect(sizes(n).reduce((a, b) => a + b, 0)).toBe(n)
  })
  it('has every word of a unit in exactly one step, and the check last', () => {
    for (const level of LEVELS)
      for (const u of PLAN[level]) {
        const steps = stepsOf(u.id, data[level])
        expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length)
        expect(steps.at(-1)!.id).toBe(`${u.id}/check`)
        const met = steps.filter((s) => s.kind === 'words').flatMap((s) => buildStep(s, data[level], chance()).flatMap((e) => (e.t === 'meet' ? [e.word] : [])))
        expect(met).toEqual(data[level].words[u.id])
      }
  })
  it('goes on in the unit of the last step, and comes back for what was skipped', () => {
    expect(nextStep(study(), n5)!.id).toBe('n5-01/words-1')
    expect(nextStep(study(doneAll(['n5-03/words-1'], today)), n5)!.id).toBe('n5-03/words-2')
    const third = stepsOf('n5-03', n5).map((s) => s.id)
    expect(nextStep(study(doneAll(third, today)), n5)!.id).toBe('n5-04/words-1')
    const butFirst = levelSteps(n5).map((s) => s.id).slice(1)
    expect(nextStep(study(doneAll(butFirst, today)), n5)!.id).toBe('n5-01/words-1')
    expect(nextStep(study(doneAll(levelSteps(n5).map((s) => s.id), today)), n5)).toBeNull()
  })
})

describe('questions', () => {
  const built = LEVELS.map((level) => levelSteps(data[level]).flatMap((s, i) => buildStep(s, data[level], chance(i + 1))))
  const all = (level: 'n5' | 'n4') => built[LEVELS.indexOf(level)]!
  it('always have one right answer among different ones', () => {
    for (const level of LEVELS)
      for (const e of all(level)) {
        if (e.t !== 'pick') continue
        expect(new Set(e.options.map((o) => plain(o) + reading(o))).size, `${e.q} ${e.options}`).toBe(e.options.length)
        expect(e.options.length).toBeGreaterThan(1)
        expect(e.options[e.answer]).toBeDefined()
        if (e.ask === 'yomi') expect(e.options.every((o) => !/[\u4e00-\u9fff]/.test(o)), e.q).toBe(true)
      }
  })
  it('ask about the kanji that is being taught', () => {
    for (const level of LEVELS)
      for (const list of Object.values(data[level].kanji))
        for (const k of list)
          for (let i = 0; i < 3; i++)
            for (const q of askKanji('yomi', k, data[level], chance(i + 7))) {
              const whole = [...unmark(q.q).matchAll(/\{([^|}]+)\|([^}]+)\}|[^{}]/g)]
              const at = whole.findIndex((m) => m[1]?.includes(k.ch))
              const kana = (list: typeof whole) => list.map((m) => m[2] ?? m[0]).join('')
              for (const o of q.options) expect(o.startsWith(kana(whole.slice(0, at))) && o.endsWith(kana(whole.slice(at + 1))), `${k.ch} ${q.q} ${o}`).toBe(true)
            }
  })
  it('use forms that exist', () => {
    const n4 = data.n4
    const polite = ['くださる', 'いらっしゃる', 'なさる', 'おっしゃる'].map((w) => word(w, n4))
    expect(inForm('{読|よ}みました', { jp: '{読|よ}む', zh: '', pos: '動1' }, polite)).toEqual(['くださいました', 'いらっしゃいました', 'なさいました', 'おっしゃいました'])
    expect(inForm('{別|べつ}の', word('別', n4), [word('複雑', n4)])).toBeNull()
  })
  it('never offer a word that means or sounds the same', () => {
    const pool = poolOf(n5)
    for (const { word: w } of pool) for (const o of near(w, pool, 3, chance())) expect(clash(w, o), `${w.jp} ${o.jp}`).toBe(false)
    const w = (jp: string, zh: string): StudyWord => ({ jp, zh })
    expect(clash(w('{橋|はし}', '橋'), w('はし', '筷子'))).toBe(true)
    expect(clash(w('{父|ちち}', '爸爸（自己的）'), w('お{父|とう}さん', '爸爸（別人的）'))).toBe(true)
    expect(clash(word('驚く', data.n4), word('びっくりする', data.n4))).toBe(true)
    expect(clash(w('{水|みず}', '水'), w('{本|ほん}', '書'))).toBe(false)
  })
  it('never offer a spelling with the same reading', () => {
    for (const { word: w } of poolOf(data.n4)) {
      const q = askWord('hyoki', w, null, poolOf(data.n4), chance())
      if (q) expect(q.options[q.answer], w.jp).toBe(plain(/\[([^\]]*)\]/.exec(q.q)![1]!))
    }
  })
  it('put the other words into the same form', () => {
    const others = [word('飲む'), word('食べる'), word('行く'), word('来る')]
    const forms = (form: string, w: StudyWord) => inForm(form, w, others)?.map(plain)
    const buy = word('買う')
    expect(forms('{買|か}って', buy)).toEqual(['飲んで', '食べて', '行って', '来て'])
    expect(forms('{買|か}いました', buy)).toEqual(['飲みました', '食べました', '行きました', '来ました'])
    expect(forms('{買|か}わないで', buy)).toEqual(['飲まないで', '食べないで', '行かないで', '来ないで'])
    expect(forms('{買|か}えば', buy)).toEqual(['飲めば', '食べれば', '行けば', '来れば'])
    expect(forms('{見|み}れば', word('見る'))![1]).toBe('食べれば')
    expect(forms('{買|か}われました', buy)).toBeUndefined()
    expect(inForm('{高|たか}くない', word('高い'), [word('安い'), word('食べる')])!.map(plain)).toEqual(['安くない'])
  })
  it('make slips of the kind the exam tests', () => {
    expect(misread('がっこう', '学校')).toEqual(expect.arrayContaining(['がこう', 'がっこ', 'かっこう']))
    expect(misread('しゅくだい', '宿題')).toEqual(expect.arrayContaining(['しゅうくだい', 'しょくだい']))
    // Both are in use.
    expect(misread('さんがい', '三階')).not.toContain('さんかい')
  })
  it('keep their answer when asked again', () => {
    for (const e of all('n5')) {
      const b = askAgain(e, chance(5))
      if (e.t === 'pick' && b.t === 'pick') expect(b.options[b.answer]).toBe(e.options[e.answer])
      if (b.t === 'order') expect(b.tiles.map((i) => b.parts[i])).not.toEqual(b.parts)
    }
  })
  it('show the Taiwan form as the tempting one', () => {
    const e = buildStep(levelSteps(n5).find((s) => s.kind === 'kanji' && s.note.includes('来'))!, n5, chance()).find((x) => x.t === 'pick' && x.ask === 'hyoki' && x.why?.includes('「来」'))
    expect(e?.t === 'pick' && e.options.some((o) => o.includes('來'))).toBe(true)
  })
})

describe('review', () => {
  const cards = (box: number) => Object.fromEntries(poolOf(n5).slice(0, 40).flatMap(({ word: w }) => ['read', 'listen'].map((s) => [`${wordItem('n5', w)}:${s}`, { box, due: today }])))
  const asks = (list: StudyEx[]) => new Set(list.map((e) => (e.t === 'pick' ? e.ask : e.t)))
  it('asks for 15 due cards at a time, one for each word', () => {
    const list = buildStudyReview(cards(1), today, [n5], chance())
    expect(list).toHaveLength(15)
    expect(new Set(list.map((e) => cardOf(e)!.replace(/:\w+$/, ''))).size).toBe(15)
    expect(buildStudyReview(cards(1), today - 1, [n5], chance())).toEqual([])
    expect(buildStudyReview({ 'n5|沒有|ない:read': { box: 1, due: 0 }, 'life|水|みず:read': { box: 1, due: 0 } }, today, [n5], chance())).toEqual([])
  })
  it('gets harder as the box rises', () => {
    const only = (box: number) => Object.fromEntries(Object.entries(cards(box)).filter(([id]) => id.endsWith(':read')))
    expect(asks(buildStudyReview(only(1), today, [n5], chance()))).toEqual(new Set(['mean']))
    expect(asks(buildStudyReview(only(4), today, [n5], chance(), 40))).toContain('gap')
    const g = n5.grammar['n5-01']![0]!
    expect(cardOf(buildStudyReview({ [`${grammarItem(g)}:read`]: { box: 1, due: today } }, today, [n5], chance())[0]!)).toBe(`${grammarItem(g)}:read`)
  })
})

it('a passed check finishes the unit and starts its cards at box 2', () => {
  const old = `${wordItem('n5', n5.words['n5-01']![0]!)}:read`
  const before = study({ cards: { [old]: { box: 0, due: today } } })
  const after = { ...before, ...passUnit(before, 'n5-01', 85, n5, today) }
  expect(stepsOf('n5-01', n5).every((s) => s.id in after.done && after.when[s.id] === today)).toBe(true)
  expect(after.cards[old]).toEqual({ box: 0, due: today })
  // Several units may be passed in one day: their cards must not all come back together.
  const started = Object.values(after.cards).filter((c) => c.box === 2)
  const perDay = Array.from({ length: 14 }, (_, i) => started.filter((c) => c.due === today + 2 + i).length)
  expect(perDay.reduce((a, b) => a + b)).toBe(started.length)
  expect(Math.max(...perDay)).toBeLessThanOrEqual(Math.ceil(started.length / 14))
  // Saved and read again.
  expect(parseStudy(JSON.parse(JSON.stringify(after)))).toEqual(after)
  const words = skillsOf(after, n5).find((s) => s.id === 'words')!
  expect(words.known).toBe(n5.words['n5-01']!.length + (n5.kanji['n5-01']?.length ?? 0))
})

describe('plan', () => {
  it('knows the exam days', () => {
    expect(examDays(dayOf('2026-12-25'))).toEqual(['2027-07-04', '2027-12-05'])
    expect(examDays(dayOf('2027-07-04'), 1)).toEqual(['2027-12-05'])
    expect(dateOf(dayOf('2028-02-29'))).toBe('2028-02-29')
  })
  const steps = levelSteps(n5).map((s) => s.id)
  it('spreads the steps, and keeps three weeks for mock exams', () => {
    const p = pace(study(), today, n5)
    expect(p).toMatchObject({ days: 175, learn: 154, left: steps.length, today: 0, ahead: 0, phase: 'learn' })
    expect(p.share).toBe(Math.ceil(steps.length / 154 - 0.15))
    // Forty days: a quarter instead.
    expect(pace(study({ exam: dateOf(today + 40) }), today, n5).learn).toBe(30)
  })
  it('counts today, and says who is ahead or behind', () => {
    expect(pace(study(doneAll(steps.slice(0, 2), today)), today, n5).today).toBe(2)
    expect(pace(study(doneAll(steps.slice(0, 20), today)), today, n5).ahead).toBeGreaterThan(10)
    const late = pace(study(), today + 30, n5)
    expect(late.ahead).toBeLessThan(-20)
    expect(late.share).toBeGreaterThanOrEqual(pace(study(), today, n5).share)
    // A plan made today asks for nothing from before.
    expect(pace(study({ since: today + 30 }), today + 30, n5).ahead).toBe(0)
  })
  it('never blames someone who does each day what it asks', () => {
    for (const days of [30, 100, 190, 270, 287, 303, 400]) {
      const s = study({ exam: dateOf(today + days) })
      for (let day = today; day < today + days; day++) {
        const open = steps.filter((id) => !(id in s.done)).slice(0, pace(s, day, n5).share)
        for (const id of open) (s.done[id] = 100), (s.when[id] = day)
        expect(pace(s, day, n5).ahead, `${days} days, day ${day - today}`).toBeGreaterThanOrEqual(0)
      }
      expect(pace(s, today + days, n5).left).toBe(0)
    }
  })
  it('ends in mock exams, and works without a day', () => {
    expect(pace(study(), dayOf('2027-06-20'), n5)).toMatchObject({ phase: 'mock', learn: 0 })
    expect(pace(study(doneAll(steps, today)), today + 1, n5)).toMatchObject({ phase: 'mock', left: 0, share: 0 })
    expect(pace(study(), dayOf('2027-07-05'), n5).phase).toBe('past')
    expect(pace(study({ exam: null }), today, n5)).toMatchObject({ phase: 'free', days: null, share: 2 })
  })
})

it('readings are never lost', () => {
  for (const { word: w } of poolOf(n5)) expect(reading(w.jp)).not.toMatch(/[\u4e00-\u9fff]/)
})
