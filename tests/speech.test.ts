import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { UNITS, WORDS } from '../src/data/course'
import { buildLesson } from '../src/lib/lesson'
import { match, sounds, wav } from '../src/lib/speech'

const word = (k: string) => WORDS.get(k)!
const heard = (...list: [string, string][]) => list.map(([text, reading]) => ({ text, reading }))

describe('speech', () => {
  it('spells the same sound the same way', () => {
    for (const [a, b] of [['コーヒー', 'こおひい'], ['ひこうき', 'ひこおき'], ['せんせい。', 'センセー'], ['うたを うたう', 'うたおうたう'], ['ｺｺｱ', 'ここあ']]) expect(sounds(a!)).toBe(sounds(b!))
    for (const [a, b] of [['いえ', 'いいえ'], ['くつ', 'くち'], ['おかし', 'おおかし'], ['かき', 'かぎ']]) expect(sounds(a!)).not.toBe(sounds(b!))
  })
  it('tells every course word from every other', () => {
    const all = [...WORDS.values()].map((w) => sounds(w.kana))
    expect(all.filter((s, i) => all.indexOf(s) !== i)).toEqual([])
  })
  it('accepts kanji, other kanji with the same reading, and a repeated word', () => {
    expect(match(word('さくら'), heard(['桜', 'さくら']))).toEqual({ grade: 'clear' })
    expect(match(word('はし'), heard(['橋', 'はし']))).toEqual({ grade: 'clear' })
    expect(match(word('ねこ'), heard(['猫猫', 'ねこねこ']))).toEqual({ grade: 'clear' })
    expect(match(word('コーヒー'), heard(['コーヒー', 'こおひい']))).toEqual({ grade: 'clear' })
  })
  it('says what it heard instead', () => {
    expect(match(word('くつ'), heard(['口', 'くち'], ['靴', 'くつ']))).toEqual({ grade: 'close' })
    expect(match(word('くつ'), heard(['口', 'くち']))).toEqual({ grade: 'other', text: '口' })
    expect(match(word('くち'), heard(['癖', 'くせ'], ['靴', 'くつ'], ['口', 'くち']))).toEqual({ grade: 'other', text: '癖' })
    expect(match(word('くつ'), [])).toEqual({ grade: 'none' })
  })
  it('writes a WAV file iOS can read', () => {
    const b = wav(new Float32Array([0, 1, -1, 2]), 48000)
    const v = new DataView(b.buffer)
    expect(b.length).toBe(52)
    expect([v.getUint32(24, true), v.getUint32(40, true)]).toEqual([48000, 8])
    expect([0, 1, 2, 3].map((i) => v.getInt16(44 + i * 2, true))).toEqual([0, 32767, -32767, 32767])
  })
  it('asks for words from memory only when speech can be recognised', () => {
    const recall = (hears: boolean) => buildLesson(UNITS[1]!, 2, {}, Math.random, {}, hears).filter((e) => e.t === 'speak' && e.recall).length
    expect([recall(false), recall(true)]).toEqual([0, 2])
    for (const u of UNITS) expect(buildLesson(u, 2, {}, Math.random, {}, true).length).toBeLessThanOrEqual(20)
  })
  // Only on a Mac, which has the same dictionary as the phone: see .github/workflows/ios.yml.
  it.runIf(process.env.READINGS)('reads the course words the way they are taught', () => {
    const readings = JSON.parse(readFileSync(process.env.READINGS!, 'utf8')) as Record<string, string>
    const other = [...WORDS.values()].filter((w) => sounds(readings[w.jp]!) !== sounds(w.kana)).map((w) => `${w.jp} ${w.kana}: ${readings[w.jp]}`)
    console.log('read differently:', other)
    // These still pass by their spelling; more than a few would mean the reading code is broken.
    expect(other.length).toBeLessThan(WORDS.size / 10)
  })
})
