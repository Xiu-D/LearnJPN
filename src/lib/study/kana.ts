import { KANA } from '../../data/course'

/** Kana that lessons do not teach, and other ways of spelling those they do. */
const MORE: Record<string, string> = {
  si: 'し', ti: 'ち', tu: 'つ', hu: 'ふ', zi: 'じ', ji: 'じ', zu: 'ず', di: 'ぢ', du: 'づ', dzu: 'づ', wo: 'を', o: 'お',
  sya: 'しゃ', syu: 'しゅ', syo: 'しょ', tya: 'ちゃ', tyu: 'ちゅ', tyo: 'ちょ', cya: 'ちゃ', cyu: 'ちゅ', cyo: 'ちょ',
  zya: 'じゃ', zyu: 'じゅ', zyo: 'じょ', jya: 'じゃ', jyu: 'じゅ', jyo: 'じょ', ja: 'じゃ', ju: 'じゅ', jo: 'じょ',
  fa: 'ふぁ', fi: 'ふぃ', fe: 'ふぇ', fo: 'ふぉ', she: 'しぇ', che: 'ちぇ', je: 'じぇ', thi: 'てぃ', dhi: 'でぃ',
  va: '\u3094ぁ', vi: '\u3094ぃ', vu: '\u3094', ve: '\u3094ぇ', vo: '\u3094ぉ',
}
const LETTERS = new Map([...[...KANA.values()].filter((k) => k.script === 'h').map((k): [string, string] => [k.romaji, k.ch]), ...Object.entries(MORE)])
const LONG: Record<string, string> = { ā: 'aa', ī: 'ii', ū: 'uu', ē: 'ei', ō: 'ou', â: 'aa', î: 'ii', û: 'uu', ê: 'ei', ô: 'ou' }

/** Hiragana for what was typed in Latin letters; null when it is no Japanese. Letters at the end that do not make a kana yet are left out: "tabe" is typed by way of "tab". */
export function fromRomaji(typed: string): string | null {
  const s = typed.toLowerCase().replace(/[āīūēōâîûêô]/g, (c) => LONG[c]!).replace(/[\s'’]/g, (c) => (/\s/.test(c) ? '' : "'"))
  if (!/^[a-z'-]+$/.test(s)) return null
  let out = ''
  for (let i = 0; i < s.length; ) {
    const rest = s.slice(i)
    const kana = [3, 2, 1].map((n) => rest.slice(0, n)).find((x) => LETTERS.has(x))
    if (rest[0] === 'n' && !/^n([aiueo]|y[auo])/.test(rest)) {
      out += 'ん'
      // "onna" is おんな, "kinn" the way ん is typed on a keyboard.
      i += rest === 'nn' || /^n('|nn)/.test(rest) ? 2 : 1
    } else if (kana) {
      out += LETTERS.get(kana)
      i += kana.length
    } else if (rest[0] === '-' && out) {
      out += 'ー'
      i++
    } else if (/^m[bmp]/.test(rest)) {
      out += 'ん'
      i++
    } else if (/^([^aiueon'-])\1|^tch/.test(rest)) {
      out += 'っ'
      i++
    } else return /^[^aiueo'-]{1,2}$/.test(rest) && out ? out.replace(/っ$/, '') : null
  }
  return out
}

const VOWEL: [RegExp, RegExp][] = [
  [/[あかがさざただなはばぱまやらわゃぁ]/, /あ/],
  [/[いきぎしじちぢにひびぴみりぃ]/, /い/],
  [/[うくぐすずつづぬふぶぷむゆるゅぅ]/, /う/],
  [/[えけげせぜてでねへべぺめれぇ]/, /[えい]/],
  [/[おこごそぞとどのほぼぽもよろをょぉ]/, /[おう]/],
]
const LONG_AS = 'あいうえお'
/** ー written out: こーひー is こおひい, as it is typed in Latin letters. */
export function spread(kana: string): string {
  let out = ''
  for (const c of kana) out += c === 'ー' ? (LONG_AS[VOWEL.findIndex(([before]) => before.test(out.at(-1) ?? ''))] ?? '') : c
  return out
}

const SMALL = { ゃ: 'や', ゅ: 'ゆ', ょ: 'よ' } as Record<string, string>
/**
 * Without what the ear misses: long vowels, small っ, は said わ. "tokyo" then finds とうきょう. And without what Latin letters
 * leave open: "kinyoubi" can be きにょうび or きんようび, "paatii" ends in ち or てぃ.
 */
export function loosely(kana: string): string {
  const same = kana
    .replace(/は$/, 'わ')
    .replace(/[っー]/g, '')
    .replace(/を/g, 'お')
    .replace(/てぃ/g, 'ち')
    .replace(/でぃ|ぢ/g, 'じ')
    .replace(/づ/g, 'ず')
    .replace(/に([ゃゅょ])/g, (_, c: string) => `ん${SMALL[c]}`)
    .replace(/[なにぬねの]/g, (c) => `ん${LONG_AS['なにぬねの'.indexOf(c)]}`)
    .replace(/んん/g, 'ん')
  let out = ''
  for (const c of same) if (!VOWEL.some(([before, long]) => before.test(out.at(-1) ?? '') && long.test(c))) out += c
  return out
}
