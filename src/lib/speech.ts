import { Capacitor, registerPlugin } from '@capacitor/core'
import type { Word } from '../data/course'

/** One guess of what was said: as iOS writes it, usually with kanji, and how that is read. */
export interface Heard {
  text: string
  reading: string
}
/** ios/App/App/SpeechCheck.swift */
interface SpeechCheck {
  ask(): Promise<{ ok: boolean }>
  hear(o: { wav: string; words: string[] }): Promise<{ heard: Heard[] }>
}
const native = registerPlugin<SpeechCheck>('SpeechCheck')

/** True in the iPhone app. Safari has no reliable recognition for installed web apps (WebKit bug 225298). */
export const canHear = Capacitor.isPluginAvailable('SpeechCheck')

/** One mora is too short to recognise, so those words are compared by ear. */
export const canJudge = (w: Word) => canHear && w.kana.length > 1

export const askToHear = () => native.ask().then((r) => r.ok, () => false)

export type Grade = { grade: 'clear' | 'close' | 'none' } | { grade: 'other'; text: string }

/** `hints` are the words of the row, never just the right one: that would make iOS hear it in anything. */
export async function hear(word: Word, hints: Word[], samples: Float32Array, rate: number): Promise<Grade> {
  return match(word, await guesses(hints, samples, rate))
}
export const guesses = (hints: Pick<Word, 'jp'>[], samples: Float32Array, rate: number) => native.hear({ wav: base64(wav(samples, rate)), words: hints.map((w) => w.jp) }).then((r) => r.heard)

const VOWELS: Record<string, string> = { あ: 'あかさたなはまやらわがざだばぱぁゃゎ', い: 'いきしちにひみりぎじぢびぴぃ', う: 'うくすつぬふむゆるぐずづぶぷぅゅ', え: 'えけせてねへめれげぜでべぺぇ', お: 'おこそとのほもよろをごぞどぼぽぉょ' }
const vowelOf = (c = '') => Object.keys(VOWELS).find((v) => VOWELS[v]!.includes(c) && c) ?? ''

/** Spells everything that sounds the same in one way: コーヒー, こおひい and "コーヒー。" all match. */
export function sounds(s: string): string {
  let out = ''
  for (const c of s.normalize('NFKC').replace(/[^\p{L}\p{N}ー]/gu, '')) {
    const h = c >= 'ァ' && c <= 'ヶ' ? String.fromCharCode(c.charCodeAt(0) - 96) : c
    const v = vowelOf(out.at(-1))
    out += v && (h === 'ー' || (v === 'お' && h === 'う') || (v === 'え' && h === 'い')) ? v : h
  }
  return out.replace(/を/g, 'お').replace(/づ/g, 'ず').replace(/ぢ/g, 'じ')
}

export function match(word: Word, heard: Heard[]): Grade {
  const want = sounds(word.kana)
  const right = (h: Heard) => [h.text, h.reading].some((x) => sounds(x) === want || sounds(x) === want + want) || sounds(h.text) === sounds(word.jp)
  // Further guesses are often other words of the row.
  const at = heard.slice(0, 2).findIndex(right)
  if (at >= 0) return { grade: at ? 'close' : 'clear' }
  return heard[0] ? { grade: 'other', text: heard[0].text } : { grade: 'none' }
}

/** 16-bit mono WAV, which every iOS version can read, unlike the format Safari records in. */
export function wav(samples: Float32Array, rate: number): Uint8Array {
  const out = new DataView(new ArrayBuffer(44 + samples.length * 2))
  const text = (at: number, s: string) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  out.setUint32(4, 36 + samples.length * 2, true)
  text(8, 'WAVEfmt ')
  out.setUint32(16, 16, true)
  out.setUint16(20, 1, true)
  out.setUint16(22, 1, true)
  out.setUint32(24, rate, true)
  out.setUint32(28, rate * 2, true)
  out.setUint16(32, 2, true)
  out.setUint16(34, 16, true)
  text(36, 'data')
  out.setUint32(40, samples.length * 2, true)
  samples.forEach((v, i) => out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true))
  return new Uint8Array(out.buffer)
}

function base64(bytes: Uint8Array) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(s)
}
