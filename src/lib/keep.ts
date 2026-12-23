import { Capacitor } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'

/** Where progress is stored. */
export const KEY = 'learnjpn'
const native = Capacitor.isNativePlatform()

/** iOS may clear an app's web storage when space runs low, so the iPhone app keeps a second copy. */
export function keepCopy(progress: string) {
  if (native) void Preferences.set({ key: KEY, value: progress }).catch(() => {})
}

/** Brings the copy back when web storage is empty. Must finish before store.ts loads. */
export async function restoreCopy() {
  if (!native) return
  try {
    const { value } = await Preferences.get({ key: KEY })
    if (value && !localStorage.getItem(KEY)) localStorage.setItem(KEY, value)
  } catch {
    // The copy is only a safety net.
  }
}
