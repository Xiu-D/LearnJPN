import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { KANA, UNITS, WORDS, clipId } from '../src/data/course'
import { TRACKS } from '../src/lib/songs'

const text = (p: string) => readFileSync(p, 'utf8')
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : join(dir, f.name)))
const japanese = (s: string) => [...new Set(s)].filter((c) => /[\u3041-\u30fc\u3400-\u9fff]/.test(c))

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
const contrast = (...pair: number[][]) => {
  const lum = pair.map((c) => c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))).map(([r, g, b]) => 0.2126 * r! + 0.7152 * g! + 0.0722 * b!)
  return (Math.max(...lum) + 0.05) / (Math.min(...lum) + 0.05)
}

describe('assets', () => {
  it('has a clip for every kana and word', () => {
    const want = [...[...KANA.values()].map((k) => `kana/${k.id}`), ...[...WORDS.keys()].map((w) => `words/${clipId(w)}`)]
    expect(want.filter((f) => !existsSync(`public/audio/${f}.mp3`))).toEqual([])
  })
  it('has every interface character in the font (else run tools/build_fonts.py)', () => {
    const has = new Set(text('src/fonts/huninn.txt'))
    const used = ['index.html', ...files('src').filter((f) => /\.tsx?$/.test(f)), ...files('content')].map(text).join('')
    // Radicals quoted in two tips; the iPhone's own font draws them.
    expect(japanese(used).filter((c) => !has.has(c) && !'刂礻阝'.includes(c))).toEqual([])
  })
  it('has every kana, origin and Japanese word in the handwriting font', () => {
    const has = new Set(text('src/fonts/klee-one.txt'))
    const used = [...[...KANA.values()].map((k) => k.ch + (k.origin ?? '')), ...[...WORDS.values()].map((w) => w.kana + w.jp), ...TRACKS.flatMap((t) => [t.title, t.read, ...t.parts.map((p) => p.text + p.kana), ...t.words.map((w) => w.kana + w.jp), ...t.grammar.examples.map((e) => e.jp)])].join('')
    expect(japanese(used).filter((c) => !has.has(c))).toEqual([])
  })
  it('keeps text readable on every row colour', () => {
    for (const u of UNITS) expect(contrast(rgb(u.color), rgb(u.on)), u.id).toBeGreaterThan(4.5)
  })
  it('keeps text readable on every song colour, and its band visible on a white page', () => {
    for (const { id, look } of TRACKS) {
      expect(contrast(rgb(look.field), rgb(look.on)), id).toBeGreaterThan(4.5)
      expect(look.on, id).not.toBe('#ffffff')
    }
  })
})
