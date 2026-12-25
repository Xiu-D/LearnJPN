import { useEffect, useMemo, useState } from 'react'
import { cue } from '../../lib/audio'
import { canRead, furigana, gaps, givenMarks, lineSpan, mark, parseLyrics, pieces, tokenize, type Line, type Token } from '../../lib/songs-lyrics'
import { MOST_TEXT, setNotes, useNotes } from '../../lib/songs-store'
import { shuffle } from '../../lib/lesson'
import { clock, type Track } from '../../lib/songs'
import { Icon, useSettling } from '../bits'
import { Bar, Nudge, Slow, SongMap, Status, VideoBox, useLoop, useVideo, type Playing } from './Player'
import { lookOf } from './Sleeve'

/** Practice line by line, with lyrics the learner brings. The app ships none: they are under copyright. */
export function Lyrics({ track, onBack }: { track: Track; onBack: () => void }) {
  const { text, marks } = useNotes(track.id)
  const lines = useMemo(() => parseLyrics(text), [text])
  const [editing, setEditing] = useState(false)
  if (!lines.length || editing) return <Paste track={track} text={text} onBack={() => (editing ? setEditing(false) : onBack())} onDone={() => setEditing(false)} />
  return <WithVideo key={text} track={track} lines={lines} marks={marks} onEdit={() => setEditing(true)} onBack={onBack} />
}

function Paste({ track, text, onBack, onDone }: { track: Track; text: string; onBack: () => void; onDone: () => void }) {
  const [draft, setDraft] = useState(text)
  const [sure, setSure] = useState(false)
  const settling = useSettling(sure)
  const [full, setFull] = useState(false)
  const lines = useMemo(() => parseLyrics(draft), [draft])
  const times = givenMarks(lines)
  const save = () => {
    // Marks belong to lines by position, so they survive corrections but not added or removed lines.
    const same = lines.length === parseLyrics(text).length
    const kept = setNotes(track.id, { text: draft, ...(times ? { marks: times } : same ? {} : { marks: [] }) })
    if (kept) onDone()
    else setFull(true)
  }
  return (
    <main className="sg-stage sg-paper" style={lookOf(track)}>
      <Bar track={track} title="逐句練習" onBack={onBack} />
      <div className="sg-scroll sg-paste">
        <h2>貼上這首歌的歌詞</h2>
        <p>
          歌詞有版權，所以 App 裡沒有附。把你自己手邊的歌詞貼在下面，就能逐句練習。
          <b>歌詞只存在這支手機，不會上傳，也不會放進進度備份。</b>
        </p>
        <textarea
          value={draft}
          maxLength={MOST_TEXT}
          onChange={(e) => (setDraft(e.target.value), setFull(false))}
          lang="ja"
          rows={7}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-label="歌詞"
          placeholder="一句一行，日文就好"
        />
        <p className="soft" aria-live="polite">
          {full
            ? '手機的空間不夠，歌詞沒有存起來。'
            : lines.length
              ? `讀到 ${lines.length} 句${lines.some((l) => l.zh) ? '，有中文翻譯' : ''}${times ? '，也有每句的時間，不用再標記' : ''}。`
              : '每句夾著中文翻譯，或帶時間的 LRC 歌詞也可以。'}
        </p>
        <button className="main" disabled={!lines.length} onClick={save}>
          {text ? '存起來' : '開始練習'}
        </button>
        {text &&
          (sure ? (
            <div className={`sg-two ${settling}`}>
              <button className="second" onClick={() => setSure(false)}>
                先不要
              </button>
              <button className="second danger" onClick={() => (setNotes(track.id, { text: '', marks: [] }), setDraft(''), setSure(false), onDone())}>
                確定刪掉
              </button>
            </div>
          ) : (
            <button className="quiet danger" onClick={() => setSure(true)}>
              刪掉這首的歌詞
            </button>
          ))}
      </div>
    </main>
  )
}

function WithVideo({ track, lines, marks, onEdit, onBack }: { track: Track; lines: Line[]; marks: number[]; onEdit: () => void; onBack: () => void }) {
  const playing = useVideo(track.video)
  const [tokens, setTokens] = useState<Token[][]>([])
  const [line, setLine] = useState(0)
  const [marking, setMarking] = useState(!marks.length)
  useEffect(() => {
    let mine = true
    void tokenize(lines).then((t) => mine && setTokens(t))
    return () => void (mine = false)
  }, [lines])
  return (
    <main className="sg-stage" style={lookOf(track)}>
      <Bar track={track} onBack={onBack}>
        <button className="sg-toggle" onClick={onEdit}>
          改歌詞
        </button>
      </Bar>
      <VideoBox track={track} playing={playing} />
      <SongMap playing={playing} dots={marks.map((time, i) => ({ key: `${i}`, time, on: marking ? i === marks.length - 1 : i === line }))} lit={false} />
      {marking ? (
        <Marking lines={lines} marks={marks} playing={playing} onMark={(m) => setNotes(track.id, { marks: m })} onDone={() => setMarking(false)} />
      ) : (
        <Practice key={tokens.length} lines={lines} tokens={tokens} marks={marks} playing={playing} at={line} setAt={setLine} onMark={() => setMarking(true)} />
      )}
    </main>
  )
}

/** One pass through the song: press as each line starts. */
function Marking({ lines, marks, playing, onMark, onDone }: { lines: Line[]; marks: number[]; playing: Playing; onMark: (m: number[]) => void; onDone: () => void }) {
  const [at, setAt] = useState(marks.length)
  const line = lines[at]
  // Not on every line: they can follow each other quickly.
  const settling = useSettling(!line)
  const press = () => {
    if (!playing.moving) return
    cue('tap')
    // People press a little after the line has begun.
    onMark(mark(marks.slice(0, at), at, Math.max(0, playing.video.current!.time() - 0.3)))
    setAt(at + 1)
  }
  const back = () => {
    if (!at) return
    playing.video.current?.seek(Math.max(0, (marks[at - 1] ?? 0) - 3))
    onMark(marks.slice(0, at - 1))
    setAt(at - 1)
  }
  return (
    <section className={`sg-deck ${settling}`}>
      <Status playing={playing} start="按影片的播放鍵，跟著標一遍。" trouble="影片能播了，才能標出每句的時間。">每句開頭按一下按鈕。</Status>
      <div className="sg-now" lang="ja">
        <small>{lines[at - 1]?.text ?? '　'}</small>
        <strong className="kana">{line?.text ?? '標完了'}</strong>
        <small>{lines[at + 1]?.text ?? '　'}</small>
      </div>
      {line ? (
        <button className="main sg-mark" disabled={!playing.moving} onClick={press}>
          唱到這句就按
        </button>
      ) : (
        <button className="main sg-mark" onClick={onDone}>
          開始逐句練習
        </button>
      )}
      <div className="sg-foot">
        <button className="sg-toggle" disabled={!at} onClick={back}>
          退一句
        </button>
        <span className="sg-count">
          <b>{at}</b> / {lines.length} 句
        </span>
        <button className="sg-toggle" disabled={!marks.length} onClick={onDone}>
          先練這些
        </button>
      </div>
    </section>
  )
}

const MODES = [
  ['read', '聽和讀'],
  ['fill', '填空'],
  ['order', '排順序'],
] as const
type Mode = (typeof MODES)[number][0]

function Practice({ lines, tokens, marks, playing, at, setAt, onMark }: { lines: Line[]; tokens: Token[][]; marks: number[]; playing: Playing; at: number; setAt: (n: number) => void; onMark: () => void }) {
  const [mode, setMode] = useState<Mode>('read')
  const [loop, setLoop] = useLoop(playing)
  const settling = useSettling(null)
  const n = Math.min(marks.length, lines.length)
  const now = tokens[at]
  const go = (i: number) => {
    setAt(i)
    if (loop) setLoop(lineSpan(marks, i))
  }
  const toggle = () => {
    if (loop) playing.video.current?.pause()
    setLoop(loop ? null : lineSpan(marks, at))
  }
  return (
    <section className={`sg-deck sg-practice ${settling}`}>
      <div className="sg-modes" role="group" aria-label="練習方式">
        {MODES.map(([id, name]) => (
          <button key={id} aria-pressed={id === mode} onClick={() => setMode(id)}>
            {name}
          </button>
        ))}
      </div>
      <div className="sg-work" lang="ja" key={`${mode}-${at}`}>
        {!now ? null : mode === 'read' ? <Read tokens={now} zh={lines[at]!.zh} first={!at} /> : mode === 'fill' ? <Fill tokens={now} others={tokens} /> : <Order tokens={now} />}
      </div>
      <Nudge playing={playing} on={loop !== null} />
      <div className="sg-foot sg-transport">
        <button className="round" aria-label="上一句" disabled={!at} onClick={() => go(at - 1)}>
          <Icon name="back" />
        </button>
        <button className="round sg-play" aria-label={loop ? '停止' : '反覆播放這一句'} disabled={!!playing.trouble} onClick={toggle}>
          <Icon name={loop ? 'pause' : 'play'} />
        </button>
        <button className="round" aria-label="下一句" disabled={at + 1 >= n} onClick={() => go(at + 1)}>
          <Icon name="next" />
        </button>
        <span className="sg-count">
          <b>{at + 1}</b> / {n}
          <time>{clock(marks[at] ?? 0)}</time>
        </span>
        {at + 1 === n && n < lines.length ? (
          <button className="sg-toggle" onClick={onMark}>
            接著標
          </button>
        ) : (
          <Slow playing={playing} />
        )}
      </div>
    </section>
  )
}

const Word = ({ token }: { token: Token }) => (
  <>
    {furigana(token).map((p, i) =>
      p.read ? (
        <ruby key={i}>
          {p.text}
          <rt>{p.read}</rt>
        </ruby>
      ) : (
        <span key={i}>{p.text}</span>
      ),
    )}
  </>
)

function Read({ tokens, zh, first }: { tokens: Token[]; zh?: string; first: boolean }) {
  return (
    <>
      <p className="sg-lyric kana">
        {tokens.map((t, i) => (
          <Word key={i} token={t} />
        ))}
      </p>
      {zh && <p lang="zh-Hant">{zh}</p>}
      {first && !canRead && !tokens.some((t) => t.read) && tokens.some((t) => /[\u3400-\u9fff]/.test(t.text)) && <p className="sg-hint" lang="zh-Hant">漢字的讀音在 iPhone App 裡會自動標上。</p>}
    </>
  )
}

/** Shows the line with holes. A wrong pick shakes and can be tried again: the line keeps playing meanwhile. */
function Fill({ tokens, others }: { tokens: Token[]; others: Token[][] }) {
  const task = useMemo(() => gaps(tokens, others, Math.random), [tokens, others])
  const [filled, setFilled] = useState(0)
  const [wrong, setWrong] = useState<string | null>(null)
  // The same word again, for the next gap, was the second tap of two. Another word may follow at once.
  const settling = useSettling(filled)
  if (!task) return <p className="sg-hint" lang="zh-Hant">這句太短，沒有字可以挖空。換下一句吧。</p>
  const open = task.hidden.slice(filled)
  const pick = (o: string) => {
    const i = open[0]
    if (i === undefined || (settling && filled && o === tokens[task.hidden[filled - 1]!]!.text)) return
    if (tokens[i]!.text !== o) {
      cue('wrong')
      return setWrong(o)
    }
    cue('right', filled + 1)
    setWrong(null)
    setFilled(filled + 1)
  }
  return (
    <>
      <p className="sg-lyric kana">
        {tokens.map((t, i) =>
          open.includes(i) ? (
            <span key={i} className={`sg-gap ${i === open[0] ? 'on' : ''}`} style={{ '--n': t.text.length } as React.CSSProperties} aria-label="空格" />
          ) : (
            <span key={i} className={task.hidden.includes(i) ? 'sg-right' : ''}>
              <Word token={t} />
            </span>
          ),
        )}
      </p>
      <div className="sg-picks kana">
        {task.options.map((o) => (
          <button key={o} data-key={o} className={wrong === o ? 'wrong' : ''} disabled={!open.length} onClick={() => pick(o)}>
            {o}
          </button>
        ))}
      </div>
    </>
  )
}

function Order({ tokens }: { tokens: Token[] }) {
  const { right, mixed } = useMemo(() => {
    const right = pieces(tokens)
    let mixed = shuffle(right, Math.random)
    for (let i = 0; i < 20 && new Set(right).size > 1 && mixed.join() === right.join(); i++) mixed = shuffle(right, Math.random)
    return { right, mixed }
  }, [tokens])
  const [slots, setSlots] = useState<number[]>([])
  const [wrong, setWrong] = useState<number | null>(null)
  if (right.length < 2) return <p className="sg-hint" lang="zh-Hant">這句只有一塊，不用排。換下一句吧。</p>
  const done = slots.length === right.length
  const put = (i: number) => {
    if (mixed[i] !== right[slots.length]) {
      cue('wrong')
      return setWrong(i)
    }
    setWrong(null)
    setSlots([...slots, i])
    cue(slots.length + 1 === right.length ? 'right' : 'tap')
  }
  return (
    <>
      <p className={`sg-lyric kana ${done ? 'sg-right' : ''}`} aria-live="polite">
        {slots.length ? slots.map((i) => mixed[i]).join('') : <span className="sg-hint" lang="zh-Hant">聽這句，照順序點。</span>}
      </p>
      <div className="sg-picks kana">
        {mixed.map((p, i) => (
          <button key={i} data-key={p} className={wrong === i ? 'wrong' : ''} disabled={slots.includes(i)} onClick={() => put(i)}>
            {p}
          </button>
        ))}
      </div>
    </>
  )
}
