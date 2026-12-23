/** Spaced repetition: a Leitner ladder. A card climbs only when it was due, so cramming does not inflate it. */

export type Skill = 'read' | 'listen' | 'write'
export const SKILLS: Skill[] = ['read', 'listen', 'write']

export interface Card {
  box: number
  /** Local day number on which to ask again. */
  due: number
}
export type Cards = Record<string, Card>

/** Days until the next question, by box. */
export const INTERVALS = [0, 1, 2, 4, 8, 16, 32]
/** From this box on a card has survived about a week of gaps, and counts as remembered. */
export const SOLID = 3

export const dayNumber = (d = new Date()) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5)
export const cardId = (ch: string, skill: Skill) => `${ch}:${skill}`

export function grade(card: Card | undefined, ok: boolean, today: number): Card {
  if (!ok) return { box: Math.max(0, (card?.box ?? 0) - 2), due: today }
  if (card && card.due > today) return card
  const box = Math.min((card?.box ?? 0) + 1, INTERVALS.length - 1)
  return { box, due: today + INTERVALS[box]! }
}

export function dueCards(cards: Cards, today: number) {
  return Object.entries(cards)
    .filter(([, c]) => c.due <= today)
    .sort(([, a], [, b]) => a.due - b.due || a.box - b.box)
    .map(([id]) => {
      const [ch, skill] = id.split(':') as [string, Skill]
      return { ch, skill, box: cards[id]!.box }
    })
}

/** Which of reading, listening and writing are remembered; null when the kana was never studied. */
export function mastery(cards: Cards, ch: string): Record<Skill, boolean> | null {
  if (!SKILLS.some((s) => cards[cardId(ch, s)])) return null
  const solid = (s: Skill) => (cards[cardId(ch, s)]?.box ?? 0) >= SOLID
  return { read: solid('read'), listen: solid('listen'), write: solid('write') }
}
