import { expect, it } from 'vitest'
import { phrases } from '../src/lib/study/phrases'
import { pieces, plain } from '../src/lib/study/ruby'

const cut = (s: string) => phrases(pieces(s)).map((p) => (p.open ? '/' : '') + p.text).join('')

it('lets lines break between words only', () => {
  expect(cut('{両親|りょうしん}と{兄|あに}と{妹|いもうと}がいます。')).toBe('両親と/兄と/妹がいます。')
  expect(cut('ポイントカードはお{持|も}ちですか。')).toBe('ポイントカードは/お持ちですか。')
  expect(cut('{兄|あに}は{大学生|だいがくせい}で、{今|いま}{東京|とうきょう}にいます。')).toBe('兄は/大学生で、/今東京にいます。')
  expect(cut('{母|はは}は{花|はな}が{好|す}きです。')).toBe('母は/花が/好きです。')
  expect(cut('ここで{電車|でんしゃ}に{乗|の}り{換|か}えてください。')).toBe('ここで/電車に/乗り換えてください。')
})
it('keeps every character and mark', () => {
  const s = 'これ、[お{願|ねが}い]します。＿★コンビニへ'
  expect(phrases(pieces(s)).map((p) => p.text).join('')).toBe(plain(s))
  expect(phrases(pieces(s)).filter((p) => p.mark).map((p) => p.text).join('')).toBe('お願い')
})
