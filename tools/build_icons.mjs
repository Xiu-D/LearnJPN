// Renders the app icons and the iPhone launch image from the Fox component: node tools/build_icons.mjs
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
const ios = 'ios/App/App/Assets.xcassets'
const blue = '#2f4bb0'
for (const [file, size, fill, back] of [
  ['public/apple-touch-icon.png', 180, 0.8, blue],
  ['public/icon-192.png', 192, 0.84, blue],
  ['public/icon-512.png', 512, 0.84, blue],
  ['public/icon-maskable.png', 512, 0.62, blue],
  [`${ios}/AppIcon.appiconset/AppIcon-512@2x.png`, 1024, 0.8, blue],
  [`${ios}/Splash.imageset/splash.png`, 1366, 0.1, '#ffffff'],
  [`${ios}/Splash.imageset/splash-dark.png`, 1366, 0.1, '#1b1a22'],
]) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>body{margin:0;height:100vh;display:grid;place-items:center;background:${back}}svg{width:${size * fill}px}</style>${svg}`)
  writeFileSync(file, await page.screenshot())
}
await browser.close()
await vite.close()
