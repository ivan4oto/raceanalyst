import type { Section, Stats } from './types'

export type GapTotals = Pick<Stats, 'distance' | 'gain' | 'loss'>

export interface GapCalculator {
  // Sections arrive in route order, clipped to the requested range in metres.
  add(section: Section, start: number, end: number): void
  gap(totals: GapTotals): number
}

export function adjustedSeconds(section: Section, length: number) {
  return section.seconds * section.altitudeFactor * (length / section.length)
}

export const boundedGrade = (grade: number) => Math.max(-0.45, Math.min(0.45, grade))
