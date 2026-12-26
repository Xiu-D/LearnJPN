import { Capacitor, type PermissionState } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { dayNumber } from './srs'
import { getState, onState, type State } from './store'

/** Only the iPhone app can remind: a page has nothing that runs while it is closed, and there is no server to send anything. */
export const canRemind = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('LocalNotifications')
export const USUAL = '20:00'

export interface Reminder {
  id: number
  at: Date
  title: string
  body: string
}
/** Days ahead. Each says how many questions are due by then, which a repeating reminder could not. */
export const DAYS = 14

/** The reminders to come, as things stand: none for today once there is nothing left to do. */
export function reminders(s: Pick<State, 'remind' | 'cards' | 'study' | 'days'>, now = new Date()): Reminder[] {
  if (!s.remind) return []
  const [hour, minute] = s.remind.split(':').map(Number) as [number, number]
  const cards = [...Object.values(s.cards), ...Object.values(s.study.cards)]
  const today = dayNumber(now)
  return Array.from({ length: DAYS }, (_, i): Reminder | null => {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, hour, minute)
    // iOS shows at once what is late.
    if (at.getTime() < now.getTime() + 5000) return null
    const due = cards.filter((c) => c.due <= today + i).length
    if (!i && !due && s.days[today]) return null
    const end = i === DAYS - 1
    return {
      id: i + 1,
      at,
      title: due ? `今天有 ${due} 題要複習` : '今天也來學一點日文吧',
      body: end ? '小狐狸先不吵你了。想學的時候打開 App，提醒就會再開始。' : due > 30 ? '不用一次做完，先做一輪就好。' : due ? '趁還記得的時候複習，最省力。' : '一節大約五分鐘，小狐狸在參道上等你。',
    }
  }).filter((r) => r !== null)
}

const allowed = async () => (await LocalNotifications.checkPermissions()).display
/** iOS asks the learner once; after a no only its own settings help. */
export type Leave = 'granted' | 'denied' | 'unasked'
const leave = (p: PermissionState): Leave => (p === 'granted' || p === 'denied' ? p : 'unasked')
export const leaveToRemind = () => allowed().then(leave, (): Leave => 'unasked')
export const askToRemind = () => LocalNotifications.requestPermissions().then((p) => leave(p.display), (): Leave => 'denied')

let sent = ''
let last = Promise.resolve()
/** Hands iOS the reminders to come in place of those it has. One change after the other: what is cancelled must not come back. */
export const plan = () => (last = canRemind ? last.then(hand).catch(() => {}) : last)
async function hand() {
  const list = reminders(getState())
  const now = JSON.stringify(list)
  if (now === sent) return
  // Progress from a backup can come with a reminder that this phone was never asked about.
  if (list.length && (await allowed()) !== 'granted') return
  sent = now
  try {
    const ids = new Set(list.map((r) => r.id))
    const old = Array.from({ length: DAYS }, (_, i) => ({ id: i + 1 })).filter((r) => !ids.has(r.id))
    if (old.length) await LocalNotifications.cancel({ notifications: old })
    // The same id replaces what was planned before.
    // iOS plays its usual sound for a name it does not know, and none at all without a name.
    if (list.length) await LocalNotifications.schedule({ notifications: list.map(({ at, ...r }) => ({ ...r, sound: 'default', schedule: { at } })) })
  } catch {
    sent = ''
  }
}

/** Keeps the reminders up to date for as long as the app runs, and calls `onTap` when one of them opened it. */
export function keepReminding(onTap: () => void) {
  if (!canRemind) return () => {}
  let timer = 0
  const soon = () => {
    clearTimeout(timer)
    timer = window.setTimeout(() => void plan(), 2000)
  }
  const seen = () => {
    // Leaving: at once, for the page stops. Back again: what was announced has been seen.
    void plan()
    if (document.visibilityState === 'visible') void LocalNotifications.removeAllDeliveredNotifications().catch(() => {})
  }
  seen()
  const off = onState(soon)
  document.addEventListener('visibilitychange', seen)
  const tap = LocalNotifications.addListener('localNotificationActionPerformed', onTap)
  return () => {
    clearTimeout(timer)
    off()
    document.removeEventListener('visibilitychange', seen)
    void tap.then((t) => t.remove())
  }
}
