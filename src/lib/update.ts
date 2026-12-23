import { registerSW } from 'virtual:pwa-register'

let waiting = false
const update = registerSW({ onNeedRefresh: () => (waiting = true) })

export function applyUpdate() {
  if (waiting) void update(true)
}
