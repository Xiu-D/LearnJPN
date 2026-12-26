// Plays the built app in a phone-sized browser: npm run build && npm run e2e [-- <folder for screenshots>]
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { preview } from 'vite'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const shots = process.argv[2]
if (shots) mkdirSync(shots, { recursive: true })
const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'))
const strokes = read('src/data/strokes.gen.json')
const kana = read('content/kana.json')
const idOf = Object.fromEntries(Object.entries(kana.kana).flatMap(([id, k]) => [[k.h, id], [k.k, id]]))
const EXTRA = Object.fromEntries(['っッ', 'ぁァ', 'ぃィ', 'ぅゥ', 'ぇェ', 'ぉォ'].flatMap((p, i) => [...p].map((c) => [c, ['q', 'xa', 'xi', 'xu', 'xe', 'xo'][i]])))
const clipId = (w) => w.match(/.[ゃゅょャュョ]?/gu).map((c) => idOf[c] ?? EXTRA[c] ?? 'long').join('-')
const words = Object.values(read('content/words.json')).flatMap((s) => Object.values(s).flat())
const { tracks } = read('content/tracks.json')

/**
 * Stands in for YouTube's IFrame API, which a test must not depend on: an advert of a second, then a song of four
 * minutes that shows only its clock. `window.yt` tells the test what the app asked for.
 */
const YOUTUBE = `
const yt = (window.yt ??= { asked: [], refuse: 0 })
window.YT = { Player: class {
  constructor(spot, o) {
    yt.asked.push(['open', o.videoId, o.playerVars.playsinline])
    Object.assign(this, { on: o.events, state: 5, t: 0, rate: 1, advert: 1000, was: performance.now() })
    this.el = document.createElement('iframe')
    this.el.srcdoc = '<body style="margin:0;height:100vh;display:grid;place-items:center;background:#223;color:#fff;font:600 28px system-ui">player'
    spot.replaceWith(this.el)
    this.timer = setInterval(() => this.tick(), 50)
    setTimeout(() => yt.refuse ? this.on.onError({ data: yt.refuse }) : this.on.onReady({ target: this }), 100)
    yt.player = this
  }
  tick() {
    const now = performance.now(), gone = now - this.was
    this.was = now
    if (this.state !== 1) return
    if (this.advert > 0) this.advert -= gone
    else this.t += (gone / 1000) * this.rate
    if (this.t >= 240) this.state = 0
  }
  playVideo() { yt.asked.push(['play']); if (!yt.blocked) this.state = 1 }
  pauseVideo() { yt.asked.push(['pause']); if (this.state === 1) this.state = 2 }
  seekTo(t) { yt.asked.push(['seek', Math.round(t * 10) / 10]); this.t = t; if (this.state === 0) this.state = 1 }
  setPlaybackRate(r) { yt.asked.push(['rate', r]); this.rate = r }
  getCurrentTime() { return this.t }
  getPlayerState() { return this.state }
  getPlaybackRate() { return this.rate }
  getDuration() { return this.state === 5 ? 0 : 240 }
  destroy() { clearInterval(this.timer); this.el.remove() }
} }
window.onYouTubeIframeAPIReady()`
/** Our own lines, not from any song. */
const LINES = `朝の海を見ている
早晨看著海
猫が静かに眠っている
貓靜靜地睡著
新しい町で友達を待つ
在新的城鎮等朋友
夏の雨はすぐに止む
夏天的雨很快就停`

// PORT lets several copies of the project be tested at once.
const port = Number(process.env.PORT ?? 4199)
const server = await preview({ preview: { port, strictPort: true }, logLevel: 'error' })
const url = `http://localhost:${port}/`
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] })
const problems = []
const check = (ok, what) => ok || problems.push(what)

async function open(name, options = {}, state, init, arg) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined, deviceScaleFactor: 1, permissions: ['microphone'], ...options })
  if (state) await ctx.addInitScript((s) => localStorage.getItem('learnjpn') ?? localStorage.setItem('learnjpn', s), JSON.stringify({ v: 1, hideInstall: true, ...state }))
  if (init) await ctx.addInitScript(init, arg)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && !m.location().url.startsWith('https://www.youtube.com/') && problems.push(`${name}: ${m.text()}`))
  page.setDefaultTimeout(8000)
  await page.goto(url)
  await page.evaluate(() => document.fonts.ready)
  // The mountain is large: wait until it has been painted.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 100))))
  const shot = async (n) => {
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    check(wide <= 0, `${name}/${n}: scrolls sideways by ${wide}px`)
    const cut = await page.evaluate(() => [...document.querySelectorAll('button:not(.sg-list *, .sg-scroll *, .sg-work *, .shelf *, .grid50 *, .hero *, .screen *, .sheet *, .find-body *, .lf-scroll *, .mk-scroll *, .ex-leaf *, .study .exercise:has(~ .verdict) *)')].filter((b) => { const r = b.getBoundingClientRect(); return r.width && (r.bottom > innerHeight + 1 || r.top < -1 || r.right > innerWidth + 1) && !b.classList.contains('gone') }).map((b) => b.textContent || b.ariaLabel))
    check(!cut.length, `${name}/${n}: off screen: ${cut}`)
    if (shots) await page.screenshot({ path: `${shots}/${name}-${n}.png` })
  }
  return { ctx, page, shot }
}

async function draw(page, p) {
  // Where the letter being written is on screen: the second one of きゃ is moved and smaller.
  const m = await page.locator('.pad .now').evaluate((g) => { const { a, d, e, f } = g.getScreenCTM(); return { a, d, e, f } })
  const at = (i) => [m.e + p[i] * m.a, m.f + p[i + 1] * m.d]
  await page.mouse.move(...at(0))
  await page.mouse.down()
  for (let i = 2; i < p.length; i += 4) await page.mouse.move(...at(i))
  await page.mouse.move(...at(p.length - 2))
  await page.mouse.up()
}

/** How the helpers below go on, and how they give an answer, the last tap of it. The job `hasty` does both in a hurry. */
const CALM = { go: (button) => button.click(), answer: (button) => button.click() }

/** Plays a lesson to its end; `wrongAt` answers that question wrongly once. */
async function play(page, shot, wrongAt = -1, hand = CALM) {
  const seen = new Set()
  let n = 0
  while (await page.locator('.exercise').count()) {
    const now = await page.locator('.exercise').getAttribute('data-ex')
    const step = await page.locator('progress').getAttribute('value')
    const ex = JSON.parse(now)
    const kind = `${ex.t}${ex.mode ?? ''}${ex.level ?? ''}${ex.recall ? 'recall' : ''}${ex.sound ? 'sound' : ''}${ex.t === 'write' && ex.ch.length > 1 ? 'two' : ''}`
    if (!seen.has(kind)) {
      seen.add(kind)
      await page.waitForTimeout(ex.t === 'meet' ? 2600 : ex.t === 'rule' ? 1500 : 250)
      await shot(kind)
    }
    const button = (t) => page.locator('.exercise').getByRole('button', { name: t, exact: true })
    const key = (k) => page.locator(`.panel [data-key="${k}"]:not([disabled])`).first()
    if (['meet', 'rule', 'word'].includes(ex.t)) await hand.go(button('繼續'))
    else if (ex.t === 'speak') {
      await page.beforeSpeak?.(ex)
      await page.locator('.exercise').getByRole('button', { name: /^(錄音|重錄)$/ }).click()
      await page.getByRole('button', { name: '停止' }).waitFor()
      await page.waitForTimeout(1300)
      await button('停止').click()
      await page.locator('.exercise').getByRole('button', { name: page.native ? '繼續' : '很像了' }).waitFor()
      if (page.native) await page.waitForTimeout(300), await shot(`said${ex.recall ? 'recall' : ''}`)
      await hand.go(button(page.native ? '繼續' : '很像了'))
    } else if (ex.t === 'karuta') {
      for (const c of ex.calls) await key(c).click()
      await hand.go(button('繼續'))
    } else {
      const wrong = n === wrongAt && ex.t === 'choice'
      if (ex.t === 'choice') await hand.answer(key(wrong ? ex.options.find((o) => o !== ex.answer) : ex.answer))
      if (ex.t === 'order') for (const [i, c] of ex.answer.entries()) await (i + 1 < ex.answer.length ? key(c).click() : hand.answer(key(c)))
      if (ex.t === 'write') {
        // Unlike a click, a stroke does not wait until the new page takes touches.
        await page.locator('.exercise:not(.settling)').waitFor()
        if (n === wrongAt) await draw(page, [...strokes[ex.ch[0]][0].p].reverse().flatMap((_, i, a) => (i % 2 ? [] : [a[i + 1], a[i]])))
        for (const [i, c] of [...ex.ch].entries()) {
          // The page slides over to the small letter.
          if (i) await page.waitForTimeout(420), await shot(`second${ex.level}`)
          for (const s of strokes[c]) await draw(page, s.p)
        }
        if (ex.ch.length > 1) await page.waitForTimeout(400), await shot(`both${ex.level}`)
      }
      await page.locator('.verdict').waitFor({ timeout: 4000 })
      const ok = await page.locator('.verdict-ok').count()
      check(wrong ? !ok : ok, `${now} judged ${ok ? 'right' : 'wrong'}`)
      if (wrong) await page.waitForTimeout(400), await shot('mistake')
      await hand.go(page.locator('.verdict .main'))
    }
    await page.waitForFunction((s) => document.querySelector('.finish') || document.querySelector('progress')?.getAttribute('value') !== s, step)
    if (++n > 60) throw new Error('lesson never ends')
  }
  await page.waitForTimeout(1500)
  return n
}

/** Answers a list of questions of the everyday area; the first one wrongly. */
async function rounds(page, shot, name, hand = CALM) {
  const seen = new Set()
  await page.locator('.exercise[data-step]').waitFor()
  for (let n = 0; await page.locator('.exercise[data-step]').count(); n++) {
    if (n > 60) throw new Error(`${name} never ends`)
    const ex = page.locator('.exercise')
    // The last one wrong: it comes again at once, and has to be heard again.
    if (name === 'replies' && !seen.has('last') && (await page.evaluate(() => document.querySelector('progress').value + 1 === document.querySelector('progress').max))) {
      seen.add('last')
      await ex.locator('.option').nth((await ex.getAttribute('data-answer')) === '0' ? 1 : 0).click()
      const now = await page.evaluate(() => window.sounds)
      await page.locator('.lf-foot .main').click()
      check(await page.waitForFunction((n) => window.sounds > n, now, { timeout: 3000 }).then(() => true, () => false), `${name}: the second try is silent`)
      continue
    }
    const [kind, answer, at] = await page.evaluate(() => [document.querySelector('.exercise').dataset.step, document.querySelector('.exercise').dataset.answer, document.querySelector('progress').value])
    if (!seen.has(kind)) seen.add(kind), await page.waitForTimeout(300), await shot(`${name}-${kind}`)
    if (kind === 'meet') await hand.go(ex.getByRole('button', { name: '記住了' }))
    else {
      if (kind === 'keys') {
        for (const d of answer) await ex.getByRole('button', { name: d, exact: true }).click()
        await hand.answer(ex.getByRole('button', { name: '就是這個價錢' }))
      } else await hand.answer(ex.locator('.option').nth(seen.has('asked') ? Number(answer) : answer === '0' ? 1 : 0))
      await page.locator(kind === 'keys' || seen.has('asked') ? '.lf-ok' : '.lf-no').waitFor()
      if (!seen.has('asked') || (kind === 'keys' && n === 0)) await page.waitForTimeout(300), await shot(`${name}-answered`)
      seen.add('asked')
      await hand.go(page.locator('.lf-foot .main'))
    }
    await page.waitForFunction((v) => document.querySelector('.finish') || document.querySelector('progress')?.value !== v, at)
  }
  await page.locator('.finish').waitFor()
  await page.waitForTimeout(500)
}

/** Answers the quiz of a song, the second question wrongly unless told not to. */
async function quiz(page, shot, name, wrong = true, hand = CALM) {
  const kinds = new Set()
  await page.locator('[data-q]').waitFor()
  for (let i = 0; await page.locator('[data-q]').count(); i++) {
    const at = await page.locator('.sg-count').innerText()
    const q = JSON.parse(await page.locator('[data-q]').getAttribute('data-q'))
    if (!kinds.has(q.t)) kinds.add(q.t), await page.waitForTimeout(150), await shot(`quiz-${q.t}`)
    const slip = wrong && i === 1 && q.t !== 'spell'
    if (q.t === 'spell') for (const [n, c] of q.answer.entries()) {
      const tile = page.locator(`.tiles [data-key="${c}"]:not([disabled])`).first()
      await (n + 1 < q.answer.length ? tile.click() : hand.answer(tile))
    }
    else await hand.answer(slip ? page.locator(`.option:not([data-key="${q.word}"])`).first() : page.locator(`.option[data-key="${q.word}"]`))
    await page.locator('.verdict').waitFor()
    check((await page.locator('.verdict-ok').count()) === (slip ? 0 : 1), `${name}: ${JSON.stringify(q)} judged ${slip ? 'right' : 'wrong'}`)
    if (slip) await page.waitForTimeout(400), await shot('quiz-mistake')
    await hand.go(page.locator('.verdict .main'))
    await page.waitForFunction((at) => document.querySelector('.sg-score') || document.querySelector('.sg-count')?.innerText !== at, at)
  }
}

/** Answers a list of the exam area; the first question with options wrongly. */
async function study(page, shot, name, wrong = true, hand = CALM) {
  const seen = new Set()
  let slip = wrong
  await page.locator('.exercise[data-ex]').waitFor()
  for (let n = 0; await page.locator('.exercise[data-ex]').count(); n++) {
    if (n > 90) throw new Error(`${name} never ends`)
    const [text, at] = await page.evaluate(() => [document.querySelector('.exercise').dataset.ex, document.querySelector('progress').value])
    const ex = JSON.parse(text)
    const kind = ex.t + (ex.ask ?? ex.item?.kind ?? '')
    if (!seen.has(kind)) seen.add(kind), await page.waitForTimeout(300), await shot(`${name}-${kind}`)
    const key = (k) => page.locator(`.exercise [data-key="${k}"]:not([disabled])`).first()
    const next = () => hand.go(page.locator('.exercise').getByRole('button', { name: '繼續', exact: true }))
    if (['meet', 'kanji', 'grammar'].includes(ex.t)) await next()
    else if (ex.t === 'pairs') {
      for (const i of ex.pairs.keys()) await key(`jp-${i}`).click(), await (i + 1 < ex.pairs.length ? key(`zh-${i}`).click() : hand.answer(key(`zh-${i}`)))
      await next()
    } else {
      if (ex.t === 'order') for (const i of ex.parts.keys()) {
        // Two pieces with the same text: either will do.
        await (i + 1 < ex.parts.length ? key(i).click() : hand.answer(key(i)))
      }
      else {
        const right = ex.t === 'reading' ? ex.text.qs[ex.at].answer : ex.t === 'listening' ? ex.item.answer : ex.answer
        await hand.answer(key(slip ? (right ? 0 : 1) : right))
      }
      await page.locator('.verdict').waitFor()
      const ok = await page.locator('.verdict-ok').count()
      const meant = ex.t === 'order' || !slip
      check(ok > 0 === meant, `${name}: ${text.slice(0, 200)} judged ${ok ? 'right' : 'wrong'}`)
      if (!seen.has(`${kind}!`)) seen.add(`${kind}!`), await page.waitForTimeout(350), await shot(`${name}-${kind}-${ok ? 'right' : 'wrong'}`)
      if (ex.t !== 'order') slip = false
      await hand.go(page.locator('.verdict .main'))
    }
    await page.waitForFunction((v) => document.querySelector('.finish') || document.querySelector('progress')?.value !== v, at)
  }
  await page.locator('.finish').waitFor()
  await page.waitForTimeout(600)
}

/**
 * Someone in a hurry, for the helpers above: 繼續 and answers are tapped twice, the second time without looking. These are
 * touches at a place on the screen, which, unlike a click on a locator, do not wait until there is something to tap. The
 * page's clock is set by hand between the two, so that a busy machine does not change what is tested.
 */
async function hurried(page, name) {
  await page.clock.install()
  const gaps = [0, 150, 350]
  /** Where 繼續 was last time, and what the second tap would have hit: the next page, or 繼續 itself. */
  let spot, aimed, waited, keys, turns = 0, answers = 0, pages = 0, buttons = 0, last = 0
  const look = () => page.evaluate(() => {
    const has = (s) => !!document.querySelector(s)
    const bar = document.querySelector('progress')
    const [at, of] = bar ? [bar.value + 1, bar.max] : (document.querySelector('.sg-count')?.textContent.split('/').map(Number) ?? [])
    return { at: has('.finish') ? 'end' : (at ?? 'gone'), of, told: has('.verdict, .lf-ok, .lf-no, .ex-paired'), begun: has('.exercise :is(.right, .wrong, .used, .option[aria-pressed=true])') }
  })
  const stop = async () => page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000)
  const settled = async () => {
    await page.clock.resume()
    await page.waitForTimeout(100)
    await page.waitForFunction(() => !document.querySelector('.settling'), null, { timeout: 3000 }).catch(() => check(false, `${name}: the page stays shut`))
    return look()
  }
  const twice = async (first, second, gap) => {
    await stop()
    await page.touchscreen.tap(...first)
    if (gap) await page.waitForTimeout(gap), await page.clock.runFor(gap)
    await page.touchscreen.tap(...second)
    return settled()
  }
  /** Its box, once it can be tapped and has stopped moving. */
  const box = async (button) => (await button.click({ trial: true }), await button.boundingBox())
  const middle = (b) => [b.x + b.width / 2, b.y + b.height / 2]
  const on = (b, [x, y]) => x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height
  return {
    async go(button) {
      const was = await look()
      const then = was.at === was.of ? 'end' : was.at + 1
      if (keys === 'answered') {
        keys = 'done'
        await page.keyboard.press('Enter')
        return check((await settled()).at === then, `${name}: 繼續 does not have the focus, or Enter has to wait`)
      }
      if (!waited && (await page.locator('.verdict-ok, .lf-ok').count())) {
        waited = true
        await page.waitForTimeout(3000)
        const { at, told } = await look()
        if (at !== was.at || !told) return check(false, `${name}: goes on by itself after a right answer`)
      }
      const b = await box(button)
      if (aimed && on(b, aimed)) buttons++
      aimed = undefined
      const place = middle(b)
      if (was.told) spot = place
      const gap = then === 'end' ? 150 : gaps[turns++ % 3]
      const now = await twice(place, place, gap)
      check(now.at === then && !now.told && !now.begun, `${name}: 繼續 tapped again after ${gap} ms: from ${JSON.stringify(was)} to ${JSON.stringify(now)}`)
      if (await page.evaluate((p) => !!document.elementFromPoint(...p)?.closest('button:enabled'), place)) now.at === 'end' ? last++ : pages++
    },
    async answer(button) {
      const b = await box(button)
      const was = await look()
      if (waited && !keys) {
        // Without a touch, and with the clock stopped: keys need not wait.
        keys = 'answered'
        await stop()
        await button.focus()
        return page.keyboard.press('Enter')
      }
      aimed = spot ?? middle(b)
      const gap = gaps[1 + (answers++ % 2)]
      const now = await twice(on(b, aimed) ? aimed : middle(b), aimed, gap)
      check(now.at === was.at && now.told, `${name}: an answer tapped again after ${gap} ms: from ${JSON.stringify(was)} to ${JSON.stringify(now)}`)
    },
    /** None of this says anything if there was nothing to hit; `end`: also where 繼續 was the last time. */
    done(end) {
      check(waited && keys === 'done' && pages && buttons && (last || !end), `${name}: not everything was tried: ${JSON.stringify({ waited, keys, pages, buttons, last })}`)
      console.log(`  ${name}: ${turns} pages, ${answers} answers; something was there for ${pages} and ${buttons} of the second taps, and ${last} on the last page`)
    },
  }
}

async function exam(name, level, options) {
  const { ctx, page, shot } = await open(name, options, { done: { 'h-a': 3 } })
  const button = (n) => page.getByRole('button', { name: n, exact: true })
  const done = () => page.evaluate(() => JSON.parse(localStorage.learnjpn).study)
  await button('檢定').click()
  await page.waitForTimeout(200)
  await shot('setup')
  await page.locator('input[name=level]').nth(level === 'n5' ? 0 : 1).check({ force: true })
  if (level === 'n4') await page.getByLabel('還沒決定').check()
  await button('翻開第一頁').click()
  await page.locator('.ex-open .main:not([disabled])').waitFor()
  await page.waitForTimeout(200)
  await shot('home')
  const unit = `${level}-01`
  const sheet = async () => {
    await page.locator(`[data-unit=${unit}]`).click()
    await page.locator('[data-step]').first().waitFor()
  }
  await sheet()
  await page.waitForTimeout(400)
  await shot('unit')
  const steps = await page.locator('[data-step]').evaluateAll((all) => all.map((b) => b.dataset.step))
  const kinds = new Set()
  for (const id of [...steps.slice(0, -1).filter((id) => !kinds.has(id.replace(/^.*\/|[-\d]+$/g, '')) && kinds.add(id.replace(/^.*\/|[-\d]+$/g, ''))), steps.at(-1)]) {
    await page.locator(`[data-step="${id}"]`).click()
    const kind = id.split('/')[1]
    await study(page, shot, kind, id !== steps.at(-1))
    await shot(`${kind}-closing`)
    await page.locator('.finish .panel button').last().click()
    if (id !== steps.at(-1)) await sheet()
  }
  const s = await done()
  check(steps.every((id) => id in s.done), `${name}: the check stamps the unit: ${steps.filter((id) => !(id in s.done))}`)
  await page.waitForTimeout(300)
  await shot('stamped')

  // A mock exam without the clock, all sections, two answers wrong.
  await page.locator('.mk-list button').first().click()
  await page.locator('.mk-front').waitFor()
  await shot('mock-cover')
  await page.getByRole('switch', { name: /計時/ }).uncheck()
  await button('開始作答').click()
  /** A forced click, as on the hidden radio buttons, does not wait until what has just come up takes touches. */
  const settled = () => page.waitForFunction(() => !document.querySelector('.settling'))
  const seen = new Set()
  let wrong = 2
  for (let n = 0; !(await page.locator('.mk-shares').count()); n++) {
    if (n > 200) throw new Error(`${name}: the mock exam never ends`)
    await page.locator('.mk-q, .mk-break').first().waitFor()
    await settled()
    if (await page.locator('.mk-break').count()) {
      await shot(`mock-break-${seen.size}`)
      await page.locator('.mk-break .main').click()
      await page.locator('.mk-q').first().waitFor()
      continue
    }
    const part = await page.locator('.mk-part b').first().textContent()
    const tag = `${await page.locator('.mk-top p').first().textContent().then((t) => t.slice(0, 2))}${part}`
    if (!seen.has(tag)) seen.add(tag), await page.waitForTimeout(250), await shot(`mock-${[...seen].length}`)
    for (const q of await page.locator('.mk-q').all()) {
      const right = Number(await q.getAttribute('data-answer'))
      await q.locator('input[type=radio]').nth(wrong-- > 0 ? (right ? 0 : 1) : right).check({ force: true })
      if ((await q.locator('.mk-lay').count()) && !seen.has('laid')) seen.add('laid'), await q.locator('.mk-lay').click(), await q.locator('.mk-pieces button').first().click(), await page.waitForTimeout(150), await shot('mock-laid'), await q.locator('.mk-pieces button').first().click(), await q.locator('.mk-lay').click(), await settled(), await q.locator('input[type=radio]').nth(right).check({ force: true })
    }
    const on = page.getByRole('button', { name: /^(下一頁|下一題)$/ })
    if (await on.count()) {
      const key = await page.locator('.mk-q').first().getAttribute('data-key')
      await on.click()
      await page.waitForFunction((k) => document.querySelector('.mk-q')?.dataset.key !== k, key)
      continue
    }
    if (await page.getByRole('button', { name: /^答案卡/ }).count()) {
      await page.getByRole('button', { name: /^答案卡/ }).click()
      await page.waitForTimeout(300)
      if (!seen.has('card')) seen.add('card'), await shot('mock-card')
    }
    await button('交卷').last().click()
    await page.waitForTimeout(200)
  }
  await page.waitForTimeout(500)
  await shot('mock-result')
  const points = (await done()).mocks[`${level}-mock-1`] ?? Object.values((await done()).mocks)[0]
  check(points?.last > 170 && points.last < 180, `${name}: mock result ${JSON.stringify(points)}`)

  await page.evaluate(() => {
    const s = JSON.parse(localStorage.learnjpn)
    for (const c of Object.values(s.study.cards)) c.due = 0
    localStorage.setItem('learnjpn', JSON.stringify(s))
  })
  await page.reload()
  await page.getByRole('button', { name: /^複習/ }).click()
  await page.waitForTimeout(200)
  await shot('review')
  await page.locator('.piles button', { hasText: '檢定' }).click()
  await study(page, shot, 'again')
  await ctx.close()
}

async function life(name, id, options) {
  const { ctx, page, shot } = await open(name, options, { done: { 'h-a': 3 } }, () => {
    window.sounds = 0
    const { start } = AudioBufferSourceNode.prototype
    AudioBufferSourceNode.prototype.start = function (...a) {
      window.sounds++
      return start.apply(this, a)
    }
  })
  const button = (n) => page.getByRole('button', { name: n, exact: true })
  await button('生活').click()
  await page.locator('[data-shop]').first().waitFor()
  await page.waitForTimeout(300)
  await shot('street')
  await page.locator(`[data-shop=${id}]`).click()
  await page.locator('[data-part=words]').waitFor()
  await shot('shop')
  for (const part of ['words', 'phrases', 'talk', 'replies', 'signs']) {
    await page.locator(`[data-part=${part}]`).click()
    if (part === 'phrases') {
      await page.waitForTimeout(200)
      await shot('phrase')
      while (await page.locator('.lf-phrase').count()) {
        if (await page.locator('.lf-swaps button').count()) await page.locator('.lf-swaps button').last().click()
        await page.locator('.lf-pager .main').click()
      }
    }
    if (part === 'talk') {
      await button('中文').click()
      await page.waitForTimeout(200)
      await shot('talk')
      for (let more = true; more; ) {
        await button('換你說').click()
        for (let first = true; ; ) {
          const end = page.getByRole('button', { name: /^(完成對話|演下一段)$/ })
          await page.getByRole('button', { name: /^(完成對話|演下一段|我說了|對方說話中，跳過)$/ }).waitFor()
          if (await end.count()) {
            more = (await end.textContent()) === '演下一段'
            await end.click()
            break
          }
          if (await button('我說了').count()) {
            if (first) {
              // The example must not be played into the open microphone.
              await button('錄音').click()
              await button('停止').waitFor()
              const now = await page.evaluate(() => window.sounds)
              await button('看日文').click()
              await page.waitForTimeout(500)
              check((await page.evaluate(() => window.sounds)) === now, `${name}: sound while recording`)
              await shot('act')
              await button('停止').click()
              await page.getByRole('button', { name: /^(我說了|繼續)$/ }).and(page.locator(':enabled')).click()
            } else await button('我說了').click()
            first = false
          } else await button('對方說話中，跳過').click({ timeout: 1000 }).catch(() => {})
          await page.waitForTimeout(60)
        }
      }
    } else await rounds(page, shot, part)
    await page.locator('.finish').waitFor()
    if (part === 'words' || part === 'signs') await shot(`${part}-closing`)
    await page.locator('.finish button').last().click()
    if (!(await page.locator('[data-part]').count())) await page.locator('[data-shop]').first().waitFor(), await page.locator(`[data-shop=${id}]`).click()
    await page.locator('[data-part=words]').waitFor()
  }
  const lit = await page.evaluate((id) => Object.keys(JSON.parse(localStorage.learnjpn).study.done).filter((k) => k.startsWith(`life-${id}/`)), id)
  check(lit.length === 7, `${name}: lamps ${lit}`)
  await button('回到街上').click()
  await page.locator('[data-shop=numbers]').click()
  await page.waitForTimeout(200)
  await shot('numbers')
  for (const game of ['mix', 'typed']) {
    await page.locator(`[data-game=${game}]`).click()
    await rounds(page, shot, game)
    await shot(`${game}-closing`)
    await button('換一種').click()
  }
  // The shop's words come back in the review tab.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.learnjpn)
    for (const c of Object.values(s.study.cards)) c.due = 0
    localStorage.setItem('learnjpn', JSON.stringify(s))
  })
  await page.reload()
  await page.getByRole('button', { name: /^複習/ }).click()
  await page.waitForTimeout(200)
  await shot('review')
  await page.locator('.piles button', { hasText: '生活' }).click()
  await rounds(page, shot, 'again')
  await ctx.close()
}

async function song(name, track, options) {
  const done = { 'h-a': 3, 'h-k': 3, 'h-s': 3, 'h-t': 3 }
  const cards = Object.fromEntries(kana.rows.slice(0, 4).flatMap((r) => r.kana.map((k) => [`${kana.kana[k].h}:read`, { box: 3, due: 99999 }])))
  const { ctx, page, shot } = await open(name, options, { done, cards })
  await page.route('https://www.youtube.com/iframe_api', (r) => r.fulfill({ contentType: 'text/javascript', body: YOUTUBE }))
  const button = (n, exact = true) => page.getByRole('button', { name: n, exact })
  const saved = () => page.evaluate((id) => ({ ...JSON.parse(localStorage.learnjpn).songs?.[id], ...JSON.parse(localStorage['learnjpn-songs'] ?? '{"songs":{}}').songs[id] }), track.id)
  const asked = (what) => page.evaluate((what) => window.yt.asked.filter((a) => a[0] === what), what)
  const step = (s) => page.locator(`[data-step=${s}]`).click()
  const back = () => button(`回到${track.title}`).click()
  const rest = (ms) => page.waitForTimeout(ms)
  await button('歌曲').click()
  await rest(150)
  await shot('list')
  await page.locator(`[data-song=${track.id}]`).click()
  await rest(150)
  await shot('home')

  // The title, piece by piece, then put together again.
  await step('title')
  await rest(200)
  await shot('title')
  for (let i = 1; i < track.parts.length; i++) await button('下一塊').click()
  await button('看重點').click()
  await rest(150)
  await shot('grammar')
  await button('把歌名拼回來').click()
  await rest(150)
  await shot('build')
  for (const c of await page.evaluate(() => [...document.querySelectorAll('.tiles .tile')].map((b) => b.dataset.key).join('\n')).then((all) => order(track, all.split('\n')))) await page.locator(`.tiles [data-key="${c}"]:not([disabled])`).first().click()
  await rest(300)
  await shot('built')
  await button('完成').click()
  check((await saved()).title === true, `${name}: title step saved`)

  // Which kana are known, and a lesson with the missing ones that comes back here.
  await step('words')
  await shot('words')
  await button(/^先學/, false).click()
  await page.locator('.exercise').first().waitFor()
  await button('離開').click()
  await page.locator('.sg-home').waitFor()

  // Catch words while the song plays. Taps during the advert must not count.
  await step('catch')
  await page.waitForFunction(() => window.yt?.player?.state === 5)
  await rest(300)
  await shot('ready')
  const card = (w) => page.locator(`.sg-card[data-key="${w[0]}"]`)
  await card(track.words[0]).click()
  await page.evaluate(() => (window.yt.player.state = 1))
  await rest(300)
  await card(track.words[0]).click()
  check(!(await page.locator('.sg-card.caught').count()), `${name}: a tap before the song starts does not count`)
  await page.waitForFunction(() => window.yt.player.t > 0.6)
  const clock = () => page.evaluate(() => window.yt.player.t)
  const when = []
  for (const [i, w] of track.words.slice(0, 8).entries()) {
    await page.evaluate((t) => (window.yt.player.t = t), 12 + i * 17)
    await rest(480)
    const before = await clock()
    await card(w).click()
    when.push([before, await clock()])
    if (i === 3) await rest(400), await shot('catch')
    // A finished hand makes room for the next one.
    if (i === 5) await rest(200)
  }
  await button('看結果').click()
  await rest(400)
  await shot('caught')
  const { taps, last, best } = await saved()
  check(last === 8 && best === 8 && Object.keys(taps).length === 8, `${name}: caught words saved: ${JSON.stringify({ taps, last, best })}`)
  check(track.words.slice(0, 8).every((w, i) => taps[w[0]] > when[i][0] - 0.4 && taps[w[0]] < when[i][1] + 0.3), `${name}: tap times: ${JSON.stringify({ taps, when })}`)
  // One word's moment plays from a little before the tap, again and again, and slower.
  await page.evaluate(() => (window.yt.asked.length = 0))
  await page.locator('.sg-line').nth(2).click()
  await button('放慢').click()
  await rest(9000)
  await shot('replay')
  const jumps = await asked('seek')
  const from = Math.round((taps[track.words[2][0]] - 2.2) * 10) / 10
  check(jumps.length >= 2 && jumps.every((j) => j[1] === from), `${name}: loops from ${from}: ${JSON.stringify(jumps)}`)
  check((await asked('rate')).at(-1)[1] === 0.75, `${name}: 0.75 speed`)
  await button(/^再聽一次/, false).click()
  await rest(300)
  check((await asked('rate')).at(-1)[1] === 1, `${name}: a new round is at full speed`)
  // Heard to its end, the song can be started once more.
  await page.waitForFunction(() => window.yt.player.t > 0.3)
  await page.evaluate(() => (window.yt.player.t = 239.7))
  await button(/^再聽一次/, false).waitFor()
  await button(/^再聽一次/, false).click()
  await rest(900)
  check(await page.locator('.sg-card').count(), `${name}: a new round after the song has ended`)
  await back()

  // The quiz, with one mistake.
  await step('quiz')
  await quiz(page, shot, name)
  await rest(1500)
  await shot('quiz-end')
  check((await saved()).quiz >= 90, `${name}: quiz saved`)
  await button('完成').click()

  // Line by line, with the learner's own lyrics.
  await step('lyrics')
  await shot('paste-empty')
  await page.getByLabel('歌詞').fill(LINES)
  await shot('paste')
  await button('開始練習').click()
  await page.waitForFunction(() => window.yt.player.state === 5)
  await page.evaluate(() => Object.assign(window.yt.player, { state: 1, advert: 0, t: 20 }))
  await rest(700)
  await shot('mark')
  for (let i = 0; i < 4; i++) await button('唱到這句就按').click(), await rest(700), await page.evaluate(() => (window.yt.player.t += 2.5)), await rest(450)
  await button('開始逐句練習').click()
  const { marks } = await saved()
  check(marks.length === 4 && marks.every((m, i) => m > (marks[i - 1] ?? 19)), `${name}: marks ${marks}`)
  await rest(200)
  await button('反覆播放這一句').click()
  await rest(900)
  await shot('line')
  await button('填空').click()
  await rest(200)
  await shot('fill')
  for (let i = 0; i < 6 && (await page.locator('.sg-gap').count()); i++) {
    const left = await page.locator('.sg-gap').count()
    for (const b of await page.locator('.sg-picks button').all()) if ((await page.locator('.sg-gap').count()) === left) await b.dblclick()
    check((await page.locator('.sg-gap').count()) === left - 1 && !(await page.locator('.sg-picks .wrong').count()), `${name}: a word tapped twice is also tried for the next gap`)
    await rest(500)
  }
  check(!(await page.locator('.sg-gap').count()), `${name}: gaps can be filled`)
  await button('下一句').click()
  await button('排順序').click()
  await rest(200)
  for (let i = 0; i < 40 && (await page.locator('.sg-picks button:not([disabled])').count()) > 1; i++) await page.locator('.sg-picks button:not([disabled])').nth(i % 3 % (await page.locator('.sg-picks button:not([disabled])').count())).click()
  await shot('order')
  await back()
  await rest(150)
  await shot('home-after')
  // iOS starts a video on the web only by a tap on the player itself.
  await step('replay')
  await page.waitForFunction(() => window.yt.player.state === 5)
  await page.evaluate(() => (window.yt.blocked = true))
  await page.locator('.sg-line').nth(1).click()
  await page.getByText('按一下影片的播放鍵').waitFor()
  await shot('nudge')
  await page.evaluate(() => Object.assign(window.yt.player, { state: 1, advert: 0, t: 0 }))
  await page.waitForFunction(() => window.yt.player.t > 20)
  await page.reload()
  check((await saved()).text === LINES, `${name}: lyrics stay on the phone`)
  await button('歌曲').click()
  await rest(150)
  await shot('list-after')
  await ctx.close()
}
/** The order in which mixed tiles spell the title. */
const order = (track, mixed) => {
  const find = (left, rest) => (!rest.length ? (left ? null : []) : rest.map((t, i) => (left.startsWith(t) ? ((r) => r && [t, ...r])(find(left.slice(t.length), rest.toSpliced(i, 1))) : null)).find(Boolean) ?? null)
  return find(track.parts.map((p) => p[0]).join(''), mixed) ?? find(track.read, mixed)
}
/** No connection, and a video that may not play here: the rest of the song must still work. */
async function noVideo() {
  const { ctx, page, shot } = await open('songs-novideo', { viewport: { width: 375, height: 553 } }, {})
  await page.route('https://www.youtube.com/iframe_api', (r) => r.abort())
  await page.getByRole('button', { name: '歌曲' }).click()
  await page.locator('[data-song=lemon]').click()
  await page.locator('[data-step=catch]').click()
  await page.getByText('影片沒有載入').waitFor()
  await shot('offline')
  await page.unroute('https://www.youtube.com/iframe_api')
  await page.route('https://www.youtube.com/iframe_api', (r) => r.fulfill({ contentType: 'text/javascript', body: YOUTUBE.replace('refuse: 0', 'refuse: 150') }))
  await page.getByRole('button', { name: '再試一次' }).click()
  await page.getByText('不讓這支影片在這裡播放').waitFor()
  await shot('refused')
  const link = page.getByRole('link', { name: '在 YouTube 打開' })
  check((await link.getAttribute('href')) === `https://www.youtube.com/watch?v=${tracks.find((t) => t.id === 'lemon').video}`, 'songs: link to YouTube')
  await page.evaluate(() => (window.yt.refuse = 0))
  await page.getByRole('button', { name: '再試一次' }).click()
  await page.waitForFunction(() => window.yt.player?.state === 5)
  await ctx.close()
}
/** ALL=1: a picture of every song's own page. */
async function allSongs() {
  for (const t of tracks) {
    const { ctx, page, shot } = await open('all', { viewport: { width: 375, height: 667 } }, {})
    await page.getByRole('button', { name: '歌曲' }).click()
    await page.locator(`[data-song=${t.id}]`).click()
    await page.waitForTimeout(150)
    await shot(t.id)
    await page.locator('[data-step=title]').click()
    await page.waitForTimeout(150)
    await shot(`${t.id}-title`)
    for (let i = 1; i < t.parts.length; i++) await page.getByRole('button', { name: '下一塊' }).click()
    await page.getByRole('button', { name: '看重點' }).click()
    await page.waitForTimeout(150)
    await shot(`${t.id}-grammar`)
    await page.getByRole('button', { name: '把歌名拼回來' }).click()
    await page.waitForTimeout(150)
    await shot(`${t.id}-build`)
    await ctx.close()
  }
}

const jobs = {
  async lessons() {
    const { ctx, page, shot } = await open('lesson')
    await shot('install')
    for (const [i, button] of ['開始認識', '開始手寫', '開始活用'].entries()) {
      await page.getByRole('button', { name: button }).click()
      const n = await play(page, shot, i === 0 ? 3 : i === 1 ? 1 : -1)
      await shot(`finish${i}`)
      console.log(`  ${button}: ${n} steps`)
      await page.getByRole('button', { name: '完成' }).click()
    }
    await page.reload()
    const s = await page.evaluate(() => JSON.parse(localStorage.learnjpn))
    check(s.done['h-a'] === 3, `stages saved: ${JSON.stringify(s.done)}`)
    check('あいうえお'.split('').every((c) => ['read', 'listen', 'write'].every((k) => s.cards[`${c}:${k}`])), 'cards saved for the whole row')
    check((await page.locator('.count b').textContent()) === '3', 'three lanterns lit')
    check(await page.locator('[data-unit=h-k]').isEnabled(), 'next row opened')
    check(await page.locator('[data-unit=h-s]').isDisabled(), 'later row stays closed')
    await shot('after')
    await ctx.close()
  },
  /** One row with dots and the longest one with small letters, on a small phone. */
  async rules() {
    const plain = Object.fromEntries(kana.rows.filter((r) => !r.kind).map((r) => [`h-${r.id}`, 3]))
    await Promise.all(['h-p', 'h-ky', 'h-hy', 'k-sh'].map(async (id) => {
      const { ctx, page, shot } = await open(id, { viewport: { width: 375, height: 553 } }, { openAll: true, done: plain })
      await page.locator(`[data-unit=${id}]`).click()
      await page.waitForTimeout(600)
      await shot('learn')
      for (const button of ['開始認識', '開始手寫', '開始活用']) {
        await page.getByRole('button', { name: button }).click()
        console.log(`  ${id} ${button}: ${await play(page, shot, button === '開始手寫' ? 4 : 5)} steps`)
        await page.getByRole('button', { name: '完成' }).click()
      }
      const s = await page.evaluate(() => JSON.parse(localStorage.learnjpn))
      const row = kana.rows.find((r) => `h-${r.id}` === id || `k-${r.id}` === id).kana.map((k) => kana.kana[k][id[0]])
      check(s.done[id] === 3 && row.every((c) => ['read', 'listen', 'write'].every((k) => s.cards[`${c}:${k}`])), `${id}: cards saved for the whole row`)
      await ctx.close()
    }))
  },
  async review() {
    const today = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5)
    const cards = {}
    kana.rows.slice(0, 5).forEach((r, i) => r.kana.forEach((id, j) => ['read', 'listen', 'write'].forEach((k, x) => (cards[`${kana.kana[id].h}:${k}`] = { box: Math.max(1, 5 - i - ((j + x) % 3)), due: today + (i % 2 ? 2 : 0) }))))
    const days = Object.fromEntries([12, 40, 0, 63, 28, 51, 17].map((n, i) => [today - 6 + i, n]))
    const { ctx, page, shot } = await open('review', {}, { cards, days, done: { 'h-a': 3, 'h-k': 3, 'h-s': 3, 'h-t': 2, 'h-n': 1 } })
    await shot('learn')
    await page.getByRole('button', { name: '五十音表' }).click()
    await shot('chart')
    await page.locator('.grid50 button').nth(5).click()
    await page.waitForTimeout(3000)
    await shot('detail')
    await page.getByRole('button', { name: '關閉' }).click()
    await page.getByRole('button', { name: /^複習/ }).click()
    await shot('review')
    await page.getByRole('button', { name: '先做 15 題' }).click()
    check((await play(page, shot)) === 15, 'review is 15 questions')
    await page.getByRole('button', { name: '完成' }).click()
    await ctx.close()
  },
  /** Nothing goes on by itself where 繼續 is shown, and a second tap never acts on what has just come up. */
  async hasty() {
    const quiet = async () => {}
    const cards = Object.fromEntries([...'あいうえお'].flatMap((c) => ['read', 'listen'].map((k) => [`${c}:${k}`, { box: 1, due: 0 }])))
    const players = {
      // Ends with cards, whose 繼續 is elsewhere; a review ends with a question.
      lesson: ['假名', ['開始認識'], (page, hand) => play(page, quiet, -1, hand)],
      review: ['複習', ['.due .main'], (page, hand) => play(page, quiet, -1, hand)],
      exam: ['檢定', ['[data-unit=n5-01]', '[data-step]'], (page, hand) => study(page, quiet, 'hasty', false, hand)],
      life: ['生活', ['[data-shop=konbini]', '[data-part=words]'], (page, hand) => rounds(page, quiet, 'hasty', hand)],
      song: ['歌曲', ['[data-song=lemon]', '[data-step=quiz]'], (page, hand) => quiz(page, quiet, 'hasty', false, hand)],
    }
    await Promise.all(Object.entries(players).map(async ([name, [tab, way, run]]) => {
      const { ctx, page } = await open(`hasty-${name}`, {}, { study: { level: 'n5' }, ...(name === 'review' ? { cards } : {}) })
      await page.locator('.tabs button', { hasText: tab }).click()
      for (const what of way) await (/^[.[]/.test(what) ? page.locator(what) : page.getByRole('button', { name: what })).first().click()
      const hand = await hurried(page, `hasty ${name}`)
      await run(page, hand).then(() => hand.done(name === 'review'), (e) => problems.push(`hasty ${name}: ${e.message.split('\n').slice(0, 6).join(' ')}`))
      check(await page.locator('.finish').count(), `hasty ${name}: the last page has been closed`)
      await ctx.close()
    }))
  },
  /** One shop's five parts, the numbers game, and the words again when they are due. */
  async life() {
    const [small, large] = [{ width: 375, height: 553 }, { width: 440, height: 880 }]
    await Promise.all([life('life', 'konbini', { viewport: small }), life('life-dark', 'doctor', { viewport: large, colorScheme: 'dark' })])
  },
  /** The stamp book: a plan, every kind of step, a stamp, a whole mock exam, and the cards when they are due. */
  async exam() {
    const [small, large] = [{ width: 375, height: 553 }, { width: 440, height: 880 }]
    await Promise.all([exam('exam', 'n5', { viewport: small }), exam('exam-dark', 'n4', { viewport: large, colorScheme: 'dark' })])
  },
  /** Every step of one song, with a stand-in for YouTube's player. */
  /** Finds words by every way of writing them, stars some on three kinds of page and practises only those. */
  async search() {
    const state = { done: { 'h-a': 1 }, study: { ruby: true } }
    await Promise.all([['search', {}], ['search-small', { viewport: { width: 320, height: 568 } }], ['search-dark', { colorScheme: 'dark' }]].map(async ([name, o]) => {
      const { ctx, page, shot } = await open(name, o, state)
      const heard = []
      page.on('request', (r) => r.url().includes('/audio/') && heard.push(r.url().split('/audio/')[1]))
      const saved = () => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('learnjpn')).stars))
      const find = page.getByRole('button', { name: '查單字' })
      for (const tab of ['檢定', '生活', '歌曲', '複習', '假名']) {
        await page.getByRole('button', { name: tab, exact: true }).click()
        await find.waitFor()
        await page.waitForTimeout(500)
        await shot(`tab-${['檢定', '生活', '歌曲', '複習', '假名'].indexOf(tab)}`)
      }
      await find.click()
      await page.getByText('想查什麼？').waitFor()
      await page.waitForTimeout(500)
      await shot('empty')
      const field = page.getByRole('searchbox')
      const row = page.locator('.find-rows li')
      // The second of two quick taps must not open what the first one brought.
      const spot = await page.getByRole('button', { name: '駅' }).boundingBox()
      for (let i = 0; i < 2; i++) await page.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2), await page.waitForTimeout(70)
      await row.first().waitFor()
      check(!(await page.locator('.sheet').count()), `${name}: two taps on a suggestion open a result`)
      await field.fill('謝謝')
      check((await row.first().innerText()).includes('ありがとう'), `${name}: 謝謝 finds ${await row.first().innerText()}`)
      for (const [typed, first] of [['家', '家'], ['taberu', '食べる'], ['學校', '学校'], ['コーヒー', 'コーヒー'], ['学校b', '学校'], ['食べました', '食べる'], ['kinyoubi', '金曜日'], ['学校に行きます', '学校']]) {
        await field.fill(typed)
        const text = await row.first().evaluate((li) => [...li.querySelectorAll('.jp')].map((x) => { const c = x.cloneNode(true); c.querySelectorAll('rt').forEach((rt) => rt.remove()); return c.textContent }).join())
        check(text.includes(first), `${name}: ${typed} finds ${text}`)
      }
      await shot('inside')
      await field.fill('食')
      await page.waitForTimeout(200)
      await shot('found')
      await field.fill('qqqq')
      await page.getByText('找不到「qqqq」').waitFor()
      await shot('none')
      await field.fill('人')
      await page.waitForTimeout(200)
      await shot('many')
      // One of each kind, starred in the list, on its page, and on the page of its kanji.
      for (const [typed, by] of [['学校', 'row'], ['てください', 'page'], ['ひまわり', 'row'], ['多少錢', 'phrase']]) {
        await field.fill(typed)
        if (by === 'row') await row.first().getByRole('button', { name: /^收藏/ }).click()
        else {
          await (by === 'phrase' ? row.filter({ hasText: '常用句' }) : row).first().getByRole('button').first().click()
          await page.locator('.sheet').waitFor()
          await page.waitForTimeout(700)
          await shot(by)
          heard.length = 0
          await page.locator('.sheet').getByRole('button', { name: /^播放/ }).first().click()
          await page.waitForTimeout(300)
          check(heard.length, `${name}: ${typed} is silent`)
          await page.locator('.sheet').getByRole('button', { name: /^收藏/ }).click()
          await page.getByRole('button', { name: '關閉' }).click()
          await page.waitForTimeout(600)
        }
      }
      await field.fill('学校')
      await row.filter({ hasText: '單字' }).first().getByRole('button').first().click()
      await page.waitForTimeout(700)
      await shot('word')
      await page.locator('.find-kanji button').first().click()
      await page.getByText('音讀').waitFor()
      await page.waitForTimeout(500)
      await shot('kanji')
      await page.locator('.sheet').getByRole('button', { name: /^收藏/ }).click()
      await page.getByRole('button', { name: /^回到/ }).click()
      await page.getByText('裡面的漢字').waitFor()
      await page.waitForTimeout(500)
      await page.getByRole('button', { name: '關閉' }).click()
      await page.waitForTimeout(600)
      const names = ['字|学', '文|', '詞|向日葵|ひまわり', '句|', '詞|学校|がっこう']
      const now = await saved()
      check(now.length === 5 && names.every((n) => now.some((k) => k.startsWith(n))), `${name}: stars ${now}`)
      await page.getByRole('button', { name: '清除' }).click()
      await page.getByRole('heading', { name: /^收藏/ }).waitFor()
      check((await row.count()) === 5 && (await row.first().innerText()).includes('漢字'), `${name}: the newest star is not first`)
      await page.waitForTimeout(300)
      await shot('stars')
      await page.getByRole('button', { name: '練習收藏' }).click()
      await study(page, shot, name)
      await page.waitForTimeout(400)
      await shot('done')
      const cards = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('learnjpn')).study.cards))
      check(cards.length > 2 && cards.every((c) => /学校|\|学:|\|文\|/.test(c)), `${name}: cards ${cards}`)
      await page.getByRole('button', { name: '再練一輪' }).click()
      await page.locator('.exercise[data-ex]').waitFor()
      await page.waitForTimeout(600)
      await page.getByRole('button', { name: '離開' }).click()
      await page.getByRole('heading', { name: /^收藏/ }).waitFor()
      await page.waitForTimeout(600)
      // Two quick taps give the star back, and never take the next one's.
      const mark = await row.first().getByRole('button', { name: /^收藏/ }).boundingBox()
      const starTap = () => page.mouse.click(mark.x + mark.width / 2, mark.y + mark.height / 2)
      await starTap(), await page.waitForTimeout(80), await starTap()
      check((await saved()).length === 5, `${name}: two taps on a star leave ${await saved()}`)
      await starTap()
      check((await saved()).length === 4 && (await row.count()) === 5, `${name}: a star cannot be taken away`)
      await field.fill('水')
      await field.fill('')
      check((await row.count()) === 4, `${name}: what lost its star is still listed`)
      await page.getByRole('button', { name: '返回' }).click()
      await page.locator('.mountain').waitFor()
      await ctx.close()
    }))
  },
  async songs() {
    const [small, normal, large] = [{ width: 375, height: 553 }, { width: 390, height: 664 }, { width: 440, height: 956 }]
    const runs = [
      ['songs', 'gurenge', { viewport: normal }],
      ['songs-dark', 'idol', { viewport: normal, colorScheme: 'dark' }],
      ['songs-small', 'bluebird', { viewport: small }],
      ['songs-small-dark', 'himawari', { viewport: small, colorScheme: 'dark' }],
      ['songs-large', 'unravel', { viewport: large }],
    ].map(([name, id, o]) => () => song(name, tracks.find((t) => t.id === id), o))
    // Two at a time: these screens are timed, and other jobs run beside them.
    while (runs.length) await Promise.all(runs.splice(0, 2).map((run) => run()))
    await noVideo()
    if (process.env.ALL) await allSongs()
  },
  /** The song screens in the iPhone app, with stand-ins for VideoPlayer.swift and ReadingPlugin.swift. */
  async nativeSongs() {
    const { ctx, page, shot } = await open('native-songs', {}, {}, () => {
      window.webkit = { messageHandlers: { bridge: {} } }
      const methods = (...m) => [...m.map((name) => ({ name, rtype: 'promise' })), { name: 'addListener' }, { name: 'removeListener' }]
      const app = (window.app = { orders: [], player: null, ears: new Map() })
      const tell = (news) => app.ears.forEach((f) => f(news))
      const READ = { 朝: 'あさ', 海: 'うみ', 見: 'み' }
      window.Capacitor = {
        PluginHeaders: [{ name: 'VideoPlayer', methods: methods('open', 'place', 'run', 'close') }, { name: 'Readings', methods: methods('split') }, { name: 'Preferences', methods: methods('get', 'set') }],
        async nativeCallback(plugin, method, o, f) {
          if (method === 'removeListener') return void app.ears.delete(o.callbackId)
          app.ears.set(`${app.ears.size}`, f)
          return `${app.ears.size - 1}`
        },
        async nativePromise(plugin, method, o) {
          if (plugin === 'Preferences') return method === 'get' ? { value: sessionStorage.getItem(o.key) } : sessionStorage.setItem(o.key, o.value)
          if (plugin === 'Readings') return { lines: o.lines.map((l) => [...l].map((text) => ({ text, read: READ[text] ?? '' }))) }
          app.orders.push([method, o])
          const shut = () => (clearInterval(app.player?.timer), app.player?.el.remove(), (app.player = null))
          if (method === 'close') shut()
          if (method === 'open') {
            shut()
            const el = document.documentElement.appendChild(document.createElement('div'))
            const p = (app.player = { el, turn: o.turn, state: 5, time: 0, rate: 1 })
            setTimeout(() => tell({ turn: o.turn, ready: true }), 100)
            // A late message of the player before this one.
            tell({ turn: o.turn - 1, error: 150 })
            p.timer = setInterval(() => {
              if (p.state === 1) p.time += 0.25 * p.rate
              tell({ turn: o.turn, state: p.state, time: p.time, rate: p.rate, length: 240 })
            }, 250)
          }
          if (method === 'open' || method === 'place') app.player.el.style = `position:fixed;left:${o.x}px;top:${o.y}px;width:${o.width}px;height:${o.height}px;background:#223;pointer-events:none`
          if (method === 'run' && app.player) {
            if (o.what === 'play') app.player.state = 1
            if (o.what === 'pause') app.player.state = 2
            if (o.what === 'seek') app.player.time = o.value
            if (o.what === 'rate') app.player.rate = o.value
          }
        },
      }
    })
    const last = () => page.evaluate(() => app.orders.at(-1))
    await page.getByRole('button', { name: '歌曲' }).click()
    await page.locator('[data-song=ao]').click()
    await page.locator('[data-step=catch]').click()
    await page.getByText('按影片的播放鍵').waitFor()
    const [open1] = await page.evaluate(() => app.orders.filter((o) => o[0] === 'open').map((o) => o[1]))
    const box = await page.locator('.sg-screen').boundingBox()
    check(['x', 'y', 'width', 'height'].every((k) => Math.abs(box[k] - open1[k]) < 1) && box.height >= 200, `native: player at ${JSON.stringify(open1)}, room at ${JSON.stringify(box)}`)
    await page.setViewportSize({ width: 430, height: 800 })
    await page.waitForTimeout(300)
    const wide = await page.locator('.sg-screen').boundingBox()
    check((await last())[0] === 'place' && Math.abs((await last())[1].width - wide.width) < 1, 'native: the player follows the layout')
    await page.evaluate(() => (app.player.state = 1))
    await page.waitForTimeout(1200)
    await page.locator('.sg-card').first().click()
    check(await page.locator('.sg-card.caught').count(), 'native: a word can be caught')
    await shot('catch')
    await page.getByRole('button', { name: '看結果' }).click()
    await page.locator('.sg-line').first().click()
    await page.getByRole('button', { name: '放慢' }).click()
    await page.waitForTimeout(500)
    check(await page.evaluate(() => app.player.state === 1 && app.player.rate === 0.75), 'native: replays slowly')
    await page.getByRole('button', { name: '回到青のすみか' }).click()
    check(await page.evaluate(() => app.player === null && app.ears.size === 0), 'native: nothing left of the player')
    await page.locator('[data-step=lyrics]').click()
    await page.getByLabel('歌詞').fill(`[00:10]${LINES.split('\n')[0]}\n[00:15]猫が眠る`)
    await page.getByRole('button', { name: '開始練習' }).click()
    await page.locator('.sg-lyric rt').first().waitFor()
    check((await page.locator('.sg-lyric rt').allInnerTexts()).join() === 'あさ,うみ,み', 'native: readings over kanji')
    await shot('line')
    const copy = await page.evaluate(() => sessionStorage['learnjpn-songs'] === localStorage['learnjpn-songs'])
    check(copy, 'native: lyrics are kept twice')
    await page.evaluate(() => app.ears.forEach((f) => f({ turn: app.player.turn, error: 5 })))
    await page.getByText('播放器出了問題').waitFor()
    check(await page.evaluate(() => app.player === null), 'native: a failed player does not cover the message')
    await ctx.close()
  },
  async offline() {
    const { ctx, page } = await open('offline', { serviceWorkers: 'allow' }, { done: { 'h-a': 1 } })
    await page.evaluate(() => navigator.serviceWorker.ready)
    await ctx.setOffline(true)
    await page.reload()
    await page.getByRole('button', { name: '開始手寫' }).waitFor({ timeout: 5000 })
    const missing = await page.evaluate(async (list) => (await Promise.all(list.map((p) => fetch(`audio/${p}`).then((r) => !r.ok, () => true).then((bad) => bad && p)))).filter(Boolean), [
      ...Object.keys(kana.kana).map((id) => `kana/${id}.mp3`),
      ...words.map((w) => `words/${clipId(w[0])}.mp3`),
    ])
    check(!missing.length, `not available offline: ${missing}`)
    await ctx.close()
  },
  /** The iPhone app, with a stand-in for its native half (ios/App/App/SpeechCheck.swift). */
  async native() {
    const names = Object.fromEntries(words.map((w) => [w[0], w[1]]))
    const { ctx, page, shot } = await open('native', {}, undefined, (names) => {
      const store = (key, value) => (value === undefined ? sessionStorage.getItem(key) : sessionStorage.setItem(key, value))
      window.webkit = { messageHandlers: { bridge: {} } }
      const methods = (...m) => m.map((name) => ({ name, rtype: 'promise' }))
      window.Capacitor = {
        PluginHeaders: [{ name: 'SpeechCheck', methods: methods('ask', 'hear') }, { name: 'Preferences', methods: methods('get', 'set') }, { name: 'Haptics', methods: methods('impact', 'notification') }],
        async nativePromise(plugin, method, o) {
          if (method === 'get') return { value: store(o.key) }
          if (method === 'set') return store(o.key, o.value)
          if (method === 'ask') return { ok: true }
          if (plugin === 'Haptics') return void (window.felt ??= []).push(o.style ?? o.type)
          window.takes = (window.takes ?? 0) + 1
          window.wavBytes = atob(o.wav).length
          const { word } = JSON.parse(document.querySelector('.exercise').dataset.ex)
          return { heard: window.wrong ? [{ text: '違う', reading: 'ちがう' }] : [{ text: names[word], reading: word }] }
        },
      }
    }, names)
    check(!(await page.locator('.install').count()), 'native: no home-screen card')
    // Web storage wiped by iOS: progress comes back from the native copy.
    await page.evaluate(() => sessionStorage.setItem('learnjpn', JSON.stringify({ v: 1, done: { 'h-a': 3, 'h-k': 2 } })))
    await page.evaluate(() => localStorage.clear())
    await page.reload()
    await page.getByRole('button', { name: '開始活用' }).waitFor()
    await page.evaluate(() => (window.wrong = true))
    await page.getByRole('button', { name: '開始活用' }).click()
    page.native = true
    const tried = page.locator('.exercise[data-ex*=recall]').waitFor({ timeout: 90000 }).then(async () => {})
    page.beforeSpeak = async (ex) => {
      if (await page.evaluate(() => window.takes)) return page.evaluate(() => (window.wrong = false))
      await page.locator('.exercise').getByRole('button', { name: '錄音' }).click()
      await page.waitForTimeout(1200)
      await page.locator('.exercise').getByRole('button', { name: '停止' }).click()
      await page.getByText('聽成「違う」').waitFor()
      await shot('misheard')
      await page.evaluate(() => (window.wrong = false))
    }
    const n = await play(page, shot)
    await tried
    console.log(`  native lesson: ${n} steps`)
    const s = await page.evaluate(() => ({ takes: window.takes, bytes: window.wavBytes, copy: sessionStorage.learnjpn === localStorage.learnjpn, felt: [...new Set(window.felt)] }))
    check(s.takes === 5 && s.bytes > 40000 && s.copy && ['LIGHT', 'MEDIUM', 'HEAVY', 'SUCCESS'].every((f) => s.felt.includes(f)), `native: ${JSON.stringify(s)}`)
    await ctx.close()
  },
  /** The daily reminder in the iPhone app: asked for only when switched on, refused, allowed, moved, tapped and switched off. */
  async remind() {
    const today = await browser.newPage().then(async (p) => { const d = await p.evaluate(() => Math.round(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()) / 864e5)); await p.close(); return d })
    const cards = { 'あ:read': { box: 1, due: today }, 'い:read': { box: 1, due: today }, 'う:read': { box: 2, due: today + 3 } }
    const { ctx, page, shot } = await open('remind', {}, { done: { 'h-a': 3 }, cards }, () => {
      window.webkit = { messageHandlers: { bridge: {} } }
      const methods = (...m) => [...m.map((name) => ({ name, rtype: 'promise' })), { name: 'addListener' }, { name: 'removeListener' }]
      const app = (window.app = { calls: [], ears: new Map(), waiting: new Map(), says: sessionStorage.says ?? 'prompt', answer: 'denied' })
      window.Capacitor = {
        PluginHeaders: [{ name: 'LocalNotifications', methods: methods('schedule', 'cancel', 'checkPermissions', 'requestPermissions', 'removeAllDeliveredNotifications') }, { name: 'Preferences', methods: methods('get', 'set') }],
        async nativeCallback(plugin, method, o, f) {
          if (method === 'removeListener') return void app.ears.delete(o.callbackId)
          app.ears.set(`${app.ears.size}`, f)
          return `${app.ears.size - 1}`
        },
        async nativePromise(plugin, method, o) {
          if (plugin === 'Preferences') return { value: null }
          app.calls.push(method)
          if (method === 'requestPermissions' && app.says === 'prompt') app.says = sessionStorage.says = app.answer
          if (/Permissions$/.test(method)) return { display: app.says }
          if (method === 'cancel') for (const n of o.notifications) app.waiting.delete(n.id)
          if (method === 'schedule') for (const n of o.notifications) app.waiting.set(n.id, { ...n, at: n.schedule.at.getTime() }), n.sound || (app.mute = true)
        },
      }
    })
    const waiting = () => page.evaluate(() => [...app.waiting.values()].sort((a, b) => a.at - b.at))
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('learnjpn')).remind)
    const flip = page.getByRole('switch', { name: /每天提醒我複習/ })
    await page.getByRole('button', { name: '複習' }).click()
    await flip.waitFor()
    await page.waitForTimeout(600)
    await shot('off')
    check(!(await page.evaluate(() => app.calls)).includes('requestPermissions'), 'remind: asks for permission unasked')
    await flip.click()
    await page.getByText('iPhone 沒有允許通知').waitFor()
    check(!(await flip.isChecked()) && !(await saved()) && !(await waiting()).length, 'remind: on although refused')
    await shot('refused')
    // Allowed in iOS's settings, then back in the app.
    await page.evaluate(() => ((app.says = sessionStorage.says = 'granted'), document.dispatchEvent(new Event('visibilitychange'))))
    await page.getByText('iPhone 沒有允許通知').waitFor({ state: 'hidden' })
    await flip.click()
    await page.getByLabel('提醒時間').waitFor()
    await page.waitForTimeout(2500)
    const at = (n) => new Date(n.at)
    let list = await waiting()
    check(!(await page.evaluate(() => app.mute)), 'remind: without a sound')
    check((await saved()) === '20:00' && list.length >= 13 && list.every((n) => at(n).getHours() === 20 && at(n).getMinutes() === 0), `remind: planned ${JSON.stringify(list.slice(0, 2))}`)
    check(list.at(-1).title === '今天有 3 題要複習' && list[0].title === '今天有 2 題要複習', `remind: says ${list[0].title}, later ${list.at(-1).title}`)
    await shot('on')
    // A time that is still to come today, unless it is almost midnight.
    await page.getByLabel('提醒時間').fill('23:58')
    await page.waitForTimeout(2500)
    list = await waiting()
    check(list.length === 14 && list.every((n) => at(n).getHours() === 23 && at(n).getMinutes() === 58), `remind: ${list.length} after moving`)
    // Leaving plans at once, and does not plan the same twice.
    const before = await page.evaluate(() => app.calls.filter((c) => c === 'schedule').length)
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    check((await page.evaluate(() => app.calls.filter((c) => c === 'schedule').length)) === before, 'remind: plans the same again')
    await page.getByRole('button', { name: '假名' }).click()
    await page.getByRole('button', { name: '設定' }).click()
    await flip.waitFor()
    await page.waitForTimeout(500)
    await shot('settings')
    // The learner taps the notification.
    const tap = () => page.evaluate(() => app.ears.forEach((f) => f({ actionId: 'tap', notification: { id: 1 } })))
    await tap()
    await page.getByRole('heading', { name: '複習', exact: true }).waitFor()
    await page.waitForTimeout(600)
    await page.getByRole('button', { name: '查單字' }).click()
    await page.getByRole('searchbox').waitFor()
    await tap()
    await page.getByRole('heading', { name: '複習', exact: true }).waitFor()
    await page.waitForTimeout(600)
    // In a round of starred words it changes nothing, and no more in a lesson.
    await page.getByRole('button', { name: '查單字' }).click()
    await page.getByRole('button', { name: '謝謝' }).click()
    await page.waitForTimeout(600)
    await page.locator('.find-rows .star').first().click()
    await page.getByRole('button', { name: '清除' }).click()
    await page.waitForTimeout(600)
    await page.getByRole('button', { name: '練習收藏' }).click()
    await page.locator('.exercise').waitFor()
    await tap()
    await page.waitForTimeout(600)
    check(await page.locator('.exercise').count(), 'remind: a tap ends the practice')
    await page.getByRole('button', { name: '離開' }).click()
    await page.waitForTimeout(600)
    await page.getByRole('button', { name: '返回' }).click()
    await page.waitForTimeout(600)
    await page.getByRole('button', { name: /^複習/ }).click()
    await page.getByRole('button', { name: '開始複習' }).click()
    await page.locator('.exercise').waitFor()
    await tap()
    await page.waitForTimeout(300)
    check(await page.locator('.exercise').count(), 'remind: a tap ends the lesson')
    await play(page, async () => {})
    await page.getByRole('button', { name: '完成' }).click()
    await flip.waitFor()
    await page.waitForTimeout(2500)
    list = await waiting()
    check(list.length === 13, `remind: ${list.length} left when today is done`)
    // Started again it keeps what was planned and asks nothing.
    await page.reload()
    await page.getByRole('button', { name: '複習' }).click()
    check(await flip.isChecked(), 'remind: forgotten')
    check(!(await page.evaluate(() => app.calls)).includes('requestPermissions'), 'remind: asks again')
    await page.waitForTimeout(600)
    await flip.click()
    await page.waitForTimeout(2500)
    check(!(await waiting()).length && (await saved()) === null, 'remind: still planned after switching off')
    await ctx.close()
  },
  async sizes() {
    const state = { openAll: true, done: { 'h-a': 3, 'k-a': 1 } }
    await Promise.all([['small', { viewport: { width: 375, height: 553 } }], ['large', { viewport: { width: 440, height: 880 }, colorScheme: 'dark' }]].map(async ([name, o]) => {
      const { ctx, page, shot } = await open(name, o, state)
      await page.locator('.mountain').waitFor()
      await page.waitForTimeout(300)
      await shot('learn')
      await page.locator('[data-unit=k-w]').click()
      await page.waitForTimeout(500)
      await page.getByRole('button', { name: '開始認識' }).click()
      await play(page, shot)
      await page.getByRole('button', { name: '完成' }).click()
      await page.getByRole('button', { name: '開始手寫' }).click()
      await page.waitForTimeout(300)
      await shot('write')
      await page.getByRole('button', { name: '離開' }).click()
      await page.getByRole('button', { name: '設定' }).click()
      await page.waitForTimeout(400)
      await shot('settings')
      await ctx.close()
    }))
  },
}
const only = process.env.ONLY?.split(',')
await Promise.all(Object.entries(jobs).filter(([n]) => !only || only.includes(n)).map(([n, f]) => f().then(() => console.log(`${n} done`), (e) => problems.push(`${n}: ${e.message.split('\n').slice(0, 6).join(' ')}`))))
await browser.close()
await server.close()
console.log(problems.length ? `\n${problems.length} problems\n- ${[...new Set(problems)].join('\n- ')}` : '\nAll good')
process.exit(problems.length ? 1 : 0)
