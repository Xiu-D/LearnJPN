// Asks YouTube whether every video in content/tracks.json exists, may play in other pages, and is the song it should be:
//   node tools/check_videos.mjs
// Uses oEmbed, which needs no key. Run it after changing a video id; videos also disappear by themselves.
import { readFileSync } from 'node:fs'

const { tracks } = JSON.parse(readFileSync(new URL('../content/tracks.json', import.meta.url), 'utf8'))
// Titles that YouTube shows in English only.
const ENGLISH = { bluebird: 'Blue Bird' }
const plain = (s) => s.normalize('NFKC').toLowerCase().replace(/\s/g, '')
let bad = 0
for (const t of tracks) {
  const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${t.video}`)}`)
  // 401: may not be embedded. 400 and 404: no such video.
  const v = r.ok ? await r.json() : null
  const ok = v && [t.title, ENGLISH[t.id] ?? t.title].some((s) => plain(v.title).includes(plain(s)))
  if (!ok) bad++
  console.log(ok ? 'ok ' : 'BAD', t.id, t.video, v ? `${v.title} | ${v.author_name}` : `HTTP ${r.status}`)
}
process.exit(bad ? 1 : 0)
