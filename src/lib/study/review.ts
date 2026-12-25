import { REVIEW_SIZE } from '../lesson'
import { dayNumber } from '../srs'
import { getState } from '../store'
import { LEVELS, loadLevel, loadScenes, wordItem } from './content'
import { buildStudyReview, itemsOf, type StudyEx } from './exam'
import { buildLifeReview, type LifeStep } from './life'
import type { Study } from './state'
import { dropCards } from './store'
import type { Level } from './types'

/** Cards of one area that are due today. */
const dueAt = ({ cards }: Study, area: Level | 'life') => Object.entries(cards).filter(([id, c]) => id.startsWith(`${area}|`) && c.due <= dayNumber()).length
export const examDue = (study: Study) => LEVELS.reduce((n, l) => n + dueAt(study, l), 0)
export const lifeDue = (study: Study) => dueAt(study, 'life')

/** The next round of what is due; cards for what is no longer taught go first. */
export async function examReview(): Promise<StudyEx[]> {
  const levels = await Promise.all(LEVELS.filter((l) => dueAt(getState().study, l)).map(loadLevel))
  for (const d of levels) dropCards(d.level, (item) => itemsOf(d).has(item))
  return buildStudyReview(getState().study.cards, dayNumber(), levels)
}
export async function lifeReview(): Promise<LifeStep[]> {
  const scenes = await loadScenes('all')
  const taught = new Set(scenes.flatMap((s) => s.words.map((w) => wordItem('life', w))))
  dropCards('life', (item) => taught.has(item))
  return buildLifeReview(getState().study.cards, dayNumber(), scenes, Math.random, REVIEW_SIZE)
}
