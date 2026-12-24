import { Capacitor } from '@capacitor/core'
import { useEffect, useRef, useState } from 'react'
import { STAGES, UNITS, WORDS, kanaIn, kanaOf, unitOf, type Kana, type Kind, type Script, type Stage, type Unit } from '../data/course'
import { cue, SONGS, phoneVoice, say, unlock } from '../lib/audio'
import { buildLesson, buildReview, REVIEW_SIZE } from '../lib/lesson'
import { canHear } from '../lib/speech'
import { dayNumber, dueCards, mastery, type Skill } from '../lib/srs'
import { getState, nextUnit, parse, reset, setState, stagesDone, tailsOf, useStore } from '../lib/store'
import { Icon, SayButton, Sheet } from './bits'
import { Fox, type Mouth } from './Fox'
import { Mountain, showGate } from './Mountain'
import type { Plan } from './Session'
import { Lantern, View } from './shrine'
import { Blend, StrokeAnim } from './Strokes'
import { useSong } from './useSong'

type Start = (p: Plan) => void
const SCRIPT = { h: '平假名', k: '片假名' } as const
/** Heading and a reminder of the rule, per script. */
const KINDS: Record<Exclude<Kind, 'plain'>, { name: string; h: string; k: string }> = {
  voiced: { name: '濁音、半濁音', h: 'か 加點變 が', k: 'カ 加點變 ガ' },
  blend: { name: '拗音', h: 'き 加小字變 きゃ', k: 'キ 加小字變 キャ' },
}
const KindTitle = ({ kind, script }: { kind: Kind; script: Script }) =>
  kind === 'plain' ? null : (
    <h3>
      {KINDS[kind].name}
      <small>{KINDS[kind][script]}</small>
    </h3>
  )
const lesson = (unit: Unit, stage: Stage): Plan => {
  const s = getState()
  return { title: `${unit.name}${STAGES[stage]}`, unit, stage, list: buildLesson(unit, stage, s.words, Math.random, s.cards, canHear) }
}

const touchDevice = () => matchMedia('(pointer: coarse)').matches
const installed = () => Capacitor.isNativePlatform() || matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)

export function Learn({ start, picked, setPicked }: { start: Start; picked: string | null; setPicked: (id: string) => void }) {
  const s = useStore()
  const [sheet, setSheet] = useState<'settings' | 'lights' | 'install' | null>(null)
  const unit = UNITS.find((u) => u.id === picked) ?? nextUnit(s)
  const done = stagesDone(s, unit)
  const stage = Math.min(done, 2) as Stage
  const lit = sum(UNITS.map((u) => stagesDone(s, u)))
  const close = () => setSheet(null)
  return (
    <div className="learn" style={{ '--field': unit.color, '--on': unit.on } as React.CSSProperties}>
      <Mountain s={s} unit={unit} tails={tailsOf(s)} onPick={setPicked} />
      <header className="learn-top">
        <button className="count" aria-label={`點亮了 ${lit} 盞燈，共 ${UNITS.length * 3} 盞`} onClick={() => setSheet('lights')}>
          <Lantern lit />
          <b>{lit}</b>
          <small>/ {UNITS.length * 3}</small>
        </button>
        {!installed() && touchDevice() && !s.hideInstall && (
          <button className="install" onClick={() => setSheet('install')}>
            <Icon name="share" />
            先加到主畫面
          </button>
        )}
        <button className="round" aria-label="設定" onClick={() => setSheet('settings')}>
          <Icon name="gear" />
        </button>
      </header>
      <section className="dock">
        <div className="dock-in">
          <div className="dock-row">
            <h1>
              <span className="kana">{unit.name}</span>
              <small>{SCRIPT[unit.script]}</small>
            </h1>
            <p className="dock-kana kana">
              {rowsOf(unit).map((row) => (
                <span key={row[0]!.ch}>{row.map((k) => k.ch).join(' ')}</span>
              ))}
            </p>
          </div>
          <ol className="stages">
            {STAGES.map((name, i) => (
              <li key={name}>
                <button disabled={i > done} aria-current={i === done ? 'step' : undefined} aria-label={i < done ? `${name}，已完成` : name} onClick={() => start(lesson(unit, i as Stage))}>
                  <Lantern lit={i < done} />
                  {name}
                </button>
              </li>
            ))}
          </ol>
          <button className="main" onClick={() => start(lesson(unit, stage))}>
            {done > 2 ? '再練一次' : `開始${STAGES[stage]}`}
          </button>
        </div>
      </section>
      {sheet === 'settings' && <Settings onClose={close} />}
      {sheet === 'lights' && <Lights onClose={close} />}
      {sheet === 'install' && (
        <Sheet title="先加到主畫面再開始" onClose={close}>
          <p>在 Safari 按「分享」（有些版本收在「⋯」裡），選「加入主畫面」。之後離線也能用，進度會存在主畫面的 App 裡。</p>
          <button className="main" onClick={() => (setState({ hideInstall: true }), close())}>
            知道了
          </button>
        </Sheet>
      )}
    </div>
  )
}

/** What the lanterns mean, and a short cut to each stretch of the path. */
function Lights({ onClose }: { onClose: () => void }) {
  const s = useStore()
  return (
    <Sheet title="點亮整座山" onClose={onClose}>
      <p>每座鳥居是一行假名，有三盞燈：認識、手寫、活用。學完一個階段，小狐狸就點亮一盞。</p>
      <ul className="ways">
        {(['h', 'k'] as Script[]).flatMap((script) =>
          (['plain', 'voiced', 'blend'] as Kind[]).map((kind) => {
            const units = UNITS.filter((u) => u.script === script && u.kind === kind)
            const lit = sum(units.map((u) => stagesDone(s, u)))
            return (
              <li key={script + kind}>
                <button onClick={() => (onClose(), showGate(units[0]!.id))}>
                  <span>
                    {SCRIPT[script]}
                    {kind === 'plain' ? '清音' : KINDS[kind].name}
                  </span>
                  <small>
                    {lit} / {units.length * 3}
                  </small>
                  <Icon name="next" />
                </button>
              </li>
            )
          }),
        )}
      </ul>
      <p className="soft">三盞都亮了，這段山路就會蓋滿鳥居。每亮滿五座，小狐狸多長一條尾巴，最多九條。平假名的清音學完後，濁音和片假名會一起開放，先學哪個都可以。</p>
    </Sheet>
  )
}

const SKILL_NAME: Record<Skill, string> = { read: '讀', listen: '聽', write: '寫' }
const count = (m: Record<Skill, boolean> | null) => (m ? 1 + Number(m.read) + Number(m.listen) + Number(m.write) : 0)

/** The letters of a unit as chart rows: きゃ and ぎゃ are one lesson but two rows. */
const rowsOf = (u: Unit): Kana[][] => (u.kind === 'blend' ? Array.from({ length: u.kana.length / 3 }, (_, i) => u.kana.slice(i * 3, i * 3 + 3)) : [u.kana])

export function Chart({ start }: { start: Start }) {
  const s = useStore()
  const [script, setScript] = useState<Script>('h')
  const [open, setOpen] = useState<string | null>(null)
  const units = UNITS.filter((u) => u.script === script)
  const all = units.flatMap((u) => u.kana)
  const met = all.filter((k) => mastery(s.cards, k.ch)).length
  const solid = all.filter((k) => count(mastery(s.cards, k.ch)) === 4).length
  return (
    <div className="screen">
      <header className="title">
        <h1>五十音</h1>
        <div className="switch" role="group" aria-label="字體">
          {(['h', 'k'] as Script[]).map((x) => (
            <button key={x} aria-pressed={x === script} onClick={() => setScript(x)}>
              {SCRIPT[x]}
            </button>
          ))}
        </div>
      </header>
      <p className="legend">
        學過 {met} 個，記牢 {solid} 個，共 {all.length} 個。三個點是讀、聽、寫，隔了幾天還答得出來就會點亮。
      </p>
      {(['plain', 'voiced', 'blend'] as Kind[]).map((kind) => (
        <section className="grid50" key={kind}>
          <KindTitle kind={kind} script={script} />
          {units
            .filter((u) => u.kind === kind)
            .flatMap(rowsOf)
            .map((row) => (
              <div className={`grid-row ${kind === 'blend' ? 'grid-three' : ''}`} key={row[0]!.ch}>
                {row.map((k, i) => {
                  const m = mastery(s.cards, k.ch)
                  // や ゆ よ and わ を ん keep their places under あ, う, お.
                  const col = kind === 'plain' && row.length === 3 ? [1, 3, 5][i] : i + 1
                  return (
                    <button key={k.ch} data-level={count(m)} style={{ gridColumn: col }} onClick={() => (setOpen(k.ch), void say(k.ch))} aria-label={`${k.ch}，${k.romaji}，${m ? (['read', 'listen', 'write'] as Skill[]).filter((x) => m[x]).map((x) => SKILL_NAME[x]).join('') || '學過' : '還沒學'}`}>
                      <span className="kana">{k.ch}</span>
                      <small>{k.romaji}</small>
                      <span className="pips" aria-hidden="true">
                        {(['read', 'listen', 'write'] as Skill[]).map((x) => (
                          <i key={x} className={m?.[x] ? 'on' : ''} />
                        ))}
                      </span>
                    </button>
                  )
                })}
              </div>
            ))}
        </section>
      ))}
      {open && <Detail ch={open} onClose={() => setOpen(null)} start={start} />}
    </div>
  )
}

function Detail({ ch, onClose, start }: { ch: string; onClose: () => void; start: Start }) {
  const k = kanaOf(ch)
  const m = mastery(useStore().cards, ch)
  const [run, setRun] = useState(0)
  const words = [...WORDS.values()].filter((w) => kanaIn(w.kana).includes(ch)).slice(0, 3)
  const { color, on } = unitOf(ch)
  return (
    <Sheet title={`${ch}　${k.romaji}`} onClose={onClose}>
      <button className="card card-big" style={{ '--field': color, '--on': on } as React.CSSProperties} aria-label="重看筆順" onClick={() => (setRun(run + 1), void say(ch))}>
        {ch.length > 1 ? <Blend ch={ch} run={run} /> : <StrokeAnim ch={ch} origin={k.origin} run={run} />}
      </button>
      <p>{k.tip}</p>
      {k.sound && <p className="soft">發音：{k.sound}</p>}
      {m && (
        <ul className="skills">
          {(['read', 'listen', 'write'] as Skill[]).map((x) => (
            <li key={x}>
              <Lantern lit={m[x]} />
              {SKILL_NAME[x]}：{m[x] ? '記牢' : '練習中'}
            </li>
          ))}
        </ul>
      )}
      {words.length > 0 && (
        <ul className="words">
          {words.map((w) => (
            <li key={w.kana}>
              <span className="pic">{w.pic}</span>
              <b className="kana">{w.kana}</b>
              <span className="soft">{w.zh}</span>
              <SayButton text={w.kana} />
            </li>
          ))}
        </ul>
      )}
      <button className="main" onClick={() => start({ title: `${ch} 的手寫練習`, list: ([0, 1, 2] as const).map((level) => ({ t: 'write', ch, level })) })}>
        寫寫看
      </button>
    </Sheet>
  )
}

const LOOK: Record<string, { field: string; on: string; blurb: string }> = {
  gojuon: { field: '#f7c325', on: '#2a1f00', blurb: '十行假名一次唱完，當作每天的暖身。' },
  dakuon: { field: '#22b3c4', on: '#00222a', blurb: '先唱清音，再加上點點和圈圈。' },
  yoon: { field: '#6a56b8', on: '#ffffff', blurb: '兩個字黏成一拍，邊唱邊抓節奏。' },
  chocho: { field: '#9cc53b', on: '#162000', blurb: '全是平假名，還會遇到唸成 e 的「へ」。' },
  sakura: { field: '#f59bb0', on: '#33000f', blurb: '慢慢唱，適合練長音。' },
}

function Scene({ id }: { id: string }) {
  if (id === 'dakuon')
    return (
      <div className="scene" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <svg key={i} viewBox="0 0 20 20" className="petal" style={{ left: `${58 + ((i * 17) % 40)}%`, animationDelay: `${-i * 1.6}s`, animationDuration: `${9 + (i % 3)}s` }}>
            {i % 3 === 2 ? <circle cx="10" cy="10" r="6" className="scene-mark" /> : <path d="M4 7l5 6M11 4l5 6" className="scene-mark" />}
          </svg>
        ))}
      </div>
    )
  if (id === 'sakura')
    return (
      <div className="scene" aria-hidden="true">
        {Array.from({ length: 9 }, (_, i) => (
          <svg key={i} viewBox="0 0 20 20" className="petal" style={{ left: `${(i * 37) % 100}%`, animationDelay: `${-i * 1.3}s`, animationDuration: `${7 + (i % 4)}s` }}>
            <path d="M10 1c6 5 6 13 0 18C4 14 4 6 10 1z" fill="#fff" opacity=".85" />
          </svg>
        ))}
      </div>
    )
  if (id === 'chocho')
    return (
      <div className="scene" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <svg key={i} viewBox="0 0 60 44" className="butterfly" style={{ left: `${[10, 74, 42][i]}%`, top: `${[12, 40, 8][i]}%`, animationDelay: `${-i * 1.7}s` }}>
            <g fill={['#fff', '#f7c325', '#ffe9f0'][i]}>
              <path d="M30 24C22 2 4 0 3 12s14 14 27 12zM30 24C20 26 10 32 14 40s14 0 16-16z" />
              <path d="M30 24C38 2 56 0 57 12s-14 14-27 12zM30 24c10 2 20 8 16 16s-14 0-16-16z" />
            </g>
            <path d="M30 14v22" stroke="#162000" strokeWidth="3" strokeLinecap="round" />
          </svg>
        ))}
      </div>
    )
  return null
}

export function Songs({ onPlay }: { onPlay: (id: string) => void }) {
  return (
    <div className="screen">
      <header className="title">
        <h1>歌曲</h1>
      </header>
      <ul className="covers">
        {Object.entries(SONGS).map(([id, song]) => (
          <li key={id}>
            <button style={{ '--field': LOOK[id]!.field, '--on': LOOK[id]!.on } as React.CSSProperties} onClick={() => (unlock(), onPlay(id))}>
              <Scene id={id} />
              {id === 'gojuon' && (
                <span className="cover-foxes" aria-hidden="true">
                  {(['a', 'i', 'u', 'e', 'o'] as Mouth[]).map((m) => (
                    <Fox key={m} mouth={m} face />
                  ))}
                </span>
              )}
              {id === 'dakuon' && (
                <span className="cover-foxes cover-kana kana" aria-hidden="true">
                  {[...'がざだばぱ'].map((c) => (
                    <span key={c}>{c}</span>
                  ))}
                </span>
              )}
              {id === 'yoon' && (
                <span className="cover-foxes cover-pairs" aria-hidden="true">
                  {(['a', 'u', 'o'] as Mouth[]).map((m) => (
                    <span key={m}>
                      <Fox mouth="i" face />
                      <Fox mouth={m} face />
                    </span>
                  ))}
                </span>
              )}
              <span className="cover-text">
                <strong className="kana">{song.title}</strong>
                <b>{song.zh}</b>
                <span>{LOOK[id]!.blurb}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Player({ id, onClose }: { id: string; onClose: () => void }) {
  const { song, state, note, line, time, play, stop, setVoice } = useSong(id)
  const [voice, setVoiceOn] = useState(true)
  const from = (t: number) => void play([{ from: t, to: song.length, voice: true }])
  const active = useRef<HTMLButtonElement>(null)
  useEffect(() => from(0), []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    active.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [line])
  const row = UNITS.find((u) => u.script === 'h' && u.row === song.lines[line]?.row)
  const look = row ? { field: row.color, on: row.on } : LOOK[id]!
  const playing = state === 'playing' || state === 'loading'
  return (
    <main className="session player" style={{ '--field': look.field, '--on': look.on } as React.CSSProperties}>
      <Scene id={id} />
      <header className="session-top">
        <button className="round round-clear" aria-label="關閉" onClick={onClose}>
          <Icon name="close" />
        </button>
        <h1 className="kana">{song.title}</h1>
      </header>
      <div className="fox-spot player-fox">
        <Fox color={look.field} on={look.on} stage={3} crest={row?.kana[0]!.ch} mood={state === 'playing' ? 'sing' : 'still'} mouth={(note?.v as Mouth) ?? ''} />
      </div>
      <div className="lyrics">
        {song.lines.map((l, i) => (
          <button key={i} ref={i === line ? active : undefined} className={i === line ? 'on' : ''} onClick={() => from(Math.max(0, l.start - song.beat))}>
            <span className="kana">
              {l.notes.map((n, j) => (
                <i key={j} className={i === line && note === n ? 'hit' : ''}>
                  {n.x}
                </i>
              ))}
            </span>
            {l.zh && <small>{l.zh}</small>}
          </button>
        ))}
        <p>{song.credit}。歌聲由程式合成。</p>
      </div>
      <footer className="player-bar">
        {state === 'failed' && <p>歌曲還沒下載好，連上網路後再試一次。</p>}
        <button className="second" aria-pressed={voice} onClick={() => (setVoiceOn(!voice), setVoice(!voice))}>
          {voice ? '關掉人聲，自己唱' : '打開人聲'}
        </button>
        <button className="round round-play" aria-label={playing ? '暫停' : '播放'} onClick={() => (playing ? stop() : from(time.current))}>
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
      </footer>
    </main>
  )
}

export function Review({ start }: { start: Start }) {
  const s = useStore()
  const today = dayNumber()
  const due = dueCards(s.cards, today).length
  const any = Object.keys(s.cards).length > 0
  const week = Array.from({ length: 7 }, (_, i) => ({ day: today - 6 + i, n: s.days[today - 6 + i] ?? 0 }))
  const most = Math.max(1, ...week.map((d) => d.n))
  const [open, setOpen] = useState(6)
  const name = (d: number) => (d === today ? '今天' : `週${'四五六日一二三'[d % 7]}`)
  const later = Object.values(s.cards).map((c) => c.due).filter((d) => d > today)
  const nextIn = later.length ? Math.min(...later) - today : 0
  const go = (extra: boolean) => start({ title: extra ? '加強練習' : '今天的複習', list: buildReview(s.cards, today, Math.random, extra) })
  return (
    <div className="screen">
      <header className="title">
        <h1>複習</h1>
      </header>
      <section className="due dusk">
        <View gates={false} />
        <span className="due-fox">
          <Fox tails={tailsOf(s)} mood={any && !due ? 'happy' : 'still'} />
        </span>
        {due > 0 ? (
          <>
            <p>
              今天該複習
              <strong>
                {due}
                <small>題</small>
              </strong>
            </p>
            <button className="main" onClick={() => go(false)}>
              {due > REVIEW_SIZE ? `先做 ${REVIEW_SIZE} 題` : '開始複習'}
            </button>
          </>
        ) : any ? (
          <>
            <p>今天的都複習完了。{nextIn > 0 && `下一批在 ${nextIn} 天後。`}</p>
            <button className="second" onClick={() => go(true)}>
              加強最不熟的
            </button>
          </>
        ) : (
          <p>學完第一課後，這裡會在你快忘記的時候出題。</p>
        )}
      </section>
      <section className="week">
        <h2>這七天答了幾題</h2>
        <div className="bars" role="group" aria-label="每天的答題數">
          {week.map((d, i) => (
            <button key={d.day} aria-pressed={i === open} aria-label={`${name(d.day)} ${d.n} 題`} onClick={() => setOpen(i)} onPointerEnter={() => setOpen(i)}>
              <b>{i === open ? d.n : ''}</b>
              <span>
                <i style={{ height: d.n ? `${Math.max(4, (d.n / most) * 100)}%` : 0 }} />
              </span>
              <small>{name(d.day)}</small>
            </button>
          ))}
        </div>
      </section>
      <section className="how">
        <h2>題目怎麼安排</h2>
        <p>答對的隔 1、2、4、8、16、32 天再問，答錯的當天再問。愈熟的題目愈難：先選答案，再聽寫。</p>
      </section>
    </div>
  )
}

function Settings({ onClose }: { onClose: () => void }) {
  const s = useStore()
  const [note, setNote] = useState('')
  const [sure, setSure] = useState(false)
  const [voice, setVoice] = useState(phoneVoice)
  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    const f = () => setVoice(phoneVoice())
    speechSynthesis.addEventListener?.('voiceschanged', f)
    return () => speechSynthesis.removeEventListener?.('voiceschanged', f)
  }, [])
  const save = async () => {
    const file = new File([JSON.stringify(getState())], `learnjpn-${new Date().toLocaleDateString('sv')}.json`, { type: 'application/json' })
    if (navigator.canShare?.({ files: [file] })) return void navigator.share({ files: [file] }).catch(() => {})
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = file.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const restore = async (file: File | undefined) => {
    const data = file && parse(await file.text())
    if (data) setState(data)
    if (file) setNote(data ? '進度已經還原。' : '這個檔案不是這個 App 的備份。')
  }
  return (
    <Sheet title="設定" onClose={onClose}>
      <fieldset className="group">
        <legend>發音</legend>
        <label>
          <input type="radio" name="voice" checked={s.voice === 'app'} onChange={() => (setState({ voice: 'app' }), void say('さくら', 'app'))} />
          <span>
            App 內建發音
            <small>聲音自然，離線也能聽。</small>
          </span>
        </label>
        <label>
          <input type="radio" name="voice" checked={s.voice === 'phone'} onChange={() => (setState({ voice: 'phone' }), void say('さくら', 'phone'))} />
          <span>
            手機的日文語音
            <small>{voice ? `${voice.name}，聽起來比較機械。` : '這台裝置沒有日文語音，會改用內建發音。'}</small>
          </span>
        </label>
        <label>
          <span>
            音效與震動
            <small>答題時的鈴聲。iPhone App 還會輕輕震一下。</small>
          </span>
          <input type="checkbox" role="switch" checked={s.effects} onChange={(e) => (setState({ effects: e.target.checked }), cue('right', 1))} />
        </label>
      </fieldset>
      <fieldset className="group">
        <legend>課程</legend>
        <label>
          <span>
            開放所有課程
            <small>已經會一些假名的話，可以直接跳到後面。</small>
          </span>
          <input type="checkbox" role="switch" checked={s.openAll} onChange={(e) => setState({ openAll: e.target.checked })} />
        </label>
      </fieldset>
      <fieldset className="group">
        <legend>進度備份</legend>
        <p>進度只存在這支手機。刪掉 App 前，先存一份備份。</p>
        <button onClick={() => void save()}>儲存備份</button>
        <label className="file">
          還原備份
          <input type="file" accept="application/json,.json" onChange={(e) => void restore(e.target.files?.[0])} />
        </label>
        {sure ? (
          <div className="row">
            <button onClick={() => setSure(false)}>先不要</button>
            <button className="danger" onClick={() => (reset(), setSure(false), setNote('進度已經清除。'))}>
              確定清除
            </button>
          </div>
        ) : (
          <button className="danger" onClick={() => setSure(true)}>
            清除所有進度
          </button>
        )}
        <p aria-live="polite">{note}</p>
      </fieldset>
      {canHear && (
        <section className="credits">
          <h3>語音辨識</h3>
          <p>「說」的練習由 iPhone 內建的語音辨識判斷。手機能自己辨識時，錄音不會離開手機；不能的話，會傳給 Apple 處理。</p>
        </section>
      )}
      <section className="credits">
        <h3>素材來源</h3>
        <p>
          筆順：<a href="https://kanjivg.tagaini.net">KanjiVG</a>，Ulrich Apel，CC BY-SA 3.0，轉成取樣點使用。
        </p>
        <p>
          內建發音：<a href="https://voicevox.hiroshiba.jp">VOICEVOX:WhiteCUL</a>
        </p>
        <p>歌聲：HTS Voice “Mei”，名古屋工業大學 MMDAgent Project Team，CC BY 3.0，用 Open JTalk 與 WORLD 合成。</p>
        <p>字型：jf 粉圓系列 Huninn、Klee One，SIL Open Font License 1.1。</p>
      </section>
    </Sheet>
  )
}
