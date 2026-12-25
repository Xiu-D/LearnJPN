// Prints everything the exam and everyday screens say, as the app itself works it out: node tools/spoken.mjs > list.json
import { createServer } from 'vite'

const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const { LEVELS, loadLevel, loadMock, loadNumbers, loadScenes, mocksOf } = await vite.ssrLoadModule('/src/lib/study/content.ts')
  const { clipsOf } = await vite.ssrLoadModule('/src/lib/study/spoken.ts')
  const clips = clipsOf({
    levels: await Promise.all(LEVELS.map(loadLevel)),
    mocks: await Promise.all(LEVELS.flatMap(mocksOf).map(loadMock)),
    scenes: await loadScenes('all'),
    numbers: await loadNumbers('all'),
  })
  process.stdout.write(JSON.stringify(clips))
} finally {
  await vite.close()
}
