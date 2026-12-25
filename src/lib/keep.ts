import { Capacitor } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'

/** Where progress is stored. */
export const KEY = 'learnjpn'
/** Pasted lyrics and the moments tapped in songs. Apart, because they are large and are not part of a backup file. */
export const SONG_KEY = 'learnjpn-songs'
/** Mock exams under way, and the answers to the last one of each. Not in a backup file either. */
export const MOCK_KEY = 'learnjpn-mock'
const native = Capacitor.isNativePlatform()

/** iOS may clear an app's web storage when space runs low, so the iPhone app keeps a second copy. */
export function keepCopy(value: string, key = KEY) {
  if (native) void Preferences.set({ key, value }).catch(() => {})
}

/** Whether there is something, and it can be read. */
function sound(text: string | null) {
  try {
    return typeof JSON.parse(text ?? '') === 'object'
  } catch {
    return false
  }
}

/** Brings the copies back when web storage is empty or damaged. Must finish before the stores load. */
export async function restoreCopy() {
  if (!native) return
  for (const key of [KEY, SONG_KEY, MOCK_KEY])
    try {
      const { value } = await Preferences.get({ key })
      if (value && !sound(localStorage.getItem(key))) localStorage.setItem(key, value)
    } catch {
      // The copy is only a safety net.
    }
}
