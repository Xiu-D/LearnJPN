import { useState } from 'react'
import { UNITS } from '../../data/course'
import { PLAN, type LevelData } from '../../lib/study/content'
import { PASS, nextStep, skillsOf, stepsOf } from '../../lib/study/exam'
import { dateText, pace, type Pace } from '../../lib/study/plan'
import { setStudy, useStudy } from '../../lib/study/store'
import type { Level, UnitPlan } from '../../lib/study/types'
import { dayNumber } from '../../lib/srs'
import { stagesDone, useStore, type State } from '../../lib/store'
import { FindButton, Icon, Sheet, useSettling } from '../bits'
import { Lantern } from '../shrine'
import { Share, doStep } from './ExamSession'
import { CLOTH, GoalForm } from './Goal'
import { Seal } from './Seal'
import { paint } from './StudySession'
import { useLevel } from './useLevel'
import '../../exam.css'

/** The first 46 kana met and written. */
const readsHiragana = (s: State) => UNITS.every((u) => u.script !== 'h' || u.kind !== 'plain' || stagesDone(s, u) >= 2)

const Hint = () => <p className="ex-note">這裡的字都用假名標讀音。平假名還沒學完的話，先到「假名」把清音走一遍，會輕鬆很多。</p>

/** Home of the exam area. `onOpen` gets the id of a step for ExamSession; `mocks` draws the mock exams of a level. */
export function Exam({ onOpen, mocks }: { onOpen: (step: string) => void; mocks?: (level: Level) => React.ReactNode }) {
  const s = useStore()
  const { level } = s.study
  if (level) return <Book key={level} level={level} onOpen={onOpen} mocks={mocks} />
  return (
    <div className="screen ex-setup">
      <header className="title">
        <h1>檢定</h1>
        <FindButton />
      </header>
      <p>準備日檢（JLPT），先選一本御朱印帳。每學完一個單元蓋一個章，蓋滿 24 個就準備好了。</p>
      {!readsHiragana(s) && <Hint />}
      <GoalForm button="翻開第一頁" onDone={() => {}} />
    </div>
  )
}

function Book({ level, onOpen, mocks }: { level: Level; onOpen: (step: string) => void; mocks?: (level: Level) => React.ReactNode }) {
  const s = useStore()
  const { study } = s
  const { data, failed, retry } = useLevel(level)
  const [sheet, setSheet] = useState<'goal' | UnitPlan | null>(null)
  const settling = useSettling(null)
  const units = PLAN[level]
  const next = data && nextStep(study, data)
  const p = data && pace(study, dayNumber(), data)
  const unit = units.find((u) => u.id === next?.unit) ?? units.at(-1)!
  const pages = units.map((u) => {
    const steps = data ? stepsOf(u.id, data) : []
    const done = steps.filter((x) => x.id in study.done).length
    return { u, done, all: steps.length, state: done === 0 ? ('none' as const) : done === steps.length ? ('done' as const) : ('part' as const) }
  })
  const stamped = pages.filter((x) => x.state === 'done').length
  return (
    <div className={`screen ex-home ${settling}`} style={paint(CLOTH[level])}>
      <header className="title">
        <h1>{level.toUpperCase()} 檢定</h1>
        <FindButton />
        <button className="round" aria-label="改級數或考試日" onClick={() => setSheet('goal')}>
          <Icon name="gear" />
        </button>
      </header>
      <section className="ex-open">
        <div className="ex-spread">
          <button className="ex-days" onClick={() => setSheet('goal')}>
            {p && p.days !== null && study.exam ? (
              p.days < 0 ? (
                <>
                  <strong>考完了</strong>
                  <small>選下一次的日子</small>
                </>
              ) : (
                <>
                  <small>{p.days ? '離考試還有' : '考試就在'}</small>
                  <strong>{p.days ? p.days : '今天'}{p.days > 0 && <span>天</span>}</strong>
                  <small>{dateText(study.exam)}</small>
                </>
              )
            ) : (
              <>
                <strong className="ex-undecided">自己的步調</strong>
                <small>決定考試日，就排出每天的份</small>
              </>
            )}
          </button>
          <button className="ex-page-now" onClick={() => setSheet(unit)}>
            <Seal ch={unit.seal} n={units.indexOf(unit)} state={pages[units.indexOf(unit)]!.state} />
            <span>{unit.title}</span>
          </button>
        </div>
        {p && p.phase !== 'past' && (
          <div className="ex-today">
            <Share p={p} />
            <p className="soft">{standing(p)}</p>
          </div>
        )}
        {p && p.phase === 'mock' && p.days !== 0 && (
          <button className="main" onClick={() => document.querySelector('.mk-list')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>
            寫模擬考
          </button>
        )}
        {next ? (
          <button className={p?.phase === 'mock' ? 'second' : 'main'} onClick={() => onOpen(next.id)}>
            {doStep(next)}
          </button>
        ) : failed ? (
          <button className="second" onClick={retry}>
            課程載入失敗，再試一次
          </button>
        ) : data ? (
          <p>24 個章都蓋滿了。剩下的時間寫模擬考，每天複習。</p>
        ) : (
          <button className="main" disabled>
            翻開中…
          </button>
        )}
      </section>
      {!readsHiragana(s) && <Hint />}
      {data && <Skills study={study} data={data} />}
      <section className="ex-book">
        <h2>
          御朱印帳<small className="soft">蓋了 {stamped} / {units.length} 個章</small>
        </h2>
        <ol>
          {pages.map(({ u, done, all, state }, i) => (
            <li key={u.id}>
              <button data-unit={u.id} aria-current={u === unit ? 'step' : undefined} aria-label={`${u.title}，${state === 'done' ? '已蓋章' : `完成 ${done} / ${all} 步`}`} onClick={() => setSheet(u)}>
                <Seal ch={u.seal} n={i} state={state} />
                <span>{u.title}</span>
              </button>
            </li>
          ))}
        </ol>
      </section>
      {mocks?.(level)}
      {sheet === 'goal' && (
        <Sheet title="級數和考試日" onClose={() => setSheet(null)}>
          <GoalForm button="存好" onDone={() => setSheet(null)} />
        </Sheet>
      )}
      {sheet && sheet !== 'goal' && <Unit unit={sheet} data={data} onOpen={onOpen} onClose={() => setSheet(null)} />}
    </div>
  )
}

/** How things stand, in one line. */
function standing(p: Pace) {
  if (p.days === 0) return '今天考試，加油！'
  const time = `一天大約 ${p.minutes} 分鐘`
  if (p.phase === 'free') return p.left ? `${time}，${Math.ceil(p.left / Math.max(1, p.share) / 30)} 個月左右學完。` : '課程學完了，現在寫模擬考。'
  if (p.phase === 'mock') return p.left ? '課程的時間用完了。先寫模擬考，再補最弱的一科。' : '課程學完了，現在寫模擬考。'
  if (p.minutes > 120) return '剩下的天數學不完整本。先考單元測驗，跳過會的單元，或改考下一次。'
  if (p.ahead < 0) return `落後 ${-p.ahead} 步，${time}追得回來。`
  return p.ahead > 0 ? `比計畫多走了 ${p.ahead} 步，${time}。` : `跟得上計畫，${time}。`
}

function Skills({ study, data }: { study: State['study']; data: LevelData }) {
  return (
    <section className="ex-skills">
      <h2>四科進度</h2>
      <dl>
        {skillsOf(study, data).map((k) => (
          <div key={k.id}>
            <dt>{k.name}</dt>
            <dd>
              <progress max={k.total || 1} value={k.known} aria-label={k.name} />
              <span>
                {k.known} / {k.total} {k.unit}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** A page of the book: everything in the unit, in any order. */
function Unit({ unit, data, onOpen, onClose }: { unit: UnitPlan; data: LevelData | null; onOpen: (step: string) => void; onClose: () => void }) {
  const study = useStudy()
  const steps = data ? stepsOf(unit.id, data) : []
  return (
    <Sheet title={unit.title} onClose={onClose}>
      <p className="soft">{unit.about}</p>
      <ol className="ex-steps">
        {steps.map((x) => {
          const done = x.id in study.done
          return (
            <li key={x.id}>
              <button data-step={x.id} onClick={() => onOpen(x.id)}>
                <Lantern lit={done} />
                <span>
                  <strong>{x.title}</strong>
                  <small>{x.kind === 'check' ? (done ? `最好答對 ${study.done[x.id]}%` : `已經會了就直接考。答對 ${PASS}% 蓋章，跳過整個單元。`) : x.note}</small>
                </span>
                <Icon name="next" />
              </button>
            </li>
          )
        })}
      </ol>
      <label className="ex-switch">
        <span>漢字上標讀音</span>
        <input type="checkbox" role="switch" checked={study.ruby} onChange={(e) => setStudy({ ruby: e.target.checked })} />
      </label>
    </Sheet>
  )
}
