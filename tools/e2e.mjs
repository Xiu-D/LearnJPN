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
  page.on('console', (m) => m.type() === 'error' && problems.push(`${name}: ${m.text()}`))
  page.setDefaultTimeout(8000)
  await page.goto(url)
  await page.evaluate(() => document.fonts.ready)
  // The mountain is large: wait until it has been painted.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 100))))
  const shot = async (n) => {
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    check(wide <= 0, `${name}/${n}: scrolls sideways by ${wide}px`)
    const cut = await page.evaluate(() => [...document.querySelectorAll('button:not(.lyrics *, .shelf *, .grid50 *, .hero *, .screen *, .sheet *)')].filter((b) => { const r = b.getBoundingClientRect(); return r.width && (r.bottom > innerHeight + 1 || r.top < -1 || r.right > innerWidth + 1) && !b.classList.contains('gone') }).map((b) => b.textContent || b.ariaLabel))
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

/** Plays a lesson to its end; `wrongAt` answers that question wrongly once. */
async function play(page, shot, wrongAt = -1) {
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
    const press = (t) => page.locator('.exercise').getByRole('button', { name: t, exact: true }).click()
    const key = (k) => page.locator(`.panel [data-key="${k}"]:not([disabled])`).first().click()
    if (['song', 'meet', 'rule', 'word'].includes(ex.t)) await press('繼續')
    else if (ex.t === 'speak') {
      await page.beforeSpeak?.(ex)
      await page.locator('.exercise').getByRole('button', { name: /^(錄音|重錄)$/ }).click()
      await page.getByRole('button', { name: '停止' }).waitFor()
      await page.waitForTimeout(1300)
      await press('停止')
      await page.locator('.exercise').getByRole('button', { name: page.native ? '繼續' : '很像了' }).waitFor()
      if (page.native) await page.waitForTimeout(300), await shot(`said${ex.recall ? 'recall' : ''}`)
      await press(page.native ? '繼續' : '很像了')
    } else if (ex.t === 'karuta') {
      for (const c of ex.calls) await key(c)
      await press('繼續')
    } else {
      const wrong = n === wrongAt && ex.t === 'choice'
      if (ex.t === 'choice') await key(wrong ? ex.options.find((o) => o !== ex.answer) : ex.answer)
      if (ex.t === 'order') for (const c of ex.answer) await key(c)
      if (ex.t === 'write') {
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
      await page.locator('.verdict .main').click({ timeout: 900 }).catch(() => {})
    }
    await page.waitForFunction((s) => document.querySelector('.finish') || document.querySelector('progress')?.getAttribute('value') !== s, step)
    if (++n > 60) throw new Error('lesson never ends')
  }
  await page.waitForTimeout(1500)
  return n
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
    await page.getByRole('button', { name: '五十音' }).click()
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
  async songs() {
    const { ctx, page, shot } = await open('songs', {}, {})
    await page.getByRole('button', { name: '歌曲' }).click()
    await shot('list')
    for (const [i, name] of ['五十音之歌', '濁音之歌', '拗音之歌', '蝴蝶', '櫻花櫻花'].entries()) {
      await page.getByRole('button', { name: new RegExp(name) }).click()
      await page.locator('.lyrics .hit').first().waitFor({ timeout: 9000 })
      await page.waitForTimeout(700)
      await shot(`player${i}`)
      await page.getByRole('button', { name: '暫停' }).click()
      await page.getByRole('button', { name: '關閉' }).click()
    }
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
      ...Object.keys(read('content/songs.json')).flatMap((s) => [`songs/${s}-voice.mp3`, `songs/${s}-band.mp3`]),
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
  async sizes() {
    const state = { openAll: true, done: { 'h-a': 3, 'k-a': 1 } }
    await Promise.all([['small', { viewport: { width: 375, height: 553 } }], ['large', { viewport: { width: 440, height: 880 }, colorScheme: 'dark' }]].map(async ([name, o]) => {
      const { ctx, page, shot } = await open(name, o, state)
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
