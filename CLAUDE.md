# 小狐狸日文

Teaches Japanese to Traditional Chinese readers, from kana to JLPT N4 and everyday talk, as an iPhone app (Capacitor shell in `ios/`) and as an installable web page, from the same code. React, TypeScript, Vite; no server. UI copy is Traditional Chinese (Taiwan).

## Commands

- `npm test`: logic, content rules and asset coverage. One file: `npx vitest run tests/stroke.test.ts`
- `npm run build && npm run e2e -- <folder>`: plays the built app in Chromium and saves screenshots. `ONLY=songs` runs one job; `ONLY=native` plays it against a stand-in for the iPhone shell.
- iPhone app: GitHub Actions (`.github/workflows/ios.yml`) builds an unsigned `.ipa` and runs `src/selftest.tsx` in a simulator. On a Mac: `npm run build && npx cap sync ios`, then open `ios/App/App.xcodeproj`.

## How it fits together

- `content/*.json` is the single source for kana, words and songs. Both the app and the Python tools read it.
- `src/data/course.ts` turns content into units, one per row and script. A unit is `plain`, `voiced` (か with dots: が, or a circle: ぱ) or `blend` (きゃ: one kana, two letters). `src/lib/lesson.ts` turns a unit and stage, or the due cards, into a list of exercises; `src/ui/Session.tsx` plays that list and records answers.
- 檢定 (exam) and 生活 (everyday) have their own content and code: `content/exam/plan.json` (24 units a level), `content/exam/<n5|n4>/` (words, kanji, grammar, practice, mock exams; files are found by the start of their name), `content/life/` (24 scenes, `numbers.json`). Shapes in `src/lib/study/types.ts`, loaded late by `study/content.ts`; exercises come from `study/exam.ts`, `mock.ts`, `life.ts`; screens in `src/ui/exam/`, `src/ui/life/`. Their progress is `State.study`; an exam under way is kept apart (`learnjpn-mock`).
- The dictionary (`study/dictionary.ts`, `src/ui/Dictionary.tsx`) looks through everything the app teaches, songs and kana words included, and merges what comes up twice: words with one reading and a shared meaning, unless their kanji differ (暑い is not 熱い). Stars (`State.stars`) go by the names in `study/content.ts` (`wordKey` and so on), the same wherever a thing comes up. The keys of review cards are others: they name the level.
- The daily reminder (`src/lib/remind.ts`) exists only in the iPhone app. It plans two weeks of single notifications, because each says how many questions are due, and plans them anew after every change. `RemindTest` in `tools/touch` lets iOS deliver a real one.
- Japanese in that content is written `{漢字|かな}`, `[ ]` marks the part being taught (`study/ruby.ts`). A clip is named after a hash of voice, reading and text (`sayId`), so changing either changes the file.
- `src/lib/speech.ts` and `ios/App/App/SpeechCheck.swift` are the two halves of speech recognition. Apart from that, the video player and kanji readings, everything runs unchanged in Safari and in the app.
- Songs: `content/tracks.json` holds the catalogue, `src/ui/songs/` the screens, `src/lib/songs.ts` what they ask. `src/lib/video.ts` plays the official video through YouTube's player: an iframe on the web, `ios/App/App/VideoPlayer.swift` in the app. `src/lib/songs-lyrics.ts` handles lyrics the learner pastes, with kanji readings from `ios/App/App/ReadingPlugin.swift`.
- Nobody has checked timings for the songs, so none are shipped: the learner's own taps are the timings. Taps and lyrics are kept apart from progress (`src/lib/songs-store.ts`) and are not in the backup file.
- `src/lib/keep.ts` must restore progress before `store.ts` loads, so `main.tsx` imports the rest of the app late.
- Generated, never edit by hand: `src/data/*.gen.json`, `src/fonts/*`, `public/audio/**`, `public/*.png`.

## After changing content

| Changed | Run |
|---|---|
| a word or kana | `tools/voicevox.sh <folder>` in another terminal, `python tools/build_voice.py`, `python tools/check_audio.py`, then fonts; a new letter also needs `tools/build_strokes.py` |
| a song in `tracks.json` | `node tools/check_videos.mjs` (needs YouTube; also runs in the simulator job), then as for a word |
| `content/exam`, `content/life` | `node tools/check_study.mjs [part of a file name]`, then `python tools/build_lines.py`, `python tools/check_lines.py` with the voice engine running (`build_lines.py --again <ids>` for clips it calls hoarse), then fonts |
| a sound effect | `python tools/build_sfx.py`, then `python tools/check_audio.py` |
| any visible text | `python tools/build_fonts.py <folder>`; each tool's docstring says where its input comes from |

Python packages: `tools/requirements.txt`; also needs ffmpeg.

## Rules worth knowing

- A word may use only kana taught in its row or earlier, and every word needs its own emoji. Tests enforce both.
- を and お, ぢ and じ, づ and ず sound the same: never offer both in a listening question.
- Split words with `kanaIn`, never letter by letter: きゃ is one kana, with one clip and one set of review cards.
- Speech is recognised only in the iPhone app; the web version compares by ear, because recognition is unreliable in home-screen web apps (WebKit bug 225298). Recognition makes mistakes, so it never blocks a lesson or grades a card.
- Recognition hints are all words of the row, never only the expected one.
- File names in `public/` stay plain ASCII: signing tools on Windows can fail on others.
- At a low pitch and before a silence the voice sinks into a creak that learners hear as phlegm, though a speech recogniser does not mind it. `tools/build_voice.py` therefore cuts every clip from running speech, a little higher than the voice's own middle; `tools/check_audio.py` measures hoarseness.
- The voices are VOICEVOX:WhiteCUL and, for the other person in dialogues, VOICEVOX:雀松朱司. Their terms require those credits wherever the clips are used: keep them in Settings and README.
- Japanese lines break between words (`study/phrases.ts`), because Safari has no `word-break: auto-phrase`. Never put `text-wrap: pretty` or `balance` on text with readings: Safari then breaks lines far too early. Chromium shows neither; Ubuntu's `webkit2gtk-driver` does.
- Boxes of settings are `Group` (`ui/bits.tsx`), never `fieldset` with `legend`: Safari lets the legend stick out of the box, Chromium does not.
- Handwriting (`lib/stroke.ts`) judges shape, direction and order. Place counts only among the strokes of one letter, so a letter may stand beside the model or be smaller or larger; a stroke that is right but misplaced gets a hint and no mistake.
- Where 繼續 is shown after an answer only a tap goes on, never a timer: a finger on its way to the button would touch the next question.
- Two taps in quick succession: the second must not act on what has just appeared, be it a page or the verdict (`useSettling`). The e2e job `hasty` tries both rules.
- Nothing may enlarge the page. Safari does so when two quick taps hit something that is no button, such as the card with the letter, and Capacitor then blocks the way back. The viewport tag prevents it; `tools/touch` tries it with real touches in the simulator.
- While the microphone is open nothing may be played: it would be taken for the learner.
- `matchLine` (`study/life.ts`) praises a spoken sentence only when no number, no negation and no other word was changed; a part left out is fine.
- An answer's effect is heard first and the word after it: call `cue` and `say` in the same tap and `src/lib/audio.ts` puts them in order.
- iOS audio: `audioSession` must go back to `playback` after recording, or sound comes from the earpiece.
- JLPT: there is no official word or grammar list, and nothing may be taken from past papers or official samples. Every question is our own; have someone who did not write a question answer it blind before it ships.
- A word is taught at one level only. Readings in braces are what the voice says: 何が is なに, 何で (why) is なん.
- **Copyright.** The repository is public. Never put audio, video, cover art or lyric lines (original, romanised or translated) of a song in it, and never download from YouTube. Allowed: title, artist, year, link to the official video, single words and two- or three-word phrases that occur in the song, and our own explanations. A test caps the length of entries.
- YouTube's rules for its player: visible, at least 200 by 200 px, nothing drawn over it, its controls and logo untouched, paused in the background.
- YouTube refuses cloud machines ("Sign in to confirm you're not a bot", reported as error 150), so CI can show that the player loads, never that a song plays. Check playback on a phone.
- YouTube ids: ship only official uploads found by search, with `source` saying where. Embedding can be switched off at any time, so every other step of a song must work without the video.
