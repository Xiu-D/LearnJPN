// Renders the app icons from the Fox component: node tools/build_icons.mjs
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const { Fox } = await vite.ssrLoadModule('/src/ui/Fox.tsx')
const svg = renderToStaticMarkup(createElement(Fox, { face: true, mouth: 'a' }))
const browser = await chromium.launch()
const page = await browser.newPage()
for (const [file, size, fill] of [['apple-touch-icon', 180, 0.8], ['icon-192', 192, 0.84], ['icon-512', 512, 0.84], ['icon-maskable', 512, 0.62]]) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>body{margin:0;height:100vh;display:grid;place-items:center;background:#2f4bb0}svg{width:${size * fill}px}</style>${svg}`)
  writeFileSync(`public/${file}.png`, await page.screenshot())
}
await browser.close()
await vite.close()
