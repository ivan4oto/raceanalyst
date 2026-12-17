import { customGap, CustomGapCalculator } from './customGap'
import type { GapCalculator } from './gapShared'
import type { Section } from './types'

export { customCost, customGap, type GradeProfile } from './customGap'

export function createGapCalculator(sections: readonly Section[], start: number): GapCalculator {
  return new CustomGapCalculator(sections, start)
}

// Approximate fractional running speed loss, capped to limit extrapolation.
export function altitudeFactor(metres: number) {
  return 1 - 0.033 * Math.min(3, Math.max(0, metres / 1000))
}

// One-way conversion for a single grade.
export function flatEquivalent(seconds: number, grade: number, altitude?: number) {
  return customGap(seconds * (altitude === undefined ? 1 : altitudeFactor(altitude)), grade)
}
