import { useEffect, useMemo, useRef, useState } from 'react'
import { NAMES, choose, pagesOf, place, starSlot, type Item, type Run, type Section } from '../../../lib/study/mock'
import type { Question } from '../../../lib/study/types'
import { Icon, Sheet, useSettling } from '../../bits'
import { Ask, Bubbles, Jp, Zh } from './Jp'

export interface SheetProps {
  section: Section
  run: Run
  onChange: (run: Run) => void
  onLeave: () => void
  onHandIn: () => void
}

/** Vocabulary, grammar and reading: turn the pages freely, and see on the answer sheet what is missing. */
export function Paper({ section, run, onChange, onLeave, onHandIn }: SheetProps) {
  const pages = useMemo(() => pagesOf(section), [section])
  const items = useMemo(() => pages.flatMap((p) => p.items), [pages])
  const [sheet, setSheet] = useState(false)
  const [asking, setAsking] = useState(false)
  // Not on every page: these are leafed through.
  const settling = useSettling(null)
  const at = Math.min(run.page, pages.length - 1)
  const page = pages[at]!
  const scroll = useRef<HTMLDivElement>(null)
  const turned = useRef(false)
  useEffect(() => {
    scroll.current?.scrollTo(0, 0)
    // VoiceOver goes on reading from the new page.
    if (turned.current) scroll.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
    turned.current = true
  }, [at])
  const go = (to: number) => {
    setSheet(false)
    onChange({ ...run, page: to })
  }
  const open = items.filter((x) => !(x.key in run.answers))
  const flagged = items.filter((x) => run.flags.includes(x.key))
  const flag = (key: string) => onChange({ ...run, flags: run.flags.includes(key) ? run.flags.filter((k) => k !== key) : [...run.flags, key] })
  const numbers = page.items.length > 1 ? `第 ${page.items[0]!.no} 到 ${page.items.at(-1)!.no} 題` : `第 ${page.items[0]!.no} 題`
  return (
    <main className={`mk ${settling}`}>
      <header className="mk-top">
        <button className="round round-clear" aria-label="離開" onClick={onLeave}>
          <Icon name="close" />
        </button>
        <p>
          {NAMES[section.id]}
          <small>
            {numbers}，共 {items.length} 題
          </small>
        </p>
        {run.timed && <Clock left={run.left} />}
      </header>
      <div className="mk-scroll" ref={scroll}>
        <h2 className="mk-part" tabIndex={-1}>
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
        {page.read && (
          <div className="mk-text">
            {page.read.text.map(([jp], i) => (
              <p key={i}>
                <Jp text={jp} />
              </p>
            ))}
          </div>
        )}
        {page.items.map((x) => (
          <section key={x.key} className="mk-q" aria-label={`第 ${x.no} 題`} data-key={x.key} data-answer={x.q.answer}>
            <header>
              <b>{x.no}</b>
              <button className="mk-flag" aria-pressed={run.flags.includes(x.key)} onClick={() => flag(x.key)}>
                <Tab />
                {run.flags.includes(x.key) ? '等一下再看' : '做記號'}
              </button>
            </header>
            {x.star ? <Star item={x} run={run} onChange={onChange} /> : <Pick item={x} chosen={run.answers[x.key]} onChoose={(i) => onChange(choose(run, x, i))} />}
          </section>
        ))}
      </div>
      <footer className="mk-foot mk-turn">
        <button className="round" aria-label="上一頁" disabled={at === 0} onClick={() => go(at - 1)}>
          <Icon name="back" />
        </button>
        <button className="second" onClick={() => setSheet(true)}>
          答案卡
          <small>
            {items.length - open.length} / {items.length}
          </small>
        </button>
        {at + 1 < pages.length ? (
          <button className="round" aria-label="下一頁" onClick={() => go(at + 1)}>
            <Icon name="next" />
          </button>
        ) : (
          <span className="mk-end">最後一頁</span>
        )}
      </footer>
      {sheet && (
        <Sheet title="答案卡" onClose={() => setSheet(false)}>
          <p className="soft">{open.length || flagged.length ? [open.length && `還有 ${open.length} 題沒寫`, flagged.length && `${flagged.length} 題做了記號`].filter(Boolean).join('，') + '。' : '全部寫完了。'}點題號就能翻過去。</p>
          <Card items={items} run={run} now={page.items} onItem={(x) => go(pages.findIndex((p) => p.items.includes(x)))} />
          <button className="main" onClick={() => (open.length || flagged.length ? setAsking(true) : onHandIn())}>
            交卷
          </button>
        </Sheet>
      )}
      {asking && (
        <Ask title={open.length ? `還有 ${open.length} 題沒寫` : `${flagged.length} 題還做著記號`} stay="回去寫" go="就這樣交卷" onStay={() => setAsking(false)} onGo={onHandIn}>
          <p>{open.length ? '答錯不扣分，不會的也猜一個。' : ''}交卷後，這一節就不能再改了。</p>
        </Ask>
      )}
    </main>
  )
}

const Tab = () => (
  <svg viewBox="0 0 24 24" className="icon" aria-hidden="true">
    <path d="M7 4.500h10v15l-5-4-5 4z" />
  </svg>
)

/** Minutes only, until the last one: a clock that runs all the time takes the eyes off the paper. */
function Clock({ left }: { left: number }) {
  const [hidden, setHidden] = useState(false)
  const soon = left <= 300
  const text = left > 60 ? `剩 ${Math.ceil(left / 60)} 分` : `剩 ${left} 秒`
  return (
    <>
      <button className={`mk-clock ${soon ? 'soon' : ''}`} aria-label={hidden ? '顯示剩下的時間' : `${text}，點一下藏起來`} onClick={() => setHidden(!hidden)}>
        {hidden ? (soon ? '快到了' : '看時間') : text}
      </button>
      <span role="status" className="mk-aside">
        {left <= 60 ? '最後一分鐘' : soon ? '最後五分鐘' : ''}
      </span>
    </>
  )
}

function Card({ items, run, now, onItem }: { items: Item[]; run: Run; now: Item[]; onItem: (item: Item) => void }) {
  return (
    <ul className="mk-card">
      {items.map((x) => {
        const chosen = run.answers[x.key]
        const flag = run.flags.includes(x.key)
        return (
          <li key={x.key}>
            <button aria-current={now.includes(x) || undefined} className={flag ? 'flagged' : ''} aria-label={`第 ${x.no} 題，${chosen === undefined ? '沒寫' : `選 ${chosen + 1}`}${flag ? '，有記號' : ''}`} onClick={() => onItem(x)}>
              <b>{x.no}</b>
              <Bubbles n={x.q.options.length} chosen={chosen} />
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export function Options({ name, options, chosen, onChoose, readings, hide }: { name: string; options: string[]; chosen?: number; onChoose: (i: number) => void; readings?: 'none'; hide?: (i: number) => boolean }) {
  return (
    <div className="mk-options" role="radiogroup" aria-label="選項">
      {options.map((o, i) => (
        <label key={i} className={chosen === i ? 'chosen' : ''}>
          <input type="radio" name={name} checked={chosen === i} onChange={() => onChoose(i)} />
          <i aria-hidden="true">{i + 1}</i>
          {hide?.(i) ? <span className="mk-aside">選項 {i + 1}</span> : <Jp text={o} readings={readings} />}
        </label>
      ))}
    </div>
  )
}

function Pick({ item, chosen, onChoose }: { item: Item; chosen?: number; onChoose: (i: number) => void }) {
  return (
    <>
      <p className="mk-ask-line">
        <Jp text={item.q.q} readings={item.bare ? 'rest' : 'all'} />
      </p>
      <Options name={item.key} options={item.q.options} chosen={chosen} onChoose={onChoose} readings={item.bare ? 'none' : undefined} />
    </>
  )
}

/** Four pieces for four slots. Only the one at the star counts; laying out all of them is a help. */
function Star({ item, run, onChange }: { item: Item; run: Run; onChange: (run: Run) => void }) {
  const q = item.q as Question
  const order = run.orders[item.key]
  const [laying, setLaying] = useState(order !== undefined)
  // The answers slide under the finger that switched.
  const settling = useSettling(laying)
  const chosen = run.answers[item.key]
  const star = starSlot(q.q)
  const lying = order ?? [0, 1, 2, 3].map((n) => (n === star && chosen !== undefined ? chosen : -1))
  return (
    <>
      <p className="mk-ask-line">
        <Jp
          text={q.q}
          slot={(n, isStar) => {
            const piece = lying[n]!
            const label = isStar ? '星號的位置' : `第 ${n + 1} 格`
            if (piece < 0) return <span className="mk-slot" role="img" aria-label={`${label}，空的`}>{isStar && '★'}</span>
            const inside = (
              <>
                <Jp text={q.options[piece]!} />
                {isStar && <sup aria-hidden="true">★</sup>}
              </>
            )
            return laying ? (
              <button className="mk-slot mk-full" aria-label={`${label}，拿掉`} onClick={() => onChange(place({ ...run, orders: { ...run.orders, [item.key]: lying } }, item, piece))}>
                {inside}
              </button>
            ) : (
              <span className="mk-slot mk-full">{inside}</span>
            )
          }}
        />
      </p>
      <div className={settling}>
        {laying ? (
          <ul className="mk-pieces" aria-label="四塊句子">
            {q.options.map((o, i) => (
              <li key={i}>
                <button aria-pressed={lying.includes(i)} onClick={() => onChange(place({ ...run, orders: { ...run.orders, [item.key]: lying } }, item, i))}>
                  <Jp text={o} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <Options name={item.key} options={q.options} chosen={chosen} onChoose={(i) => onChange(choose(run, item, i))} />
        )}
      </div>
      <button className="quiet mk-lay" onClick={() => setLaying(!laying)}>
        {laying ? '直接選 ★ 的答案' : '把四塊排排看'}
      </button>
      {laying && <p className="note">依順序點，會從第一格開始放。{chosen === undefined ? '★ 那格放好就算作答。' : `★ 是 ${chosen + 1}。`}</p>}
    </>
  )
}
