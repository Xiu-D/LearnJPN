import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { cue, say } from '../lib/audio'
import { star, useStore } from '../lib/store'
import { Fox, type Mood } from './Fox'
import { Flame } from './shrine'

const PATHS = {
  close: 'M6 6l12 12M18 6L6 18',
  play: 'M8 5.5v13l11-6.5z',
  pause: 'M8 5.5v13M16 5.5v13',
  back: 'M15 5l-7 7 7 7',
  sound: 'M4 9.5v5h3.5L12 18V6L7.5 9.5zM15.5 9a4.2 4.2 0 010 6M18 6.5a8 8 0 010 11',
  mic: 'M12 4a2.8 2.8 0 00-2.8 2.8v4.4a2.8 2.8 0 005.6 0V6.8A2.8 2.8 0 0012 4zM6 11.5a6 6 0 0012 0M12 17.5V20',
  gear: 'M5 7h8M17 7h2M5 17h2M11 17h8M15 4.8v4.4M9 14.8v4.4',
  learn: 'M2.800 4.500q9.200 2.600 18.400 0M4.500 10.500h15M7.500 6.300L6.500 20M16.500 6.300l1 13.700',
  chart: 'M9 3.500h6M9 20.500h6M8 6.500h8a3.500 3.500 0 013.500 3.500v4a3.500 3.500 0 01-3.500 3.500H8A3.500 3.500 0 014.500 14v-4A3.500 3.500 0 018 6.500zM4.700 12h14.600',
  exam: 'M6 3.500h12v17H6zM9 3.500v17M12.500 8.500h2.800v4h-2.800zM12.500 16h2.800',
  life: 'M3 5h18M5 5v9.500q1.800 1.400 3.500 0 1.700 1.400 3.500 0 1.800 1.400 3.500 0 1.700 1.400 3.500 0V5M12 5v9.500M7 19.500h10',
  song: 'M9 17.500V6l10-2v11.500M9 17.500a2.500 2.500 0 11-5 0 2.500 2.500 0 015 0zM19 15.500a2.500 2.500 0 11-5 0 2.500 2.500 0 015 0z',
  review: 'M19.500 12a7.500 7.500 0 11-2.400-5.500M19.500 4v4h-4',
  share: 'M12 15V4M8.500 7L12 3.500 15.500 7M7 11H5.500v9h13v-9H17',
  next: 'M9.500 5.500L16 12l-6.500 6.500',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  find: 'M10.500 4a6.500 6.500 0 100 13 6.500 6.500 0 000-13zM15.300 15.300L20 20',
  star: 'M12 3.600l2.600 5.300 5.800.800-4.200 4.100 1 5.800-5.200-2.700-5.200 2.700 1-5.800-4.200-4.100 5.800-.800z',
}
/** A box of settings with its name on top. Not a fieldset: Safari lets its legend stick out of the top. */
export function Group({ name, className = '', children }: { name: string; className?: string; children: ReactNode }) {
  const id = useId()
  return (
    <div className={`group ${className}`} role="group" aria-labelledby={id}>
      <div className="group-name" id={id}>
        {name}
      </div>
      {children}
    </div>
  )
}
export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg viewBox="0 0 24 24" className="icon" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
)

export const SayButton = ({ text, big }: { text: string; big?: boolean }) => (
  <button className={`round ${big ? 'round-big' : ''}`} aria-label="播放發音" onClick={() => void say(text)}>
    <Icon name="sound" />
  </button>
)

/** Keeps something for later: the dictionary lists what has a star and can ask about it. `keys` are from study/content.ts. */
export function StarButton({ keys, name }: { keys: string[]; name: string }) {
  const { stars } = useStore()
  const on = keys.some((k) => k in stars)
  return (
    <button className="round star" aria-label={`收藏「${name}」`} aria-pressed={on} onClick={() => (cue('tap'), star(keys, !on))}>
      <Icon name="star" />
    </button>
  )
}

/** Opens the dictionary; App says how. */
export const Finder = createContext<() => void>(() => {})
export const FindButton = () => (
  <button className="round" aria-label="查單字" onClick={useContext(Finder)}>
    <Icon name="find" />
  </button>
)

/** The browser's own dialog, so focus, Escape and VoiceOver behave. */
export function useDialog() {
  const ref = useRef<HTMLDialogElement>(null)
  const settling = useSettling(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => {
      d.close()
      // All that lay below it, the tabs too, is new to the finger that closed it.
      document.body.classList.add('settling')
      setTimeout(() => document.body.classList.remove('settling'), SETTLE)
    }
  }, [])
  return { ref, settling }
}

/** A bottom sheet. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const { ref, settling } = useDialog()
  return (
    <dialog ref={ref} className={`sheet ${settling}`} aria-label={title} onCancel={(e) => (e.preventDefault(), onClose())} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="sheet-in">
        <header>
          <h2>{title}</h2>
          <button className="round" aria-label="關閉" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

const NOTHING = Symbol()
const SETTLE = 450
/**
 * A class that keeps what has just appeared from being touched for a moment: the second tap of two was meant for what was
 * there before. `at` names what is on the screen. It has to be the same value as long as that is the same page: a new
 * object on every render would keep the page shut. Keys are not held up.
 */
export function useSettling(at: unknown) {
  const [seen, setSeen] = useState<unknown>(NOTHING)
  useEffect(() => {
    const t = setTimeout(() => setSeen(at), SETTLE)
    return () => clearTimeout(t)
  }, [at])
  return Object.is(seen, at) ? '' : 'settling'
}
/** How the last answer went, and how many were right in a row. */
export const Cheer = createContext<{ mood: Mood; streak: number; beat: number }>({ mood: 'still', streak: 0, beat: 0 })

/** The fox looks over the edge of the answers. One flame joins it for every right answer in a row, five at most. */
export function Buddy() {
  const { mood, streak, beat } = useContext(Cheer)
  return (
    <span className={`buddy buddy-${mood}`} aria-hidden="true">
      <span className="buddy-fox" key={mood === 'still' ? 'still' : beat}>
        <Fox mood={mood} color="var(--field)" />
        <svg viewBox="0 0 40 10" className="buddy-paws">
          <ellipse cx="9" cy="5" rx="8" ry="4.6" />
          <ellipse cx="31" cy="5" rx="8" ry="4.6" />
        </svg>
      </span>
      {Array.from({ length: Math.min(5, streak) }, (_, i) => (
        <span key={i} className="buddy-fire" data-spot={i}>
          <Flame />
        </span>
      ))}
    </span>
  )
}
