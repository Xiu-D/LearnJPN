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
const face = (x, y, width) => renderToStaticMarkup(createElement(Fox, { face: true, mouth: 'a' })).replace('<svg ', `<svg x="${x}" y="${y}" width="${width}" height="${(width * 152) / 156}" `)
/** The fox in front of a gate at dusk, with the evening's first two lanterns. `scale` shrinks it for masks that cut the edges. */
const lantern = (x) => `<g transform="translate(${x} 41) scale(.52)"><path d="M20-10v20" stroke="#191734" stroke-width="3"/><circle cx="20" cy="28" r="34" fill="#ffc04a" opacity=".22"/><rect x="4" y="11" width="32" height="35" rx="14" fill="#ffc04a"/><ellipse cx="20" cy="29" rx="9.500" ry="12" fill="#fff0c9"/><path d="M11 7h18v5.500H11zM11 45h18v5.500H11z" fill="#191734"/></g>`
const icon = (scale) => `<svg viewBox="0 0 120 120" width="100%" height="100%">
  <defs><linearGradient id="dusk" x2="0" y2="1"><stop stop-color="#262d62"/><stop offset=".5" stop-color="#7a4f8c"/><stop offset="1" stop-color="#f0a072"/></linearGradient></defs>
  <path d="M0 0h120v120H0z" fill="url(#dusk)"/>
  <g transform="translate(60 60) scale(${scale}) translate(-60 -60)">
    <path d="M23 24h11l-7 180H11zM97 24H86l7 180h16z" fill="#e0523a"/>
    <path d="M10 39h100v9H10z" fill="#e0523a"/>
    <path d="M3 17q57 12 114 0l-5 14q-52 9-104 0z" fill="#e0523a"/>
    <path d="M0 7q60 14 120 0l-3 11q-57 12-114 0z" fill="#191734"/>
    ${lantern(6)}${lantern(93)}
    ${face(25, 45, 70)}
  </g>
</svg>`
const small = (back) => `<div style="height:100%;display:grid;place-items:center;background:${back}"><svg viewBox="0 0 156 152" width="12%">${face(0, 0, 156)}</svg></div>`
const browser = await chromium.launch()
const page = await browser.newPage()
const ios = 'ios/App/App/Assets.xcassets'
for (const [file, size, html] of [
  ['public/apple-touch-icon.png', 180, icon(1)],
  ['public/icon-192.png', 192, icon(1)],
  ['public/icon-512.png', 512, icon(1)],
  ['public/icon-maskable.png', 512, icon(0.74)],
  [`${ios}/AppIcon.appiconset/AppIcon-512@2x.png`, 1024, icon(1)],
  // The same colours as --bg in src/styles.css, so the app opens without a flash.
  [`${ios}/Splash.imageset/splash.png`, 1366, small('#edf4ef')],
  [`${ios}/Splash.imageset/splash-dark.png`, 1366, small('#121b2d')],
]) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>body{margin:0;height:100vh}svg{display:block}</style>${html}`)
  writeFileSync(file, await page.screenshot())
}
await browser.close()
await vite.close()
