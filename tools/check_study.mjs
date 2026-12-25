// Checks content/exam and content/life against src/lib/study/types.ts: node tools/check_study.mjs [part of a file name]
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'

const POS = ['名', '動1', '動2', '動3', 'い形', 'な形', '副', '代', '數量', '疑問', '連體', '接續', '感', '接頭尾', '片語']
const KANA = /^[ぁ-ゖァ-ヺー]+$/
/** Outside braces: kana and punctuation only, so that everything has a reading. */
const LOOSE = /^[ぁ-ゖァ-ヺー、。？！「」『』・〜～…＿★　（）：\n♪―]*$/

export function checkStudy(root = '.', only = '') {
  const bad = []
  const read = (p) => {
    try {
      return JSON.parse(readFileSync(join(root, p), 'utf8'))
    } catch (e) {
      bad.push(`${p}: ${e.message}`)
      return null
    }
  }
  const list = (d) => (existsSync(join(root, d)) ? readdirSync(join(root, d)).filter((f) => f.endsWith('.json') && f !== 'plan.json').map((f) => `${d}/${f}`) : [])
  const say = (at, what) => bad.push(`${at}: ${what}`)
  const plain = (s) => s.replace(/\{([^|}]+)\|[^}]+\}/g, '$1').replace(/[[\]]/g, '')
  const kana = (s) => s.replace(/\{[^|}]+\|([^}]+)\}/g, '$1').replace(/[[\]]/g, '')
  const jp = (at, s, { mark, gap, empty } = {}) => {
    if (typeof s !== 'string' || (!s && !empty)) return say(at, 'Japanese text missing')
    for (const [, text, r] of s.matchAll(/\{([^|}]*)\|([^}]*)\}/g)) if (!text || !KANA.test(r)) say(at, `bad reading in {${text}|${r}}`)
    const rest = s.replace(/\{[^{}|]+\|[^{}|]+\}/g, '')
    if (!LOOSE.test(rest.replace(/[[\]]/g, ''))) say(at, `needs a reading, or is not Japanese punctuation: ${[...rest].filter((c) => !LOOSE.test(c) && !'[]'.includes(c)).join('')} in ${s}`)
    const marks = (s.match(/\[[^[\]]+\]/g) ?? []).length
    if ((s.match(/[[\]]/g) ?? []).length !== marks * 2 || marks > 1) say(at, `brackets do not match in ${s}`)
    if (mark && marks !== 1) say(at, `needs one [ ] in ${s}`)
    if (gap && (s.match(/＿/g) ?? []).length !== 1) say(at, `needs one ＿ in ${s}`)
  }
  const zh = (at, s, most = 200) => {
    if (typeof s !== 'string' || !s.trim()) return say(at, 'Chinese text missing')
    if (s.length > most) say(at, `${s.length} characters, more than ${most}: ${s.slice(0, 20)}`)
    if (/[这们说时会对国学习个为应该东车问]/.test(s.replace(/「[^」]*」/g, '')) && /[这们说时会对个为应东车问]/.test(s.replace(/「[^」]*」/g, ''))) say(at, `Simplified Chinese? ${s}`)
  }
  const pair = (at, e, o) => (Array.isArray(e) && e.length === 2 ? (jp(at, e[0], o), zh(at, e[1])) : say(at, 'needs [Japanese, Chinese]'))
  const pick = (at, q, n) => {
    if (!Array.isArray(q.options) || !n.includes(q.options.length)) return say(at, `needs ${n.join(' or ')} options`)
    q.options.forEach((o) => jp(at, o))
    if (new Set(q.options).size !== q.options.length) say(at, 'the same option twice')
    if (!Number.isInteger(q.answer) || !q.options[q.answer]) say(at, 'answer is not the index of an option')
    zh(at, q.why)
  }
  const ids = new Set()
  const id = (at, x) => (typeof x === 'string' && /^[a-z0-9-]+$/.test(x) ? ids.has(x) ? say(at, `id ${x} twice`) : ids.add(x) : say(at, `bad id ${x}`))
  const reading = (at, r) => {
    id(at, r.id), zh(at, r.title, 30)
    r.text?.length ? r.text.forEach((l, i) => pair(`${at} line ${i + 1}`, l)) : say(at, 'no text')
    r.qs?.length ? r.qs.forEach((q, i) => (jp(`${at} q${i + 1}`, q.q), pick(`${at} q${i + 1}`, q, [4]))) : say(at, 'no questions')
  }
  const lines = (at, ls) => ls.forEach((l, i) => ('abn'.includes(l.who) ? 0 : say(at, `who is ${l.who}`), jp(`${at} line ${i + 1}`, l.jp), zh(`${at} line ${i + 1}`, l.zh)))
  const listening = (at, l) => {
    id(at, l.id), zh(at, l.scene, 120)
    if (!['task', 'point', 'say', 'reply'].includes(l.kind)) say(at, `kind ${l.kind}`)
    lines(at, l.lines ?? [])
    if (l.kind !== 'say' && !l.lines?.length) say(at, 'no lines')
    jp(at, l.q, { empty: l.kind === 'say' || l.kind === 'reply' })
    pick(at, l, l.kind === 'say' || l.kind === 'reply' ? [3] : [4])
  }

  const plan = read('content/exam/plan.json')
  const words = new Map()
  for (const level of ['n5', 'n4']) {
    const units = new Set(plan[level].map((u) => u.id))
    for (const f of list(`content/exam/${level}`).filter((x) => x.includes(only) || x.includes('words'))) {
      const own = f.includes(only)
      const d = read(f)
      if (!d) continue
      const name = f.split('/').at(-1)
      if (name.startsWith('words') || name.startsWith('kanji'))
        for (const [u, all] of Object.entries(d.units ?? {})) {
          if (!units.has(u)) say(f, `no unit ${u}`)
          for (const w of all) {
            const at = `${f} ${u} ${w.jp ?? w.ch}`
            if (name.startsWith('words')) {
              const key = `${plain(w.jp ?? '')}|${kana(w.jp ?? '')}`
              if (words.has(key)) say(at, `also in ${words.get(key)}`)
              words.set(key, `${f} ${u}`)
              if (!own) continue
              jp(at, w.jp), zh(at, w.zh, 24), pair(at, w.ex, { mark: true })
              if (w.note !== undefined) zh(at, w.note, 80)
              if (!POS.includes(w.pos)) say(at, `pos ${w.pos}`)
              if (/^動|形$/.test(w.pos) && !/[うくぐすつぬぶむるい]$/.test(kana(w.jp)) && w.pos !== 'な形') say(at, 'give verbs and adjectives in dictionary form')
            } else {
              if ([...(w.ch ?? '')].length !== 1) say(at, 'one kanji')
              id(at, `${level}-k-${w.ch?.codePointAt(0).toString(16)}`)
              zh(at, w.zh, 24)
              if (![...(w.on ?? []), ...(w.kun ?? [])].length) say(at, 'no reading')
              if (w.on?.some((r) => !/^[ァ-ヺー]+$/.test(r)) || w.kun?.some((r) => !/^[ぁ-ゖ.]+$/.test(r))) say(at, 'on in katakana, kun in hiragana')
              if (!w.words?.length) say(at, 'no words')
              w.words?.forEach((e) => (pair(at, e), plain(e[0]).includes(w.ch) || say(at, `${e[0]} does not contain it`)))
              if (w.tip) zh(at, w.tip, 90)
            }
          }
        }
      else if (name.startsWith('grammar'))
        for (const p of d.points ?? []) {
          const at = `${f} ${p.id}`
          id(at, p.id), units.has(p.unit) || say(at, `no unit ${p.unit}`), zh(at, p.zh, 40), zh(at, p.explain, 180)
          if (!p.title || !p.form) say(at, 'title or form missing')
          if (p.watch) zh(at, p.watch, 140)
          if (!(p.ex?.length >= 3)) say(at, 'three examples')
          p.ex?.forEach((e) => pair(at, e, { mark: true }))
          if (!(p.quiz?.length >= 4)) say(at, 'four quiz questions')
          p.quiz?.forEach((q, i) => (jp(`${at} quiz ${i + 1}`, q.q, { gap: true }), pick(`${at} quiz ${i + 1}`, q, [4])))
          if (!(p.order?.length >= 2)) say(at, 'two sentences to order')
          p.order?.forEach((o) => (o.parts?.length >= 4 && o.parts.length <= 7 ? 0 : say(at, 'four to seven pieces'), o.parts?.forEach((x) => jp(at, x)), new Set(o.parts).size === o.parts?.length || say(at, 'the same piece twice'), zh(at, o.zh)))
        }
      else if (name.startsWith('practice')) {
        for (const r of [...(d.reading ?? []), ...(d.listening ?? [])]) if (!units.has(r.unit)) say(`${f} ${r.id}`, `no unit ${r.unit}`)
        d.reading?.forEach((r) => reading(`${f} ${r.id}`, r)), d.listening?.forEach((l) => listening(`${f} ${l.id}`, l))
      } else if (name.startsWith('mock')) {
        id(f, d.id)
        for (const s of d.sections ?? [])
          for (const p of s.parts) {
            const at = `${f} ${s.id} ${p.name}`
            jp(at, p.ask), zh(at, p.zh)
            const key = { pick: 'pick', star: 'pick', read: 'read', listen: 'listen' }[p.kind]
            if (!p[key]?.length) say(at, `no ${key}`)
            p.pick?.forEach((q, i) => (jp(`${at} ${i + 1}`, q.q), pick(`${at} ${i + 1}`, q, [4])))
            if (p.kind === 'star') p.pick?.forEach((q, i) => ((q.q.match(/＿/g) ?? []).length === 3 && q.q.split('★').length === 2) || say(`${at} ${i + 1}`, 'three ＿ and one ★'))
            p.read?.forEach((r) => reading(`${at} ${r.id}`, r)), p.listen?.forEach((l) => listening(`${at} ${l.id}`, l))
          }
      } else say(f, 'unknown file name')
    }
  }
  for (const f of list('content/life').filter((x) => x.includes(only))) {
    const d = read(f)
    if (!d) continue
    if (f.endsWith('/numbers.json')) {
      for (const s of d.sets) id(f, `num-${s.id}`), zh(f, s.title, 20), s.items.forEach((x) => (jp(`${f} ${s.id}`, x.jp), zh(`${f} ${s.id}`, x.zh), x.show || say(f, `${x.jp} has nothing to show`)))
      continue
    }
    id(f, `life-${d.id}`)
    if (!f.endsWith(`/${d.id}.json`)) say(f, 'file name is not the id')
    zh(f, d.title, 10), zh(f, d.goal, 40), jp(f, d.sign)
    if (!Number.isInteger(d.order) || !/^#[0-9a-f]{6}$/.test(d.color) || !['n5', 'n4'].includes(d.level) || !d.pic) say(f, 'order, color, level or pic')
    const need = (k, a, b) => (d[k]?.length >= a && d[k].length <= b ? 0 : say(f, `${k}: ${a} to ${b}, not ${d[k]?.length}`))
    need('words', 8, 14), need('phrases', 7, 12), need('talks', 2, 3), need('replies', 5, 8), need('signs', 4, 8), need('tips', 2, 4)
    d.words?.forEach((w) => (jp(`${f} ${w.jp}`, w.jp), zh(`${f} ${w.jp}`, w.zh, 24), w.pic || say(f, `${w.jp} has no pic`)))
    d.phrases?.forEach((p) => {
      const at = `${f} ${p.jp}`
      jp(at, p.jp, { mark: !!p.swap }), zh(at, p.zh), zh(at, p.when, 60)
      if (p.swap && !/\[[^\]]+\]/.test(p.zh)) say(at, 'the meaning needs [ ] too')
      p.swap?.forEach((e) => pair(at, e))
    })
    d.talks?.forEach((t, i) => (zh(f, t.title, 20), zh(f, t.place, 60), t.lines.length < 6 && say(f, `talk ${i + 1} is short`), lines(`${f} talk ${i + 1}`, t.lines)))
    d.replies?.forEach((r, i) => {
      const at = `${f} reply ${i + 1}`
      pair(at, r.hear)
      if (r.options.length !== 3 || r.options.filter((o) => o.ok).length !== 1) say(at, 'three options, one of them ok')
      r.options.forEach((o) => (jp(at, o.jp), zh(at, o.zh), zh(at, o.why)))
    })
    d.signs?.forEach((s) => (jp(`${f} sign`, s.jp), zh(`${f} sign`, s.zh), zh(`${f} sign`, s.where, 40)))
    d.tips?.forEach((t) => zh(`${f} tip`, t, 120))
  }
  return bad
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const bad = checkStudy('.', process.argv[2] ?? '')
  console.log(bad.slice(0, 60).join('\n') || 'All good')
  if (bad.length) console.log(`${bad.length} problems`), process.exit(1)
}
