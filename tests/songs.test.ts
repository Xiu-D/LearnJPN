import { describe, expect, it } from 'vitest'
import file from '../content/tracks.json'
import { KANA, UNITS, clipId, kanaIn } from '../src/data/course'
import { LEARN_SIZE, LEVELS, TRACKS, buildQuiz, clock, hands, kanaOfSong, letterNotes, missingLesson, moment, songsForRow, songsWithWord, titleTiles } from '../src/lib/songs'
import { cut, furigana, gaps, givenMarks, lineSpan, mark, parseLyrics, pieces } from '../src/lib/songs-lyrics'
import { MOST_TEXT, parseNotes } from '../src/lib/songs-store'
import { Clock, troubleOf } from '../src/lib/video'
import type { Cards } from '../src/lib/srs'

const seeded = (n: number) => () => (n = (n * 16807) % 2147483647) / 2147483647
const each = <T,>(f: (t: (typeof TRACKS)[number]) => T) => TRACKS.map((t) => [t.id, f(t)])

describe('songs in content/tracks.json', () => {
  it('has well-formed, unique ids and a source for each video', () => {
    for (const t of file.tracks) {
      expect(t.video, t.id).toMatch(/^[A-Za-z0-9_-]{11}$/)
      expect(t.source, t.id).toMatch(/^https:\/\//)
    }
    expect(new Set(TRACKS.map((t) => t.video)).size).toBe(TRACKS.length)
    expect(new Set(TRACKS.map((t) => t.id)).size).toBe(TRACKS.length)
  })
  it('goes from easy to hard', () => {
    expect(TRACKS.map((t) => t.level)).toEqual(TRACKS.map((t) => t.level).sort())
    expect(new Set(TRACKS.map((t) => t.level))).toEqual(new Set(LEVELS.keys()))
  })
  it('spells every word in kana that has a clip name', () => {
    const letters = /^[ぁ-ゖァ-ヺー]+$/
    for (const t of TRACKS)
      for (const w of t.words) {
        expect(w.kana, t.id).toMatch(letters)
        expect(kanaIn(w.kana).filter((c) => !KANA.has(c) && !/[っッぁぃぅぇぉァィゥェォー]/.test(c)), w.kana).toEqual([])
        expect(clipId(w.kana), w.kana).toMatch(/^[a-z-]+$/)
      }
  })
  it('has 12 to 18 different words in each song, with different meanings', () => {
    for (const t of TRACKS) {
      expect(t.words.length, t.id).toBeGreaterThanOrEqual(12)
      expect(t.words.length, t.id).toBeLessThanOrEqual(18)
      expect(new Set(t.words.map((w) => w.kana)).size, t.id).toBe(t.words.length)
      expect(new Set(t.words.map((w) => w.zh)).size, t.id).toBe(t.words.length)
    }
  })
  it('holds nothing long enough to be a line of a song', () => {
    for (const t of TRACKS) {
      for (const w of t.words) {
        expect(w.kana.length, w.kana).toBeLessThanOrEqual(8)
        expect(w.jp.length, w.jp).toBeLessThanOrEqual(8)
      }
      // Japanese inside notes and explanations: a word or a tiny phrase, never more.
      const texts = [t.why, t.grammar.text, ...t.words.map((w) => w.note ?? ''), ...t.grammar.examples.map((e) => e.jp)]
      for (const run of texts.flatMap((x) => x.match(/[ぁ-ゖァ-ヺー]+/g) ?? [])) expect(run.length, `${t.id}: ${run}`).toBeLessThanOrEqual(10)
    }
  })
  it('takes the title apart without losing a letter', () => {
    expect(each((t) => t.parts.map((p) => p.text).join(''))).toEqual(each((t) => t.title.replaceAll(' ', '')))
    expect(each((t) => t.parts.map((p) => p.kana).join(''))).toEqual(each((t) => t.read))
    for (const t of TRACKS) {
      expect(titleTiles(t).length, t.id).toBeGreaterThan(1)
      expect(titleTiles(t).length, t.id).toBeLessThanOrEqual(9)
      expect([t.title.replaceAll(' ', ''), t.read]).toContain(titleTiles(t).join(''))
    }
  })
})

describe('practising a song', () => {
  const none: Cards = {}
  it('teaches only kana not met yet, a few at a time, and can be answered', () => {
    for (const t of TRACKS) {
      const list = missingLesson(t, none, seeded(3))
      const asked = list.filter((e) => e.t === 'choice')
      expect(new Set(asked.map((e) => e.answer)).size).toBe(LEARN_SIZE)
      for (const e of asked) expect(e.options.filter((o) => o === e.answer)).toHaveLength(1)
      const all = Object.fromEntries(kanaOfSong(t).map((c) => [`${c}:read`, { box: 1, due: 1 }]))
      expect(missingLesson(t, all, seeded(3))).toEqual([])
    }
  })
  it('explains letters that lessons skip at the first word with one', () => {
    for (const t of TRACKS) {
      const first = t.words.find((w) => /[っッ]/.test(w.kana))
      if (first) expect(letterNotes(t).get(first.kana)).toContain('不發音')
    }
  })
  it('deals at most six cards at once and keeps the order', () => {
    for (const t of TRACKS) {
      expect(hands(t.words).flat()).toEqual(t.words)
      expect(Math.max(...hands(t.words).map((h) => h.length))).toBeLessThanOrEqual(6)
      expect(Math.min(...hands(t.words).map((h) => h.length))).toBeGreaterThanOrEqual(4)
    }
  })
  it('asks questions with one right answer, words missed before first', () => {
    for (const t of TRACKS)
      for (let seed = 1; seed < 20; seed++) {
        const weak = new Set(t.words.slice(-4).map((w) => w.kana))
        const quiz = buildQuiz(t, weak, seeded(seed))
        expect(quiz).toHaveLength(10)
        expect(new Set(quiz.map((q) => q.word)).size).toBe(10)
        for (const k of weak) expect(quiz.some((q) => q.word.kana === k)).toBe(true)
        for (const q of quiz)
          if (q.t === 'spell') {
            const left = [...q.tiles]
            for (const c of q.answer) left.splice(left.indexOf(c), 1)
            expect(left).toHaveLength(q.tiles.length - q.answer.length)
            expect(q.tiles.length).toBeLessThanOrEqual(10)
          } else {
            expect(q.options).toHaveLength(4)
            expect(q.options.filter((o) => (q.t === 'mean' ? o.zh === q.word.zh : o.kana === q.word.kana))).toHaveLength(1)
          }
      }
  })
  it('plays a caught word from before the tap to just after it', () => {
    expect(moment(30).from).toBeLessThan(28.5)
    expect(moment(30).to).toBeGreaterThan(30)
    expect(moment(0.5).from).toBe(0)
    expect([0, 9.9, 60, 191].map(clock)).toEqual(['0:00', '0:09', '1:00', '3:11'])
  })
  it('finds songs for a lesson', () => {
    const { words, id } = TRACKS[0]!
    expect(songsWithWord(words[0]!.kana).map((t) => t.id)).toContain(id)
    expect(songsWithWord('ぬるぽ')).toEqual([])
    for (const u of UNITS)
      for (const s of songsForRow(u.row, u.script)) for (const w of s.words) expect(kanaIn(w.kana).some((c) => u.kana.some((k) => k.ch === c))).toBe(true)
    expect(songsForRow('k').length).toBeGreaterThan(5)
  })
})

describe('the clock of a video', () => {
  const at = (c: Clock, now: number, time: number, state = 1, rate = 1) => c.report({ state, time, rate, length: 240 }, now)
  it('stands still during an advert, though the player says it plays', () => {
    const c = new Clock()
    for (let now = 0; now < 5000; now += 200) at(c, now, 0)
    expect(c.moving(5000)).toBe(false)
    expect(c.time(5000)).toBe(0)
    at(c, 5200, 0.2)
    expect(c.moving(5200)).toBe(true)
  })
  it('runs on between reports, slower at 0.75', () => {
    const c = new Clock()
    at(c, 0, 10)
    at(c, 200, 10.15, 1, 0.75)
    expect(c.time(400)).toBeCloseTo(10.3)
  })
  it('does not take a jump, a pause or silence for playing', () => {
    const c = new Clock()
    at(c, 0, 10)
    at(c, 200, 60)
    expect(c.moving(200)).toBe(false)
    at(c, 400, 60.2)
    expect(c.moving(400)).toBe(true)
    expect(c.moving(3000)).toBe(false)
    at(c, 600, 60.4, 2)
    expect(c.moving(600)).toBe(false)
    expect(c.time(9999)).toBe(60.4)
  })
  it('tells apart why a video does not play', () => {
    expect([0, 100, 101, 150, 153, 2, 5].map(troubleOf)).toEqual(['offline', 'gone', 'refused', 'refused', 'refused', 'failed', 'failed'])
  })
})

// The lines below are ours, not from any song.
describe('pasted lyrics', () => {
  it('drops blank lines, headings and credits', () => {
    const got = parseLyrics('作詞：誰か\r\n作曲/編曲: だれか\r\n\r\n[Chorus]\r\n　朝の海を　見ている \r\n\u200b猫が眠る')
    expect(got.map((l) => l.text)).toEqual(['朝の海を 見ている', '猫が眠る'])
  })
  it('puts translations below their lines, but keeps Japanese lines without kana', () => {
    expect(parseLyrics('朝の海を見ている\n早晨看著海\n猫が眠る\n貓睡著了')).toEqual([
      { text: '朝の海を見ている', zh: '早晨看著海' },
      { text: '猫が眠る', zh: '貓睡著了' },
    ])
    expect(parseLyrics('朝の海を見ている\n一二三\n猫が眠る\n雨が止む').map((l) => l.text)).toContain('一二三')
  })
  it('reads times, also when one line is sung twice', () => {
    const got = parseLyrics('[ti:x]\n[00:05.20][01:00.00]猫が眠る\n[00:09]雨が止む')
    expect(givenMarks(got)).toEqual([5.2, 9, 60])
    expect(got.map((l) => l.text)).toEqual(['猫が眠る', '雨が止む', '猫が眠る'])
    expect(givenMarks(parseLyrics('[00:05.20]猫が眠る\n雨が止む'))).toBeNull()
  })
  it('takes readings out of brackets', () => {
    expect(parseLyrics('静(しず)かな町（まち）')).toEqual([{ text: '静かな町', ruby: [['静', 'しず'], ['町', 'まち']] }])
  })
  it('survives odd input', () => {
    expect(parseLyrics('')).toEqual([])
    expect(parseLyrics('\n \n[x]')).toEqual([])
    expect(parseLyrics('あ'.repeat(5000))[0]!.text).toHaveLength(100)
    expect(parseLyrics('あ\n'.repeat(5000))).toHaveLength(160)
  })
  it('sets readings over kanji only', () => {
    expect(furigana({ text: '走り出す', read: 'はしりだす' })).toEqual([{ text: '走', read: 'はし' }, { text: 'り' }, { text: '出', read: 'だ' }, { text: 'す' }])
    expect(furigana({ text: '今日', read: 'きょう' })).toEqual([{ text: '今日', read: 'きょう' }])
    // A reading that does not fit goes over the whole word.
    expect(furigana({ text: '食べた', read: 'くった' })).toEqual([{ text: '食べた', read: 'くった' }])
    expect(furigana({ text: 'ねこ', read: 'ねこ' })).toEqual([{ text: 'ねこ' }])
  })
  it('makes gaps that can be filled and pieces that join back', () => {
    const lines = ['新しい町で友達を待つ。', '夏の雨はすぐに止む', '猫が静かに眠っている', 'ねえ'].map(cut)
    for (let seed = 1; seed < 30; seed++)
      for (const line of lines) {
        const g = gaps(line, lines, seeded(seed))
        const text = line.map((t) => t.text).join('')
        if (g) {
          for (const i of g.hidden) expect(g.options).toContain(line[i]!.text)
          expect(new Set(g.options).size).toBe(g.options.length)
        }
        expect(pieces(line).join('')).toBe(text)
        expect(pieces(line).length).toBeLessThanOrEqual(5)
      }
    expect(gaps(cut('あ'), lines, seeded(1))).toBeNull()
  })
})

describe('marking lines', () => {
  it('goes back, and never runs backwards', () => {
    expect(mark([], 0, 5.04)).toEqual([5])
    expect(mark([5, 9, 14], 1, 8)).toEqual([5, 8])
    expect(mark([5], 1, 3)).toEqual([5, 5])
  })
  it('gives each line its part of the song', () => {
    const marks = [5, 9, 60]
    expect(lineSpan(marks, 0)).toEqual({ from: 5, to: 9 })
    // Bars without singing are left out, and the last line has no next one.
    expect(lineSpan(marks, 1).to).toBeLessThan(30)
    expect(lineSpan(marks, 2)).toEqual({ from: 60, to: 68 })
    expect(lineSpan([5, 5], 0).to).toBeGreaterThan(5.5)
  })
})

describe('saved lyrics and taps', () => {
  it('keeps what is sound', () => {
    const songs = { a: { taps: { ゆめ: 12.5, かぜ: 'x', そら: -1, ほし: 99999 }, text: '猫', marks: [1, 2, 1.5, 7] }, b: 5, c: { text: 7, taps: [1], marks: 'x' }, d: { text: 'あ'.repeat(MOST_TEXT + 5) } }
    const got = parseNotes(JSON.stringify({ v: 1, songs }))
    expect(got.a).toEqual({ taps: { ゆめ: 12.5 }, text: '猫', marks: [1, 2] })
    expect(got.b).toBeUndefined()
    expect(got.c).toEqual({ taps: {}, text: '', marks: [] })
    expect(got.d!.text).toHaveLength(MOST_TEXT)
    expect(parseNotes(JSON.stringify({ v: 1, songs: got }))).toEqual(got)
  })
  it('starts empty on anything else', () => {
    for (const t of [null, '', '{', '[]', 'null', '{"v":2,"songs":{}}', '{"v":1,"songs":[]}']) expect(parseNotes(t)).toEqual({})
  })
})
