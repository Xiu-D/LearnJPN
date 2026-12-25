import { useMemo } from 'react'
import { KANA, kanaIn } from '../../data/course'
import { say } from '../../lib/audio'
import { LEARN_SIZE, isKnown, kanaOfSong, letterNotes, missingLesson, type Track } from '../../lib/songs'
import { useStore } from '../../lib/store'
import { Icon, useSettling } from '../bits'
import type { Plan } from '../Session'
import { Bar } from './Player'
import { lookOf } from './Sleeve'

/** The song's words, with the kana already met lit up. */
export function Words({ track, start, onBack }: { track: Track; start: (p: Plan) => void; onBack: () => void }) {
  const { cards } = useStore()
  const all = useMemo(() => kanaOfSong(track), [track])
  const notes = useMemo(() => letterNotes(track), [track])
  const settling = useSettling(null)
  const missing = all.filter((c) => !isKnown(cards, c)).length
  const known = all.length - missing
  return (
    <main className="sg-stage sg-paper" style={lookOf(track)}>
      <Bar track={track} title="認字" onBack={onBack} />
      <div className={`sg-scroll ${settling}`}>
        <section className="sg-known">
          <p>
            {missing ? (
              <>
                這首歌用到 {all.length} 個假名，你學過 <b>{known}</b> 個，已經亮起來了。
              </>
            ) : (
              <>這首歌的 {all.length} 個假名，你全部學過了。</>
            )}
          </p>
          <progress max={all.length} value={known} aria-label="學過的假名" />
          {missing > 0 && (
            <button className="main" onClick={() => start({ title: `${track.title}的假名`, list: missingLesson(track, cards, Math.random) })}>
              先學{missing > LEARN_SIZE ? '其中' : '剩下的'} {Math.min(LEARN_SIZE, missing)} 個
            </button>
          )}
        </section>
        <ul className="sg-words">
          {track.words.map((w) => (
            <li key={w.kana}>
              <button onClick={() => void say(w.kana)} aria-label={`${w.kana}，${w.zh}，播放發音`}>
                <span className="sg-kana kana">
                  {kanaIn(w.kana).map((c, i) => (
                    <i key={i} className={!KANA.has(c) ? 'extra' : isKnown(cards, c) ? 'lit' : ''}>
                      {c}
                    </i>
                  ))}
                </span>
                <span className="sg-mean">
                  {w.pic && <span className="pic">{w.pic}</span>}
                  <span>
                    {w.zh}
                    {w.jp !== w.kana && <small className="kana">{w.jp}</small>}
                  </span>
                </span>
                <Icon name="sound" />
              </button>
              {(notes.has(w.kana) || w.note) && <p>{[notes.get(w.kana), w.note].filter(Boolean).join('')}</p>}
            </li>
          ))}
        </ul>
      </div>
    </main>
  )
}
