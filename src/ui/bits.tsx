import { useEffect, useRef } from 'react'
import { say } from '../lib/audio'

const PATHS = {
  close: 'M6 6l12 12M18 6L6 18',
  play: 'M8 5.5v13l11-6.5z',
  pause: 'M8 5.5v13M16 5.5v13',
  back: 'M15 5l-7 7 7 7',
  sound: 'M4 9.5v5h3.5L12 18V6L7.5 9.5zM15.5 9a4.2 4.2 0 010 6M18 6.5a8 8 0 010 11',
  mic: 'M12 4a2.8 2.8 0 00-2.8 2.8v4.4a2.8 2.8 0 005.6 0V6.8A2.8 2.8 0 0012 4zM6 11.5a6 6 0 0012 0M12 17.5V20',
  gear: 'M5 7h8M17 7h2M5 17h2M11 17h8M15 4.8v4.4M9 14.8v4.4',
  learn: 'M4.8 3.8L9 7q3-.9 6 0l4.200-3.200q1.500 5 .6 8.700-1.300 6-7.800 7.500-6.500-1.500-7.800-7.500-.9-3.700.6-8.700zM9 12.300h.01M15 12.300h.01M10.800 16.200q1.200 1 2.400 0',
  chart: 'M4.500 4.500h6v6h-6zM13.500 4.500h6v6h-6zM4.500 13.500h6v6h-6zM13.500 13.500h6v6h-6z',
  song: 'M9 17.500V6l10-2v11.500M9 17.500a2.500 2.500 0 11-5 0 2.500 2.500 0 015 0zM19 15.500a2.500 2.500 0 11-5 0 2.500 2.500 0 015 0z',
  review: 'M19.500 12a7.500 7.500 0 11-2.400-5.500M19.500 4v4h-4',
  share: 'M12 15V4M8.500 7L12 3.500 15.500 7M7 11H5.500v9h13v-9H17',
  check: 'M5 12.500l4.500 4.500L19 7.500',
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

/** A bottom sheet on the browser's own dialog, so focus, Escape and VoiceOver behave. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={(e) => (e.preventDefault(), onClose())} onClick={(e) => e.target === ref.current && onClose()}>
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
