import { useMemo, useState } from 'react'
import { PLAN, unitPlan, type LevelData } from '../../lib/study/content'
import { PASS, buildStep, levelSteps, nextStep, passUnit, type Step } from '../../lib/study/exam'
import { pace } from '../../lib/study/plan'
import { finishStep, setStudy, useStudy } from '../../lib/study/store'
import type { Level } from '../../lib/study/types'
import { dayNumber } from '../../lib/srs'
import { Party } from '../Session'
import { Lantern } from '../shrine'
import { CLOTH } from './Goal'
import { Seal } from './Seal'
import { Ending, StudySession, type Result } from './StudySession'
import { useLevel } from './useLevel'

/** What the button for a step says. */
const VERB: Record<Step['kind'], (title: string) => string> = { words: (t) => `學${t}`, kanji: (t) => `學${t}`, grammar: (t) => `學文法 ${t}`, reading: () => '讀一篇短文', listening: () => '練聽力', check: () => '考單元測驗' }
export const doStep = (s: Step) => VERB[s.kind](s.title)

/** Plays one step of the exam course, by its id, and then offers the next. */
export function ExamSession({ id, onClose }: { id: string; onClose: () => void }) {
  const [{ now, turn }, setNow] = useState({ now: id, turn: 0 })
  const { data, failed, retry } = useLevel(now.slice(0, 2) as Level)
  if (!data)
    return (
      <main className="session study ex-load">
        <p role="status">{failed ? '題目載入失敗。連上網路後再試一次。' : '準備題目…'}</p>
        {failed && (
          <button className="main" onClick={retry}>
            再試一次
          </button>
        )}
        {failed && (
          <button className="quiet" onClick={onClose}>
            離開
          </button>
        )}
      </main>
    )
  return <Play key={turn} id={now} data={data} onNext={(id) => setNow({ now: id, turn: turn + 1 })} onClose={onClose} />
}

function Play({ id, data, onNext, onClose }: { id: string; data: LevelData; onNext: (id: string) => void; onClose: () => void }) {
  const study = useStudy()
  const step = levelSteps(data).find((s) => s.id === id)
  const list = useMemo(() => (step ? buildStep(step, data) : []), [step, data])
  const plan = unitPlan(id.split('/')[0]!)
  if (!step || !plan) return null
  const field = CLOTH[data.level]
  const check = step.kind === 'check'
  const passed = (r: Result) => r.percent >= PASS
  const onDone = (r: Result) => (check ? passed(r) && setStudy((s) => passUnit(s, step.unit, r.percent, data)) : finishStep(id, r.percent))
  const ending = (r: Result) => {
    const p = pace(study, dayNumber(), data)
    const percent = Math.round(r.percent)
    const stamped = check && passed(r)
    const failed = check && !stamped
    // After a failed check the unit's own steps are the way on, or once they are done the check itself.
    const next = failed ? levelSteps(data).find((s) => s.unit === step.unit && !(s.id in study.done)) : nextStep(study, data)
    const on = next && (failed || next.id !== id) ? { name: next.id === id ? '再考一次' : `接著${doStep(next)}`, go: () => onNext(next.id) } : undefined
    return (
      <Ending
        title={stamped ? `蓋到「${plan.title}」的章了` : failed ? '這次還沒蓋到章' : `${step.kind === 'grammar' ? '這項文法' : step.title.replace(/\d$/, '$& ')}完成`}
        note={stamped ? `單元測驗答對 ${percent}%。` : failed ? `答對 ${percent}%，要 ${PASS}% 才蓋章。把下面這些看過，再來一次。` : r.percent < 100 ? `第一次作答，答對 ${percent}%。` : undefined}
        result={r}
        field={field}
        art={
          stamped && (
            <div className="ex-press">
              <Party size={3} />
              <span className="ex-paper">
                <Seal ch={plan.seal} n={PLAN[data.level].indexOf(plan)} state="done" />
              </span>
            </div>
          )
        }
        on={on}
        onClose={onClose}
      >
        {p.share > 0 && <Share done={p.today} share={p.share} />}
      </Ending>
    )
  }
  return <StudySession title={step.title} list={list} field={field} test={check} onDone={onDone} ending={ending} onClose={onClose} />
}

/** Lamps for the day's steps; numbers alone once there are too many to hang. */
export const Share = ({ done, share }: { done: number; share: number }) => (
  <p className="ex-share">
    <span>
      今天 {done} / {share} 步
    </span>
    {share <= 6 && Array.from({ length: Math.max(share, Math.min(done, 6)) }, (_, i) => <Lantern key={i} lit={i < done} />)}
  </p>
)
