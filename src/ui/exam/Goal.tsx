import { useState } from 'react'
import { LEVELS } from '../../lib/study/content'
import { dateOf, dateText, dayOf, examDays } from '../../lib/study/plan'
import { setStudy, useStudy } from '../../lib/study/store'
import type { Level } from '../../lib/study/types'
import { dayNumber } from '../../lib/srs'
import type { Field } from './StudySession'

/** Each level's book has its own cloth. */
export const CLOTH: Record<Level, Field & { about: string }> = {
  n5: { color: '#1d6a58', on: '#fff', about: '最基礎的一級，從自我介紹開始' },
  n4: { color: '#2c4a86', on: '#fff', about: '比 N5 進一級，日常對話' },
}

/** The closed book, with its title on a paper slip. */
const Cover = ({ level }: { level: Level }) => (
  <svg viewBox="0 0 120 160" className="ex-cover" aria-hidden="true">
    <defs>
      <pattern id={`cloth-${level}`} width="24" height={level === 'n5' ? 12 : 24} patternUnits="userSpaceOnUse">
        {level === 'n5' ? (
          // Waves
          <path d="M0 12a12 12 0 0124 0M4 12a8 8 0 0116 0M8 12a4 4 0 018 0M-12 6a12 12 0 0124 0M12 6a12 12 0 0124 0" />
        ) : (
          // Seven treasures
          <path d="M12 0a12 12 0 010 24 12 12 0 010-24M0-12a12 12 0 010 24M24-12a12 12 0 000 24M0 12a12 12 0 010 24M24 12a12 12 0 000 24" />
        )}
      </pattern>
    </defs>
    <rect x="6" y="5" width="112" height="153" rx="5" className="ex-cover-leaves" />
    <rect x="1" y="1" width="112" height="154" rx="6" fill={CLOTH[level].color} />
    <rect x="1" y="1" width="112" height="154" rx="6" fill={`url(#cloth-${level})`} className="ex-cloth" />
    <rect x="38" y="16" width="38" height="112" rx="1.500" className="ex-slip" />
    {[...'御朱印帳'].map((c, i) => (
      <text key={c} x="57" y={40 + i * 20} textAnchor="middle" fontSize="16" className="kana">
        {c}
      </text>
    ))}
    <text x="57" y="121" textAnchor="middle" fontSize="15" className="ex-slip-level">
      {level.toUpperCase()}
    </text>
  </svg>
)

/** Chooses the level and the exam day; a change starts a new plan from today. */
export function GoalForm({ button, onDone }: { button: string; onDone: () => void }) {
  const study = useStudy()
  const today = dayNumber()
  const days = examDays(today)
  const known = study.exam && dayOf(study.exam) >= today ? study.exam : null
  const [level, setLevel] = useState<Level>(study.level ?? 'n5')
  const [choice, setChoice] = useState<string>(known ? (days.includes(known) ? known : 'own') : study.level && !study.exam ? 'none' : days[0]!)
  const [own, setOwn] = useState(known ?? days[0]!)
  const exam = choice === 'none' ? null : choice === 'own' ? own : choice
  const good = exam === null || (/^\d{4}-\d\d-\d\d$/.test(exam) && dayOf(exam) > today)
  const save = () => {
    if (level !== study.level || exam !== study.exam || study.since === null) setStudy({ level, exam, since: today })
    onDone()
  }
  return (
    <div className="ex-goal">
      <div className="ex-covers" role="radiogroup" aria-label="級數">
        {LEVELS.map((l) => (
          <label key={l}>
            <input type="radio" name="level" checked={level === l} onChange={() => setLevel(l)} />
            <Cover level={l} />
            <strong>{l.toUpperCase()}</strong>
            <small>{CLOTH[l].about}</small>
          </label>
        ))}
      </div>
      <fieldset className="group">
        <legend>哪一天考？</legend>
        {days.map((d) => (
          <label key={d}>
            <span>
              {dateText(d, true)}
              <small>還有 {dayOf(d) - today} 天</small>
            </span>
            <input type="radio" name="day" checked={choice === d} onChange={() => setChoice(d)} />
          </label>
        ))}
        <label>
          <span>
            其他日子
            {choice === 'own' && <input type="date" aria-label="考試日期" min={dateOf(today + 1)} value={own} onChange={(e) => setOwn(e.target.value)} />}
          </span>
          <input type="radio" name="day" checked={choice === 'own'} onChange={() => setChoice('own')} />
        </label>
        <label>
          <span>還沒決定</span>
          <input type="radio" name="day" checked={choice === 'none'} onChange={() => setChoice('none')} />
        </label>
        <p>日期照每年慣例推算，七月和十二月的第一個星期日。考試日和報名時間以官方公告為準。</p>
      </fieldset>
      <button className="main" disabled={!good} onClick={save}>
        {good ? button : '請選今天以後的日子'}
      </button>
    </div>
  )
}
