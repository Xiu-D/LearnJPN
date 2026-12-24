import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'

const native = Capacitor.isNativePlatform()

/** The tap in the hand that goes with a sound. Only the iPhone app can do this; Safari has no way to. */
export function touch(kind: 'right' | 'wrong' | 'slap' | 'done', streak: number) {
  if (!native) return
  const hit = (style: ImpactStyle) => Haptics.impact({ style })
  const felt =
    kind === 'wrong'
      ? Haptics.notification({ type: NotificationType.Warning })
      : kind === 'done' || (streak > 0 && streak % 10 === 0)
        ? Haptics.notification({ type: NotificationType.Success })
        : hit(streak > 0 && streak % 5 === 0 ? ImpactStyle.Heavy : kind === 'slap' || streak === 3 ? ImpactStyle.Medium : ImpactStyle.Light)
  felt.catch(() => {})
}
