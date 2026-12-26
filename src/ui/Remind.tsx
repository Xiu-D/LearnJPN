import { useEffect, useState } from 'react'
import { USUAL, askToRemind, canRemind, leaveToRemind, type Leave } from '../lib/remind'
import { setState, useStore } from '../lib/store'
import { Icon } from './bits'

/** Switch and time of the daily reminder. iOS is asked only when it is switched on. */
export function Remind() {
  const { remind } = useStore()
  const [leave, setLeave] = useState<Leave>('unasked')
  // Its settings may have been changed while the app was away.
  useEffect(() => {
    if (!canRemind) return
    const look = () => document.visibilityState === 'visible' && void leaveToRemind().then(setLeave)
    look()
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [])
  if (!canRemind) return null
  // Progress moved to a new phone can bring a time along that this phone was never asked about.
  const on = remind !== null && leave === 'granted'
  const turn = async (to: boolean) => {
    if (!to) return setState({ remind: null })
    const answer = await askToRemind()
    setLeave(answer)
    if (answer === 'granted') setState({ remind: remind ?? USUAL })
  }
  return (
    <fieldset className="group remind">
      <legend>每日提醒</legend>
      <label>
        <span>
          每天提醒我複習
          <small>通知會寫今天有幾題，當天做完了就不提醒。</small>
        </span>
        <input type="checkbox" role="switch" checked={on} onChange={(e) => void turn(e.target.checked)} />
      </label>
      {on && (
        <label>
          <span>提醒時間</span>
          <input type="time" value={remind} onChange={(e) => e.target.value && setState({ remind: e.target.value.slice(0, 5) })} />
        </label>
      )}
      <p role="status">{leave === 'denied' && 'iPhone 沒有允許通知。到 iPhone 設定點「通知」，打開「允許通知」，再回來開啟。'}</p>
      {leave === 'denied' && (
        <a href="app-settings:">
          打開 iPhone 設定
          <Icon name="next" />
        </a>
      )}
    </fieldset>
  )
}
