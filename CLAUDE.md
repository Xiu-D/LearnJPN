# 小狐狸日文

Installable web app (PWA) for iPhone that teaches Japanese kana to Traditional Chinese readers. React, TypeScript, Vite; no server. UI copy is Traditional Chinese (Taiwan).

## Commands

- `npm test`: logic, content rules and asset coverage. One file: `npx vitest run tests/stroke.test.ts`
- `npm run build && npm run e2e -- <folder>`: plays the built app in Chromium and saves screenshots. `ONLY=songs` runs one job.

## How it fits together

- `content/*.json` is the single source for kana, words and song scores. Both the app and the Python tools read it.
- `src/data/course.ts` turns content into units (one per row and script). `src/lib/lesson.ts` turns a unit and stage, or the due cards, into a list of exercises; `src/ui/Session.tsx` plays that list and records answers.
- Generated, never edit by hand: `src/data/*.gen.json`, `src/fonts/*`, `public/audio/**`, `public/*.png`.

## After changing content

| Changed | Run |
|---|---|
| a word or kana | `python tools/build_audio.py words` (or `kana`), then fonts |
| a song | `python tools/build_audio.py songs`, then `python tools/check_songs.py`, then fonts |
| any visible text | `python tools/build_fonts.py <folder>`; each tool's docstring says where its input comes from |

Python packages: `tools/requirements.txt`; also needs ffmpeg.

## Rules worth knowing

- A word may use only kana taught in its row or earlier, and every word needs its own emoji. Tests enforce both.
- を and お sound the same: never offer both in a listening question.
- Recording is compared by ear, not scored: speech recognition is unreliable in home-screen web apps on iPhone (WebKit bug 225298).
- iOS audio: `audioSession` must go back to `playback` after recording, or sound comes from the earpiece.
- Songs must be original or public domain.
