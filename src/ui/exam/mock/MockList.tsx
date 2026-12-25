import { useEffect, useState } from 'react'
import { loadMock, mocksOf } from '../../../lib/study/content'
import { useMocks } from '../../../lib/study/mock'
import { useStudy } from '../../../lib/study/store'
import type { Level } from '../../../lib/study/types'
import { Icon } from '../../bits'
import '../../../mock.css'

export function MockList({ level, onOpen }: { level: Level; onOpen: (id: string) => void }) {
  const ids = mocksOf(level)
  if (!ids.length) return <p className="soft">{level.toUpperCase()} 的模擬考還在準備。</p>
  return (
    <ul className="mk-list">
      {ids.map((id) => (
        <Row key={id} id={id} onOpen={() => onOpen(id)} />
      ))}
    </ul>
  )
}

function Row({ id, onOpen }: { id: string; onOpen: () => void }) {
  const points = useStudy().mocks[id]
  const run = useMocks().runs[id]
  const [minutes, setMinutes] = useState(0)
  useEffect(() => {
    let here = true
    loadMock(id).then((m) => here && setMinutes(m.sections.reduce((n, s) => n + s.minutes, 0)), () => {})
    return () => void (here = false)
  }, [id])
  return (
    <li>
      <button onClick={onOpen}>
        <span>
          <b>模擬考第 {id.split('-').at(-1)} 回</b>
          <small>{run ? '做到一半，可以繼續' : points ? `上次 ${points.last} 分` : minutes ? `全部 ${minutes} 分鐘` : '還沒考過'}</small>
        </span>
        {points && (
          <span className="mk-best">
            <small>最好</small>
            <b>{points.best}</b>
            <small>/ 180</small>
          </span>
        )}
        <Icon name="next" />
      </button>
    </li>
  )
}
