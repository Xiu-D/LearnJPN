import { useEffect, useState } from 'react'
import { loadLevel, type LevelData } from '../../lib/study/content'
import type { Level } from '../../lib/study/types'

/** The content of a level: null while it loads, `failed` when it could not be loaded. */
export function useLevel(level: Level | null) {
  const [state, setState] = useState<{ level: Level; data: LevelData | null } | null>(null)
  const [tries, setTries] = useState(0)
  useEffect(() => {
    if (!level) return
    let here = true
    loadLevel(level).then(
      (data) => here && setState({ level, data }),
      () => here && setState({ level, data: null }),
    )
    return () => void (here = false)
  }, [level, tries])
  const mine = state?.level === level ? state : null
  return { data: mine?.data ?? null, failed: mine !== null && !mine.data, retry: () => (setState(null), setTries((n) => n + 1)) }
}
