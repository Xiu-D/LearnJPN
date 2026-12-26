import { useEffect, useRef, useState } from 'react'
import { cue, sayLine } from '../../lib/audio'
import type { StudyEx, StudyWord } from '../../lib/study/exam'
import { answerVoice } from '../../lib/study/mock'
import { grammarKey, kanjiKey, wordKey } from '../../lib/study/content'
import { plain, reading } from '../../lib/study/ruby'
import type { ExamKanji, GrammarPoint } from '../../lib/study/types'
import { Icon, StarButton, useSettling } from '../bits'
import { Hang, Panel } from '../exercises'
import { Burst } from '../shrine'
import { Jp, SayLine, Zh } from './Jp'

type Of<T extends StudyEx['t']> = Extract<StudyEx, { t: T }>
interface Props<T extends StudyEx['t']> {
  ex: Of<T>
  onAnswer: (ok: boolean, fair?: boolean) => void
  onNext: () => void
}

/** True once it turned out that nothing can be heard. */
const useSayOnce = (text: string | null) => {
  const [mute, setMute] = useState(false)
  useEffect(() => {
    if (text) void sayLine(text).then((ok) => ok || setMute(true))
  }, [text])
  return mute
}
/** After the answer: the question and what was chosen, right above the verdict, wherever the text had been scrolled to. */
const useKept = (done: boolean) => {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (done) box.current?.scrollIntoView({ block: 'end' })
  }, [done])
  return box
}
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
/** Lets a long word shrink to stay on one line; readings may be wider than the kanji below them. */
const fit = (jp: string, inKana = false) => ({ '--letters': inKana ? reading(jp).length : Math.max(plain(jp).length, reading(jp).length * 0.55) }) as React.CSSProperties
/** Waits for itself: after the last pair it comes up right under the finger. */
const Next = ({ onClick }: { onClick: () => void }) => (
  <button className={`main ${useSettling(null)}`} onClick={onClick}>
    繼續
  </button>
)

export const POS: Partial<Record<NonNullable<StudyWord['pos']>, string>> = { 名: '名詞', 動1: '第一類動詞', 動2: '第二類動詞', 動3: '第三類動詞', い形: 'い形容詞', な形: 'な形容詞', 副: '副詞', 代: '代名詞', 數量: '數量詞', 疑問: '疑問詞', 連體: '連體詞', 接續: '接續詞', 感: '感嘆詞', 接頭尾: '接頭、接尾詞' }

export function Meet({ ex, onNext }: Props<'meet'>) {
  const { jp, zh, pos, note, ex: example, pic } = ex.word
  useSayOnce(jp)
  return (
    <>
      <div className="stage">
        <Hang>
          <button className="card ex-word" aria-label={`再聽一次「${plain(jp)}」`} onClick={() => void sayLine(jp)}>
            {pic && <span className="pic">{pic}</span>}
            <strong className="ex-big" style={fit(jp)}>
              <Jp text={jp} ruby />
            </strong>
          </button>
        </Hang>
      </div>
      <Panel>
        <div className="fact">
          <span>
            <b className="mean">{zh}</b>
            {pos && POS[pos] && <small className="soft ex-pos">{POS[pos]}</small>}
          </span>
          <StarButton keys={[wordKey(jp)]} name={plain(jp)} />
          <SayLine text={jp} />
        </div>
        {note && (
          <p className="ex-note">
            <Zh text={note} />
          </p>
        )}
        {example && <Line jp={example[0]} zh={example[1]} />}
        <Next onClick={onNext} />
      </Panel>
    </>
  )
}

export const Line = ({ jp, zh, voice }: { jp: string; zh?: string; voice?: 'a' | 'b' }) => (
  <div className="ex-line">
    <p>
      <Jp text={jp} />
      {zh && <small>{zh}</small>}
    </p>
    <SayLine text={jp} voice={voice} />
  </div>
)

const ASK: Record<Of<'pick'>['ask'], string> = { mean: '是什麼意思？', heard: '聽到什麼？', yomi: '畫線的字怎麼唸？', hyoki: '畫線的字怎麼寫？', gap: '空格放哪一個？', form: '空格填哪一個？' }

export function Pick({ ex, onAnswer }: Props<'pick'>) {
  const [picked, setPicked] = useState<number | null>(null)
  const { ask, q } = ex
  const alone = /^\[[^\]]*\]$/.test(q)
  const inChinese = ask === 'mean' || ask === 'heard'
  const done = picked !== null
  const mute = useSayOnce(ask === 'heard' ? ex.sound : null)
  const pick = (i: number) => {
    if (done) return
    setPicked(i)
    if (ask !== 'heard' || i !== ex.answer) void sayLine(ex.sound)
    onAnswer(i === ex.answer, !mute)
  }
  return (
    <>
      <div className="stage">
        <Hang>
          <div className={`card card-ask ${done ? 'swing' : ''}`}>
            <h2 className="ask">{alone ? (ask === 'yomi' ? '怎麼唸？' : '日文怎麼寫？') : ASK[ask]}</h2>
            {ask === 'heard' && !done && !mute ? (
              <SayLine text={ex.sound} big />
            ) : inChinese || alone ? (
              <strong className="ex-big" style={fit(q, ask === 'hyoki' && !done)}>
                <Jp text={q} mark={false} hide={!done} spell={ask === 'hyoki' && !done} ruby={done || undefined} />
              </strong>
            ) : (
              <p className="ex-sentence">
                <Jp text={done && ex.full ? ex.full : q} hide={!done} spell={ask === 'hyoki' && !done} />
              </p>
            )}
            {mute && !done && <span className="soft">聲音沒有載入，這題先用看的。</span>}
            {ex.zh && <span className="soft">{ex.zh}</span>}
          </div>
        </Hang>
      </div>
      <Panel>
        <Options list={ex.options} jp={!inChinese} answer={ex.answer} picked={picked} onPick={pick} />
      </Panel>
    </>
  )
}

/** Two columns while every option is short, else one below the other. `blind`: options that are read aloud show only their number, and which one is being read. */
function Options({ list, jp, answer, picked, onPick, blind }: { list: string[]; jp: boolean; answer: number; picked: number | null; onPick: (i: number) => void; blind?: number }) {
  const letters = Math.max(...list.map((o) => (jp ? plain(o) : o).length))
  const long = letters > (jp ? 6 : 7)
  // {来|こ}られる and {来|き}られる are told apart by their readings alone.
  const twins = jp && new Set(list.map(plain)).size < list.length
  const hidden = blind !== undefined && picked === null
  return (
    <div className={`options ex-options ${hidden ? 'ex-three' : long || blind !== undefined ? 'ex-one' : ''}`} style={{ '--letters': letters } as React.CSSProperties}>
      {list.map((o, i) => (
        <button key={o} data-key={i} className={`option ${picked !== null && i === answer ? 'right' : picked === i ? 'wrong' : ''} ${blind === i ? 'ex-now' : ''}`} disabled={picked !== null} onClick={() => onPick(i)}>
          <span>
            {blind !== undefined && <b>{i + 1}</b>}
            {!hidden && (jp ? <Jp text={o} ruby={twins || undefined} /> : o)}
          </span>
          {picked === i && i === answer && <Burst />}
        </button>
      ))}
    </div>
  )
}

type Side = 'jp' | 'zh'
/** Five words and their meanings. */
export function Pairs({ ex, onNext, onTap, onPair }: Props<'pairs'> & { /** Every try; `counts` is false once this word was missed. */ onTap: (ok: boolean, counts: boolean) => void; /** The first try at each word. */ onPair: (i: number, ok: boolean) => void }) {
  const [right] = useState(() => ex.pairs.map((_, i) => i).sort((a, b) => ex.pairs[a]!.zh.localeCompare(ex.pairs[b]!.zh)))
  const [held, setHeld] = useState<{ side: Side; i: number } | null>(null)
  const [taken, setTaken] = useState<number[]>([])
  const [missed, setMissed] = useState<number[]>([])
  const [wrong, setWrong] = useState<Record<Side, number> | null>(null)
  const tap = (side: Side, i: number) => {
    setWrong(null)
    if (side === 'jp') void sayLine(ex.pairs[i]!.jp)
    if (!held || held.side === side) {
      cue('tap')
      return setHeld(held?.i === i ? null : { side, i })
    }
    const jp = side === 'jp' ? i : held.i
    const zh = side === 'zh' ? i : held.i
    const ok = jp === zh
    const first = !missed.includes(jp)
    onTap(ok, first)
    if (first) onPair(jp, ok)
    if (ok) setTaken([...taken, jp])
    else {
      setMissed([...missed, jp])
      setWrong({ jp, zh })
    }
    setHeld(null)
  }
  const over = taken.length === ex.pairs.length
  const column = (side: Side, list: number[]) => (
    <div>
      {list.map((i) => (
        <button key={i} data-key={`${side}-${i}`} className={`option ${taken.includes(i) ? 'ex-taken' : ''} ${wrong?.[side] === i ? 'wrong' : ''}`} aria-pressed={held?.side === side && held.i === i} disabled={taken.includes(i)} onClick={() => tap(side, i)}>
          {side === 'jp' ? <Jp text={ex.pairs[i]!.jp} /> : ex.pairs[i]!.zh}
        </button>
      ))}
    </div>
  )
  return (
    <>
      <div className="stage stage-low">
        <Hang>
          <div className="card card-ask">
            <h2 className="ask">{over ? (missed.length ? '都配好了' : '一次就全配對了') : '把字和意思配成一對'}</h2>
          </div>
        </Hang>
      </div>
      <Panel tall>
        {over ? (
          <ul className="ex-paired">
            {ex.pairs.map((p) => (
              <li key={p.jp}>
                <Jp text={p.jp} />
                <span>{p.zh}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="ex-pairs">
            {column('jp', ex.pairs.map((_, i) => i))}
            {column('zh', right)}
          </div>
        )}
        {over && <Next onClick={onNext} />}
      </Panel>
    </>
  )
}

/** Cards with much to read scroll on their own paper, and the button stays in place. */
const Leaf = ({ onNext, children }: { onNext: () => void; children: React.ReactNode }) => (
  <>
    <div className="ex-leaf">
      <div>{children}</div>
    </div>
    <div className="panel ex-foot">
      <Next onClick={onNext} />
    </div>
  </>
)

export function KanjiFacts({ kanji }: { kanji: ExamKanji }) {
  const { ch, zh, trad, on, kun, words, tip } = kanji
  const differs = trad && trad !== ch
  return (
    <>
      <div className="ex-kanji">
        <p>
          <strong className="kana" lang="ja">
            {ch}
          </strong>
          {differs && <small>日本</small>}
        </p>
        {differs && (
          <p className="soft">
            <strong lang="zh-Hant-TW">{trad}</strong>
            <small>台灣</small>
          </p>
        )}
        <h2>{zh}</h2>
        <StarButton keys={[kanjiKey(kanji)]} name={ch} />
      </div>
      <dl className="ex-readings">
        {on.length > 0 && (
          <div>
            <dt>音讀</dt>
            <dd className="kana" lang="ja">
              {on.join('、')}
            </dd>
          </div>
        )}
        {kun.length > 0 && (
          <div>
            <dt>訓讀</dt>
            <dd className="kana" lang="ja">
              {kun.map((k, i) => {
                const [body, tail] = k.split('.')
                return (
                  <span key={k}>
                    {i > 0 && '、'}
                    {body}
                    {tail && <i>{tail}</i>}
                  </span>
                )
              })}
            </dd>
          </div>
        )}
      </dl>
      {words.map(([jp, meaning]) => (
        <Line key={jp} jp={jp} zh={meaning} />
      ))}
      {tip && (
        <p className="ex-note">
          <Zh text={tip} />
        </p>
      )}
    </>
  )
}
export function KanjiCard({ ex, onNext }: Props<'kanji'>) {
  useSayOnce(ex.kanji.words[0]?.[0] ?? null)
  return (
    <Leaf onNext={onNext}>
      <KanjiFacts kanji={ex.kanji} />
    </Leaf>
  )
}

export function GrammarFacts({ point }: { point: GrammarPoint }) {
  const { title, zh, form, explain, watch, ex: examples } = point
  return (
    <>
      <div className="ex-title">
        <h2 className="ex-pattern">
          <Jp text={title} />
        </h2>
        <StarButton keys={[grammarKey(point)]} name={plain(title)} />
      </div>
      <p className="mean">{zh}</p>
      <p className="ex-form">
        <Zh text={form} />
      </p>
      <p>
        <Zh text={explain} />
      </p>
      {examples.map(([jp, meaning]) => (
        <Line key={jp} jp={jp} zh={meaning} />
      ))}
      {watch && (
        <p className="ex-note">
          <Zh text={watch} />
        </p>
      )}
    </>
  )
}
export const GrammarCard = ({ ex, onNext }: Props<'grammar'>) => (
  <Leaf onNext={onNext}>
    <GrammarFacts point={ex.point} />
  </Leaf>
)

export function Order({ ex, onAnswer }: Props<'order'>) {
  const [slots, setSlots] = useState<number[]>([])
  const [result, setResult] = useState<boolean | null>(null)
  const put = (i: number) => {
    if (result !== null || slots.includes(i)) return
    cue('tap')
    const next = [...slots, i]
    setSlots(next)
    if (next.length < ex.parts.length) return
    const ok = next.map((n) => ex.parts[n]).join('') === ex.parts.join('')
    setResult(ok)
    void sayLine(ex.parts.join(''))
    onAnswer(ok)
  }
  return (
    <>
      <div className="stage">
        <Hang>
          <div className={`card card-ask ${result === null ? '' : 'swing'}`}>
            <h2 className="ask">排成一句話</h2>
            <p className="ex-zh">{ex.zh}</p>
          </div>
        </Hang>
        <div className={`slots ex-slots ${result === null ? '' : result ? 'right' : 'wrong'}`} role="group" aria-label="你的句子">
          {slots.map((i) => (
            <button key={i} className="tile" disabled={result !== null} aria-label={`拿掉 ${plain(ex.parts[i]!)}`} onClick={() => setSlots(slots.filter((x) => x !== i))}>
              <Jp text={ex.parts[i]!} />
            </button>
          ))}
          {result === null && <span className="ex-slot">{slots.length ? '' : '從下面選第一塊'}</span>}
          {result && <Burst />}
        </div>
      </div>
      <Panel>
        <div className="tiles ex-tiles">
          {ex.tiles.map((i) => (
            <button key={i} data-key={i} className={`tile ${slots.includes(i) ? 'used' : ''}`} disabled={slots.includes(i) || result !== null} onClick={() => put(i)}>
              <Jp text={ex.parts[i]!} />
            </button>
          ))}
        </div>
      </Panel>
    </>
  )
}

export function Text({ ex, onAnswer }: Props<'reading'>) {
  const { text, at, last } = ex
  const q = text.qs[at]!
  const [picked, setPicked] = useState<number | null>(null)
  const box = useKept(picked !== null)
  const pick = (i: number) => {
    if (picked !== null) return
    setPicked(i)
    onAnswer(i === q.answer)
  }
  return (
    <>
      <div className="ex-leaf ex-text">
        <div>
          <h2>{text.title}</h2>
          {text.text.map(([jp, zh], i) =>
            // The translation answers the questions, so it waits for the last one.
            picked !== null && last ? (
              <Line key={i} jp={jp} zh={zh} />
            ) : (
              <p key={i}>
                <Jp text={jp} />
              </p>
            ),
          )}
        </div>
      </div>
      <div className="panel ex-question" ref={box}>
        <h3>
          {text.qs.length > 1 && (
            <small className="soft">
              第 {at + 1} 題，共 {text.qs.length} 題
            </small>
          )}
          <Jp text={q.q} />
          {picked !== null && q.zh && <small className="soft">{q.zh}</small>}
        </h3>
        <Options list={q.options} jp answer={q.answer} picked={picked} onPick={pick} />
      </div>
    </>
  )
}

const LISTEN = { task: '先聽問題，再聽接下來做什麼', point: '先聽問題，再抓住重點', say: '這時候怎麼說？', reply: '怎麼回答？' }
/** Longest a line is waited for, should its sound never report its end. */
const LONGEST = 20000

/** As in the exam: only the situation is known, and what is said stays hidden until the answer. */
export function Listen({ ex, onAnswer }: Props<'listening'>) {
  const { item } = ex
  /** For these the options are heard, not read. */
  const aloud = item.kind === 'say' || item.kind === 'reply'
  const answers = answerVoice(item)
  const question = item.q ? [{ jp: item.q, voice: 'a' as const }] : []
  const heard = [...(aloud ? [] : question), ...item.lines.map((l) => ({ jp: l.jp, voice: l.who === 'b' ? ('b' as const) : ('a' as const) })), ...question, ...(aloud ? item.options : []).map((jp) => ({ jp, voice: answers }))]
  const options = heard.length - item.options.length
  const [now, setNow] = useState<number | null>(null)
  const [mute, setMute] = useState(false)
  const [picked, setPicked] = useState<number | null>(null)
  const job = useRef(0)
  const play = async () => {
    const mine = ++job.current
    const began = performance.now()
    let pauses = 0
    for (let i = 0; i < heard.length; i++) {
      setNow(i)
      await Promise.race([sayLine(heard[i]!.jp, heard[i]!.voice), wait(LONGEST)])
      if (mine !== job.current) return
      const pause = aloud && i >= options - 1 ? 650 : 350
      pauses += pause
      await wait(pause)
      if (mine !== job.current) return
    }
    setNow(null)
    // Nothing was said: there is no clip, or no sound on this device.
    setMute(performance.now() - began - pauses < heard.length * 500)
  }
  useEffect(() => {
    void play()
    return () => void job.current++
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item])
  const done = picked !== null
  const box = useKept(done)
  const pick = (i: number) => {
    if (done) return
    job.current++
    setNow(null)
    setPicked(i)
    void sayLine(item.options[item.answer]!, aloud ? answers : 'a')
    onAnswer(i === item.answer)
  }
  const shown = done || mute
  return (
    <>
      <div className={`stage ${shown ? 'ex-script' : ''}`}>
        <Hang>
          <div className={`card card-ask ex-listen ${done ? 'swing' : ''}`}>
            <h2 className="ask">{LISTEN[item.kind]}</h2>
            <p>
              <Zh text={item.scene} />
            </p>
            {!done && (
              <button className="round round-big" aria-label="從頭再聽一次" onClick={() => void play()}>
                <Icon name="sound" />
              </button>
            )}
            {!shown && (
              <span className="ex-beats" aria-hidden="true">
                {heard.map((h, i) => (
                  <i key={i} data-voice={h.voice} className={i === now ? 'on' : ''} />
                ))}
              </span>
            )}
          </div>
        </Hang>
        {shown && heard.length > (aloud ? item.options.length : 0) && (
          <div className="ex-lines">
            {!done && <p className="soft">這一題放不出聲音，先看文字作答。</p>}
            {item.lines.map((l, i) => (
              <div key={i} data-who={l.who}>
                <Line jp={l.jp} zh={done ? l.zh : undefined} voice={l.who === 'b' ? 'b' : 'a'} />
              </div>
            ))}
            {item.q && <Line jp={item.q} />}
          </div>
        )}
      </div>
      <Panel>
        <div ref={box}>
          <Options list={item.options} jp answer={item.answer} picked={picked} onPick={pick} blind={aloud && !mute ? (now !== null && now >= options ? now - options : -1) : undefined} />
        </div>
      </Panel>
    </>
  )
}
