import { useCallback, useEffect, useRef, useState } from 'react'
import { SONGS, context, load, playBuffer, stopAll, unlock, type Note } from '../lib/audio'

export interface Part {
  from: number
  to: number
  voice: boolean
}

/** Plays parts of a song back to back, and follows which note is being sung. */
export function useSong(id: string) {
  const song = SONGS[id]!
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'failed'>('idle')
  const [part, setPart] = useState(-1)
  const [note, setNote] = useState<Note | null>(null)
  const [line, setLine] = useState(-1)
  const time = useRef(0)
  const frame = useRef(0)
  const job = useRef(0)
  const voices = useRef<GainNode[]>([])
  const muted = useRef(false)

  const stop = useCallback(() => {
    job.current++
    cancelAnimationFrame(frame.current)
    stopAll()
    voices.current = []
    setState('idle')
    setNote(null)
  }, [])

  const play = useCallback(
    async (parts: Part[]) => {
      stop()
      unlock()
      const mine = ++job.current
      setState('loading')
      try {
        const [voice, band] = await Promise.all([load(`songs/${id}-voice.mp3`), load(`songs/${id}-band.mp3`)])
        if (mine !== job.current) return
        const c = context()
        let at = c.currentTime + 0.12
        const plan = parts.map((p) => {
          const begin = at
          const opts = { at, offset: p.from, duration: p.to - p.from }
          voices.current.push(playBuffer(voice, { ...opts, gain: p.voice && !muted.current ? 1 : 0 }).gain)
          playBuffer(band, opts)
          at += p.to - p.from
          return { ...p, begin, end: at }
        })
        setState('playing')
        const tick = () => {
          if (mine !== job.current) return
          const now = c.currentTime - (c.outputLatency || 0)
          const i = plan.findIndex((p) => now < p.end)
          if (i < 0) {
            stop()
            time.current = 0
            setPart(-1)
            setLine(-1)
            return
          }
          const t = plan[i]!.from + Math.max(0, now - plan[i]!.begin)
          time.current = t
          const l = song.lines.findLastIndex((x) => t >= x.start - 0.1)
          setPart(i)
          setLine(l)
          setNote(song.lines[l]?.notes.find((n) => t >= n.s && t < n.e - 0.04) ?? null)
          frame.current = requestAnimationFrame(tick)
        }
        tick()
      } catch {
        if (mine === job.current) setState('failed')
      }
    },
    [id, song, stop],
  )

  const setVoice = (on: boolean) => {
    muted.current = !on
    for (const g of voices.current) {
      g.gain.cancelScheduledValues(0)
      g.gain.setTargetAtTime(on ? 1 : 0, context().currentTime, 0.03)
    }
  }

  useEffect(() => stop, [stop])
  return { song, state, part, note, line, time, play, stop, setVoice }
}
