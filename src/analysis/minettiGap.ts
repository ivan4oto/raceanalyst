import { adjustedSeconds, boundedGrade, type GapCalculator, type GapTotals } from './gapShared'
import type { Section } from './types'

// Minetti et al., J Appl Physiol 2002. Grade is a ratio, cost is J/kg/m.
export function runningCost(grade: number) {
  const i = boundedGrade(grade)
  return 3.6 + i * (19.5 + i * (46.3 + i * (-43.3 + i * (-30.4 + i * 155.4))))
}

export function minettiGap(pace: number, grade: number) {
  return (pace * 3.6) / runningCost(grade)
}

// Accumulate the excess cost above level running in equivalent metres.
// The matched part of the climb and descent incurs a time penalty. Only
// the unmatched part uses the one-way conversion from the grade curves.
export class MinettiSplitCost {
  private length = 0
  private seconds = 0
  private gain = 0
  private loss = 0
  private uphill = 0
  private downhill = 0

  add(length: number, grade: number, seconds: number) {
    const rise = length * grade
    const cost = runningCost(grade) / 3.6
    this.length += length
    this.seconds += seconds
    if (rise > 0) {
      this.gain += rise
      this.uphill += length * (cost - 1)
    } else if (rise < 0) {
      this.loss -= rise
      this.downhill += length * (cost - 1)
    }
  }

  adjustedSeconds() {
    if (!this.length) return 0
    const matched = Math.min(this.gain, this.loss)
    const pairedUp = this.gain ? this.uphill * (matched / this.gain) : 0
    const pairedDown = this.loss ? this.downhill * (matched / this.loss) : 0
    const penalty = Math.max(0, pairedUp + pairedDown)
    const residual = this.uphill - pairedUp + (this.downhill - pairedDown)
    return (this.seconds * (this.length + penalty)) / (this.length + residual)
  }
}

// Apply the mixed-terrain penalty separately for each route kilometre.
export class MinettiGapCalculator implements GapCalculator {
  private block = new MinettiSplitCost()
  private seconds = 0
  private boundary: number

  constructor(start: number) {
    this.boundary = (Math.floor(start / 1000) + 1) * 1000
  }

  add(section: Section, start: number, end: number) {
    let cursor = start
    while (cursor < end) {
      if (cursor >= this.boundary) {
        this.seconds += this.block.adjustedSeconds()
        this.block = new MinettiSplitCost()
        this.boundary = (Math.floor(cursor / 1000) + 1) * 1000
      }
      const next = Math.min(this.boundary, end)
      const length = next - cursor
      this.block.add(length, section.grade, adjustedSeconds(section, length))
      cursor = next
    }
  }

  gap({ distance }: GapTotals) {
    return ((this.seconds + this.block.adjustedSeconds()) * 1000) / distance
  }
}
