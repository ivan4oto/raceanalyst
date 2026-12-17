import type { Section } from './types'

export type GradientSegment = { start: number; end: number; grade: number }

const minLength = 30 // metres
const gradeChange = 0.03 // three percentage points
const reversalThreshold = 0.005 // ignore sign changes close to level

function similar(a: number, b: number, reversalLimit: number) {
  const reversal = a * b < 0 && Math.min(Math.abs(a), Math.abs(b)) >= reversalLimit
  // Keep exact 3-point changes even after floating-point averaging.
  return !reversal && Math.abs(a - b) < gradeChange - 1e-10
}

function merge(a: GradientSegment, b: GradientSegment): GradientSegment {
  const rise = (a.end - a.start) * a.grade + (b.end - b.start) * b.grade
  return { start: a.start, end: b.end, grade: rise / (b.end - a.start) }
}

// Within one kilometre (~50 samples), merge the closest pair involving a
// short run first. Prefer the same direction on either side of a summit.
// This avoids sweeping a sequence of short transitions into the first slope.
function consolidate(runs: GradientSegment[], output: GradientSegment[]) {
  while (runs.length > 1) {
    let best = -1
    let bestDifference = Infinity
    let bestReverses = true
    for (let i = 0; i + 1 < runs.length; i++) {
      const a = runs[i],
        b = runs[i + 1]
      if (a.end - a.start >= minLength && b.end - b.start >= minLength) continue
      const reverses = a.grade * b.grade < 0
      const difference = Math.abs(a.grade - b.grade)
      if (reverses === bestReverses ? difference < bestDifference : !reverses) {
        best = i
        bestDifference = difference
        bestReverses = reverses
      }
    }
    if (best < 0) break
    runs.splice(best, 2, merge(runs[best], runs[best + 1]))
  }
  // Absorbing noise can bring neighbouring runs back within tolerance.
  let current = runs[0]
  for (let i = 1; i < runs.length; i++) {
    if (similar(current.grade, runs[i].grade, reversalThreshold)) current = merge(current, runs[i])
    else {
      output.push(current)
      current = runs[i]
    }
  }
  if (current) output.push(current)
}

// All consumers share one slope profile for a fixed section array.
const profiles = new WeakMap<readonly Section[], GradientSegment[]>()

export function gradientSegments(sections: readonly Section[]): GradientSegment[] {
  const cached = profiles.get(sections)
  if (cached) return cached
  const output: GradientSegment[] = []
  let runs: GradientSegment[] = []
  let previous: Section | undefined
  for (const section of sections) {
    let start = section.a.d
    if (previous && (previous.a.part !== section.a.part || previous.b.d !== start)) {
      consolidate(runs, output)
      runs = []
    }
    while (start < section.b.d) {
      const boundary = (Math.floor(start / 1000) + 1) * 1000
      const end = Math.min(section.b.d, boundary)
      const sample = { start, end, grade: section.grade }
      const last = runs.at(-1)
      // Preserve every turn initially. Assess small reversals after grouping,
      // so a nearly level sample at a summit doesn't move the boundary.
      if (last && similar(last.grade, sample.grade, 0)) runs[runs.length - 1] = merge(last, sample)
      else runs.push(sample)
      if (end === boundary) {
        consolidate(runs, output)
        runs = []
      }
      start = end
    }
    previous = section
  }
  consolidate(runs, output)
  profiles.set(sections, output)
  return output
}
