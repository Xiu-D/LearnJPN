import { Capacitor } from '@capacitor/core'
import { useEffect, useState } from 'react'
import { STAGES, UNITS, WORDS, kanaIn, kanaOf, unitOf, type Kana, type Kind, type Script, type Stage, type Unit } from '../data/course'
import { cue, phoneVoice, say, unlock } from '../lib/audio'
import { buildLesson, buildReview, REVIEW_SIZE } from '../lib/lesson'
import { canHear } from '../lib/speech'
import { dayNumber, dueCards, mastery, type Skill } from '../lib/srs'
import { LEVELS, loadLevel, loadScenes, wordItem } from '../lib/study/content'
import { buildStudyReview, itemsOf, type StudyEx } from '../lib/study/exam'
import { buildLifeReview, type LifeStep } from '../lib/study/life'
import { forgetMocks } from '../lib/study/mock'
import { dropCards } from '../lib/study/store'
import { fromBackup, getState, nextUnit, reset, setState, stagesDone, tailsOf, useStore } from '../lib/store'
import { Icon, SayButton, Sheet } from './bits'
import { Fox } from './Fox'
import { Mountain, showGate } from './Mountain'
import type { Plan } from './Session'
import { Lantern, View } from './shrine'
import { Blend, StrokeAnim } from './Strokes'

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

export function Learn({ start, picked, setPicked, onChart }: { start: Start; picked: string | null; setPicked: (id: string) => void; onChart: () => void }) {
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
        <button className="round learn-chart" aria-label="五十音表" onClick={onChart}>
          <span className="kana" aria-hidden="true">
            あ
          </span>
        </button>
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

export function Chart({ start, onBack }: { start: Start; onBack: () => void }) {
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
        <button className="round" aria-label="回到山路" onClick={onBack}>
          <Icon name="back" />
        </button>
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

export function Review({ start, onExam, onLife }: { start: Start; onExam: (list: StudyEx[]) => void; onLife: (list: LifeStep[]) => void }) {
  const s = useStore()
  const today = dayNumber()
  const cards = [...Object.values(s.cards), ...Object.values(s.study.cards)]
  const count = (kind: string) => Object.entries(s.study.cards).filter(([id, c]) => id.startsWith(kind) && c.due <= today).length
  const due = cards.filter((c) => c.due <= today).length
  const any = cards.length > 0
  const week = Array.from({ length: 7 }, (_, i) => ({ day: today - 6 + i, n: s.days[today - 6 + i] ?? 0 }))
  const most = Math.max(1, ...week.map((d) => d.n))
  const [open, setOpen] = useState(6)
  const name = (d: number) => (d === today ? '今天' : `週${'四五六日一二三'[d % 7]}`)
  const later = cards.map((c) => c.due).filter((d) => d > today)
  const nextIn = later.length ? Math.min(...later) - today : 0
  const go = (extra: boolean) => start({ title: extra ? '加強練習' : '今天的複習', list: buildReview(s.cards, today, Math.random, extra) })
  const piles = [
    { id: 'learn', name: '假名', n: dueCards(s.cards, today).length, go: () => go(false) },
    {
      id: 'exam',
      name: '檢定',
      n: LEVELS.reduce((n, l) => n + count(`${l}|`), 0),
      go: async () => {
        const levels = await Promise.all(LEVELS.filter((l) => count(`${l}|`)).map(loadLevel))
        for (const d of levels) dropCards(d.level, (item) => itemsOf(d).has(item))
        const list = buildStudyReview(getState().study.cards, today, levels)
        if (list.length) onExam(list)
      },
    },
    {
      id: 'life',
      name: '生活',
      n: count('life|'),
      go: async () => {
        const scenes = await loadScenes('all')
        const taught = new Set(scenes.flatMap((x) => x.words.map((w) => wordItem('life', w))))
        dropCards('life', (item) => taught.has(item))
        const list = buildLifeReview(getState().study.cards, today, scenes, Math.random, REVIEW_SIZE)
        if (list.length) onLife(list)
      },
    },
  ] as const
  const first = piles.find((p) => p.n > 0)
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
            {first && (
              <button className="main" onClick={() => (unlock(), void first.go())}>
                {first.n < due ? `先複習${first.name}` : due > REVIEW_SIZE ? `先做 ${REVIEW_SIZE} 題` : '開始複習'}
              </button>
            )}
          </>
        ) : any ? (
          <>
            <p>今天的都複習完了。{nextIn > 0 && `下一批在 ${nextIn} 天後。`}</p>
            {Object.keys(s.cards).length > 0 && (
              <button className="second" onClick={() => go(true)}>
                加強最不熟的假名
              </button>
            )}
          </>
        ) : (
          <p>學完第一課後，這裡會在你快忘記的時候出題。</p>
        )}
      </section>
      {Object.keys(s.study.cards).length > 0 && (
        <ul className="piles">
          {piles.map((p) => (
            <li key={p.id}>
              <button disabled={!p.n} onClick={() => (unlock(), void p.go())}>
                <Icon name={p.id} />
                {p.name}
                <span>{p.n ? `${p.n} 題` : '沒有要複習的'}</span>
                {p.n > 0 && <Icon name="next" />}
              </button>
            </li>
          ))}
        </ul>
      )}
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
    const data = file && fromBackup(await file.text(), getState())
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
            <button className="danger" onClick={() => (reset(), forgetMocks(), setSure(false), setNote('進度已經清除。'))}>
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
          內建發音：<a href="https://voicevox.hiroshiba.jp">VOICEVOX:WhiteCUL、VOICEVOX:雀松朱司</a>
        </p>
        <p>字型：jf 粉圓系列 Huninn、Klee One，SIL Open Font License 1.1。</p>
      </section>
    </Sheet>
  )
}
