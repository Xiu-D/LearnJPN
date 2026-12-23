import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { KANA, UNITS, WORDS, clipId } from '../src/data/course'
import { SONGS } from '../src/lib/audio'
import songScores from '../content/songs.json'

const text = (p: string) => readFileSync(p, 'utf8')
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : join(dir, f.name)))
const japanese = (s: string) => [...new Set(s)].filter((c) => /[\u3041-\u30fc\u3400-\u9fff]/.test(c))

describe('assets', () => {
  it('has a clip for every kana and word, and both stems of every song', () => {
    const want = [...[...KANA.values()].map((k) => `kana/${k.id}`), ...[...WORDS.keys()].map((w) => `words/${clipId(w)}`), ...Object.keys(songScores).flatMap((s) => [`songs/${s}-voice`, `songs/${s}-band`])]
    expect(want.filter((f) => !existsSync(`public/audio/${f}.mp3`))).toEqual([])
    expect(Object.keys(SONGS).sort()).toEqual(Object.keys(songScores).sort())
  })
  it('has every interface character in the font (else run tools/build_fonts.py)', () => {
    const has = new Set(text('src/fonts/huninn.txt'))
    const used = ['index.html', ...files('src').filter((f) => /\.tsx?$/.test(f)), ...files('content')].map(text).join('')
    // Radicals quoted in two tips; the iPhone's own font draws them.
    expect(japanese(used).filter((c) => !has.has(c) && !'刂礻阝'.includes(c))).toEqual([])
  })
  it('has every kana, origin and Japanese word in the handwriting font', () => {
    const has = new Set(text('src/fonts/klee-one.txt'))
    const used = [...[...KANA.values()].map((k) => k.ch + (k.origin ?? '')), ...[...WORDS.values()].map((w) => w.kana + w.jp), ...Object.values(SONGS).map((s) => s.title + s.lines.flatMap((l) => l.notes.map((n) => n.x)).join(''))].join('')
    expect(japanese(used).filter((c) => !has.has(c))).toEqual([])
  })
  it('keeps text readable on every row colour', () => {
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number]
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    for (const u of UNITS) {
      const [hi, lo] = [lum(u.color), lum(u.on)].sort((a, b) => b - a) as [number, number]
      expect((hi + 0.05) / (lo + 0.05), u.id).toBeGreaterThan(4.5)
    }
  })
})
