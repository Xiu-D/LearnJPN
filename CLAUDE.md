# 小狐狸日文

Teaches Japanese kana to Traditional Chinese readers, as an iPhone app (Capacitor shell in `ios/`) and as an installable web page, from the same code. React, TypeScript, Vite; no server. UI copy is Traditional Chinese (Taiwan).

## Commands

- `npm test`: logic, content rules and asset coverage. One file: `npx vitest run tests/stroke.test.ts`
- `npm run build && npm run e2e -- <folder>`: plays the built app in Chromium and saves screenshots. `ONLY=songs` runs one job; `ONLY=native` plays it against a stand-in for the iPhone shell.
- iPhone app: GitHub Actions (`.github/workflows/ios.yml`) builds an unsigned `.ipa` and runs `src/selftest.tsx` in a simulator. On a Mac: `npm run build && npx cap sync ios`, then open `ios/App/App.xcodeproj`.

## How it fits together

- `content/*.json` is the single source for kana, words and song scores. Both the app and the Python tools read it.
- `src/data/course.ts` turns content into units, one per row and script. A unit is `plain`, `voiced` (か with dots: が, or a circle: ぱ) or `blend` (きゃ: one kana, two letters). `src/lib/lesson.ts` turns a unit and stage, or the due cards, into a list of exercises; `src/ui/Session.tsx` plays that list and records answers.
- `src/lib/speech.ts` and `ios/App/App/SpeechCheck.swift` are the two halves of speech recognition. Everything else runs unchanged in Safari and in the app.
- `src/lib/keep.ts` must restore progress before `store.ts` loads, so `main.tsx` imports the rest of the app late.
- Generated, never edit by hand: `src/data/*.gen.json`, `src/fonts/*`, `public/audio/**`, `public/*.png`.

## After changing content

| Changed | Run |
|---|---|
| a word or kana | `python tools/build_audio.py words` (or `kana`), then fonts; a new letter also needs `tools/build_strokes.py` |
| a song | `python tools/build_audio.py songs`, then `python tools/check_songs.py`, then fonts |
| any visible text | `python tools/build_fonts.py <folder>`; each tool's docstring says where its input comes from |

Python packages: `tools/requirements.txt`; also needs ffmpeg.

## Rules worth knowing

- A word may use only kana taught in its row or earlier, and every word needs its own emoji. Tests enforce both.
- を and お, ぢ and じ, づ and ず sound the same: never offer both in a listening question.
- Split words with `kanaIn`, never letter by letter: きゃ is one kana, with one clip and one set of review cards.
- Speech is recognised only in the iPhone app; the web version compares by ear, because recognition is unreliable in home-screen web apps (WebKit bug 225298). Recognition makes mistakes, so it never blocks a lesson or grades a card.
- Recognition hints are all words of the row, never only the expected one.
- File names in `public/` stay plain ASCII: signing tools on Windows can fail on others.
- iOS audio: `audioSession` must go back to `playback` after recording, or sound comes from the earpiece.
- Songs must be original or public domain.
