import { useState } from 'react'
import type { StudyEx } from '../../lib/study/exam'
import { examDue, examReview } from '../../lib/study/review'
import { useStudy } from '../../lib/study/store'
import { Ending, FIELD, StudySession } from './StudySession'

/** Rounds of what is due at both levels, for as long as there is something and the learner goes on. */
export function ExamReview({ list, onClose }: { list: StudyEx[]; onClose: () => void }) {
  const [round, setRound] = useState({ list, n: 0 })
  const left = examDue(useStudy())
  const more = async () => {
    const next = await examReview()
    if (next.length) setRound({ list: next, n: round.n + 1 })
    else onClose()
  }
  return (
    <StudySession
      key={round.n}
      title="檢定複習"
      list={round.list}
      onClose={onClose}
      ending={(r) => <Ending title={left ? '這一輪複習完了' : '檢定複習完成'} note={left ? `今天還有 ${left} 題。` : undefined} result={r} field={FIELD} on={left ? { name: '繼續複習', go: () => void more() } : undefined} onClose={onClose} />}
    />
  )
}
