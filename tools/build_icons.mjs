// Renders the app icons from the Daruma component: node tools/build_icons.mjs
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const { Daruma } = await vite.ssrLoadModule('/src/ui/Daruma.tsx')
const svg = renderToStaticMarkup(createElement(Daruma, { color: '#d63a24', stage: 2, mouth: 'a' }))
const browser = await chromium.launch()
const page = await browser.newPage()
for (const [file, size, fill] of [['apple-touch-icon', 180, 0.8], ['icon-192', 192, 0.84], ['icon-512', 512, 0.84], ['icon-maskable', 512, 0.62]]) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>body{margin:0;height:100vh;display:grid;place-items:center;background:#f7c325}svg{width:${size * fill}px}.d-shadow{opacity:.16}.d-line{fill:none;stroke:#9c2317;stroke-width:4;stroke-linecap:round}.d-open{fill:#9c2317}</style>${svg}`)
  writeFileSync(`public/${file}.png`, await page.screenshot())
}
await browser.close()
await vite.close()
