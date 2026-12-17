import { customGap, CustomGapCalculator } from './customGap'
import { minettiGap, MinettiGapCalculator } from './minettiGap'
import type { GapCalculator } from './gapShared'
import type { Section } from './types'

export { customCost, customGap, type GradeProfile } from './customGap'
export { minettiGap, MinettiSplitCost, runningCost } from './minettiGap'

export const formulaNames = { custom: 'Custom', minetti: 'Minetti' } as const
export type GapFormula = keyof typeof formulaNames
export const DEFAULT_GAP: GapFormula = 'custom'

export function createGapCalculator(sections: readonly Section[], start: number): GapCalculator {
  return sections[0]?.formula === 'minetti'
    ? new MinettiGapCalculator(start)
    : new CustomGapCalculator(sections, start)
}

// Approximate fractional running speed loss, capped to limit extrapolation.
export function altitudeFactor(metres: number) {
  return 1 - 0.033 * Math.min(3, Math.max(0, metres / 1000))
}

// One-way conversion for a single grade.
export function flatEquivalent(
  seconds: number,
  grade: number,
  altitude?: number,
  formula: GapFormula = DEFAULT_GAP,
) {
  const adjusted = seconds * (altitude === undefined ? 1 : altitudeFactor(altitude))
  return formula === 'minetti' ? minettiGap(adjusted, grade) : customGap(adjusted, grade)
}
