import { useEffect, useMemo, useRef, useState } from 'react'
import { load, phoneVoice, sayLine, stopAll, unlock } from '../../../lib/audio'
import { NAMES, choose, pagesOf, scriptOf, type Spoken } from '../../../lib/study/mock'
import { reading, sayId } from '../../../lib/study/ruby'
import { Icon, useSettling } from '../../bits'
import { Ask, Jp, Zh } from './Jp'
import { Options, type SheetProps } from './Paper'

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
/** Seconds to answer once everything has been said. */
const THINK = 10

/** Says one line, unless the question is `over` by the time its clip is there. False when nothing can have been heard: no clip, no voice on the phone, or no sound at all. */
async function heard({ jp, voice }: Spoken, over: () => boolean) {
  const clip = await Promise.race([load(`say/${sayId(jp, voice)}.mp3`).then(() => true, () => false), wait(4000).then(() => false)])
  if (over()) return true
  if (!clip && !phoneVoice()) return false
  const length = [...reading(jp)].length
  const from = performance.now()
  await Promise.race([sayLine(jp, voice), wait(4000 + length * 350)])
  return performance.now() - from > Math.min(1200, length * 60)
}

/** One question, then the next by itself: a new one is a new Listen. A line without sound is shown instead, for as long as it takes to read. */
export function Listen({ section, run, onChange, onLeave, onHandIn, held }: SheetProps & { held: boolean }) {
  const pages = useMemo(() => pagesOf(section), [section])
  const at = Math.min(run.page, pages.length - 1)
  const page = pages[at]!
  const item = page.items[0]!
  const l = item.listen!
  const script = useMemo(() => scriptOf(l), [l])
  const aloud = l.kind === 'say' || l.kind === 'reply'
  const [round, setRound] = useState(0)
  const [away, setAway] = useState(false)
  /** 'part': reading what to do; a number: this line is being said; 'think': time to answer. */
  const [now, setNow] = useState<'part' | 'think' | number>(page.first ? 'part' : 0)
  const [mute, setMute] = useState<number[]>([])
  const [left, setLeft] = useState(THINK)
  const last = at + 1 === pages.length
  const [asking, setAsking] = useState(false)
  const next = () => (last ? onHandIn() : onChange({ ...run, page: at + 1 }))
  const nextRef = useRef(next)
  nextRef.current = next
  const stopped = held || away || asking
  const settling = useSettling(`${at} ${stopped}`)

  useEffect(() => {
    if (stopped) return
    let off = false
    setMute([])
    setLeft(THINK)
    const play = async () => {
      if (page.first && round === 0) {
        setNow('part')
        await wait(6000)
      }
      for (const [i, line] of script.entries()) {
        if (off) return
        setNow(i)
        if (!(await heard(line, () => off)) && !off) {
          setMute((m) => [...m, i])
          await wait(700 + [...reading(line.jp)].length * 130)
        }
        if (off) return
        await wait(line.rest)
      }
      if (!off) setNow('think')
    }
    void play()
    return () => {
      off = true
      stopAll()
    }
  }, [at, round, stopped, script, page.first])
  useEffect(() => {
    if (now !== 'think' || !run.timed || stopped) return
    if (left === 0) return nextRef.current()
    const t = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(t)
  }, [now, left, run.timed, stopped])
  useEffect(() => {
    // iOS silences an app that is not in front.
    const f = () => document.visibilityState === 'hidden' && setAway(true)
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [])

  const question = useRef<HTMLElement>(null)
  useEffect(() => {
    // What to do can fill the screen; the question must not play below it.
    if (page.first && now === 0) question.current?.scrollIntoView()
  }, [page.first, now])

  const chosen = run.answers[item.key]
  const all = pages.length
  const line = typeof now === 'number' ? script[now]! : null
  const what = now === 'part' ? '先看這一大題怎麼做' : now === 'think' ? '請作答' : line?.option !== undefined ? `正在播選項 ${line.option + 1}` : line?.jp === l.q ? '正在播問題' : '正在播放'
  return (
    <main className={`mk ${settling}`}>
      <header className="mk-top">
        <button className="round round-clear" aria-label="離開" onClick={onLeave}>
          <Icon name="close" />
        </button>
        <p>
          {NAMES[section.id]}
          <small>
            進度 {at + 1} / {all}
          </small>
        </p>
      </header>
      <div className="mk-scroll" key={at}>
        <h2 className="mk-part">
          <b lang="ja">{page.part.name}</b>
          {page.first ? (
            <span>
              <Jp text={page.part.ask} />
              <small><Zh text={page.part.zh} /></small>
            </span>
          ) : (
            <small><Zh text={page.part.zh} /></small>
          )}
        </h2>
        <section className="mk-q" ref={question} aria-label={`第 ${item.no} 題`} data-key={item.key} data-answer={l.answer}>
          <header>
            <b>{item.no}</b>
            <p className="mk-scene"><Zh text={l.scene} /></p>
          </header>
          <div className="mk-play" data-now={now}>
            <span className="mk-track" aria-hidden="true">
              {script.map((s, i) => (
                <i key={i} style={{ flexGrow: 4 + [...reading(s.jp)].length }} className={now === 'think' || (typeof now === 'number' && i < now) ? 'past' : i === now ? 'now' : ''} />
              ))}
            </span>
            <p>
              <span role="status">{what}</span>
              {now === 'think' && run.timed && <b>剩 {left} 秒</b>}
            </p>
          </div>
          {mute.length > 0 && (
            <div className="mk-mute">
              <p className="note">這裡沒有聲音，請看文字作答。</p>
              {mute
                .filter((i) => script[i]!.option === undefined)
                .map((i) => (
                  <p key={i}>
                    <Jp text={script[i]!.jp} />
                  </p>
                ))}
            </div>
          )}
          <Options name={item.key} options={l.options} chosen={chosen} onChoose={(i) => onChange(choose(run, item, i))} hide={aloud ? (i) => !mute.some((m) => script[m]!.option === i && script[m]!.jp === l.options[i]) : undefined} />
        </section>
      </div>
      <footer className="mk-foot mk-turn">
        {!run.timed && (
          <button className="second" onClick={() => (unlock(), setNow(0), setRound(round + 1))}>
            再聽一次
          </button>
        )}
        <button className={last ? 'main' : 'second'} disabled={run.timed && now !== 'think'} onClick={() => (last && chosen === undefined && !run.timed ? setAsking(true) : next())}>
          {last ? '交卷' : '下一題'}
        </button>
      </footer>
      {asking && (
        <Ask title="這一題還沒選答案" stay="回去選" go="就這樣交卷" onStay={() => (unlock(), setAsking(false))} onGo={onHandIn}>
          <p>答錯不扣分，不會的也猜一個。交卷後，這一節就不能再改了。</p>
        </Ask>
      )}
      {away && !held && (
        <dialog
          className="mk-ask"
          aria-label="聽解暫停了"
          ref={(d) => {
            if (d && !d.open) d.showModal()
          }}
          onCancel={(e) => e.preventDefault()}
        >
          <h2>聽解暫停了</h2>
          <p>這一題會從頭再播一次。</p>
          <button className="main" onClick={() => (unlock(), setAway(false))}>
            繼續聽
          </button>
        </dialog>
      )}
    </main>
  )
}
