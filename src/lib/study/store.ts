import { dayNumber, grade } from '../srs'
import { getState, setState, useStore } from '../store'
import type { Study } from './state'

export const useStudy = () => useStore().study
export const setStudy = (change: Partial<Study> | ((s: Study) => Partial<Study>)) => setState((s) => ({ study: { ...s.study, ...(typeof change === 'function' ? change(s.study) : change) } }))

/** One answer. `card` is null for what grades nothing: a second try, or a passage. */
export function answeredStudy(card: string | null, ok: boolean) {
  const today = dayNumber()
  setState((s) => ({
    days: { ...s.days, [today]: (s.days[today] ?? 0) + 1 },
    ...(card ? { study: { ...s.study, cards: { ...s.study.cards, [card]: grade(s.study.cards[card], ok, today) } } } : {}),
  }))
}
export const finishStep = (id: string, percent = 100) => setStudy((s) => ({ done: { ...s.done, [id]: Math.max(s.done[id] ?? 0, Math.round(percent)) }, when: { [id]: dayNumber(), ...s.when } }))
export const finishMock = (id: string, points: number) =>
  setStudy((s) => ({ mocks: { ...s.mocks, [id]: { day: dayNumber(), last: Math.round(points), best: Math.max(s.mocks[id]?.best ?? 0, Math.round(points)) } } }))
export const stepDone = (id: string) => id in getState().study.done
