import { adjustedSeconds, boundedGrade, type GapCalculator } from './gapShared'
import { gradientSegments, type GradientSegment } from './gradientSegments'
import type { Section } from './types'

// Relative cost at a signed decimal grade (e.g. -0.20 for a 20% descent).
export function customCost(grade: number) {
  const g = boundedGrade(grade)
  return 1 + 2.666667 * g + 14.814815 * g ** 2
}

// For callers with only summary distances and elevation changes (metres).
// Activity analysis uses the full sequence of grades below.
export type GradeProfile = {
  distance: number
  uphillDistance: number
  downhillDistance: number
  gain: number
  loss: number
}

export function customGap(pace: number, profile: GradeProfile | number) {
  // A single signed grade is the special case used by the curve preview.
  if (typeof profile === 'number') return pace / customCost(profile)
  const { distance, uphillDistance, downhillDistance, gain, loss } = profile
  if (distance <= 0) return 0
  const u = uphillDistance / distance
  const d = downhillDistance / distance
  const uphill = uphillDistance > 0 ? u * customCost(gain / uphillDistance) : 0
  const downhill = downhillDistance > 0 ? d * customCost(-loss / downhillDistance) : 0
  return pace / (uphill + downhill + Math.max(0, 1 - u - d))
}

// A section array represents a fixed route. Reuse its slopes across chart
// queries, laps, terrain filters and splits, even when a query clips a slope.
const profiles = new WeakMap<readonly Section[], GradientSegment[]>()

export class CustomGapCalculator implements GapCalculator {
  private readonly segments: GradientSegment[]
  private index: number
  private equivalentMetres = 0
  private seconds = 0

  constructor(sections: readonly Section[], start: number) {
    let segments = profiles.get(sections)
    if (!segments) {
      segments = gradientSegments(sections)
      profiles.set(sections, segments)
    }
    this.segments = segments
    let lo = 0,
      hi = segments.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (segments[mid].end <= start) lo = mid + 1
      else hi = mid
    }
    this.index = lo
  }

  add(section: Section, start: number, end: number) {
    this.seconds += adjustedSeconds(section, end - start)
    // An input section can straddle a kilometre boundary. Only count the
    // requested overlap, skipping any sections excluded by a terrain filter.
    while (this.index < this.segments.length) {
      const segment = this.segments[this.index]
      const overlap = Math.min(end, segment.end) - Math.max(start, segment.start)
      if (overlap > 0) this.equivalentMetres += overlap * customCost(segment.grade)
      if (segment.end > end) break
      this.index++
    }
  }

  gap() {
    return this.equivalentMetres > 0 ? (this.seconds * 1000) / this.equivalentMetres : 0
  }
}
