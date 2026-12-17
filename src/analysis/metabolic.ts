import { gradientSegments } from './gradientSegments'
import { re3WattsPerKg } from './re3'
import type { Section } from './types'

// Keep decimal grades throughout the app. Only LCDA uses percentage points.
export function lcdaWattsPerKg(speed: number, grade: number) {
  const g = 100 * grade
  const factor = 1 - 1.05 ** (1 - 1.1 ** (g + 32))
  return 1.44 + 1.94 * speed ** 0.43 + 0.24 * speed ** 4 + 0.34 * speed * g * factor
}

// Heuristic for recordings without explicit gait labels. Cadence in steps/min
// shifts the transition speed by up to 0.3 m/s in either direction.
function transitionSpeed(s: Section, grade: number) {
  const a = s.a.cadence || s.b.cadence
  const b = s.b.cadence || a
  const cadence = a && b ? (a + b) / 2 : 145
  const shift = Math.max(-0.3, Math.min(0.3, (145 - cadence) / 60))
  return Math.max(1, 2 - 3 * Math.max(0, grade) + shift)
}

export function assignMetabolicPower(sections: Section[]) {
  const slopes = gradientSegments(sections)
  let index = 0
  let walking: boolean | undefined
  let pendingSeconds = 0
  let pendingStart = 0
  const pieces: { section: Section; start: number; end: number; grade: number; walking: boolean }[] = []
  for (const section of sections) {
    const speed = section.length / section.seconds
    if (!(speed > 0 && speed <= 12)) {
      walking = undefined
      continue
    }
    while (index < slopes.length && slopes[index].end <= section.a.d) index++
    // A resampled interval can cross a kilometre boundary.
    for (let j = index; j < slopes.length && slopes[j].start < section.b.d; j++) {
      const slope = slopes[j]
      const start = Math.max(slope.start, section.a.d)
      const end = Math.min(slope.end, section.b.d)
      const threshold = transitionSpeed(section, slope.grade)
      const previous = pieces.at(-1)
      if (walking == null || previous?.section.a.part !== section.a.part || speed >= 2.5) {
        // Never feed running spikes into LCDA's fourth-power speed term.
        walking = speed < threshold
        pendingSeconds = 0
      } else if (walking ? speed > threshold + 0.1 : speed < threshold - 0.1) {
        if (!pendingSeconds) pendingStart = pieces.length
        pendingSeconds += (end - start) / speed
        if (pendingSeconds >= 10) {
          walking = !walking
          // Backdate confirmed transitions to the first supporting sample.
          for (let k = pendingStart; k < pieces.length; k++) pieces[k].walking = walking
          pendingSeconds = 0
        }
      } else pendingSeconds = 0
      pieces.push({ section, start, end, grade: slope.grade, walking })
    }
  }
  for (const { section, start, end, grade, walking } of pieces) {
    const speed = section.length / section.seconds
    const wattsPerKg = walking ? lcdaWattsPerKg(speed, grade) : re3WattsPerKg(speed, grade)
    section.metabolic ??= []
    section.metabolic.push({ start, end, walking, wattsPerKg })
  }
}

export function gaitReport(sections: Section[]) {
  const run = { seconds: 0, distance: 0, joulesPerKg: 0 }
  const walk = { ...run }
  const spans: { start: number; end: number; walking: boolean }[] = []
  for (const s of sections) {
    if (!s.metabolic) continue
    for (const p of s.metabolic) {
      const group = p.walking ? walk : run
      const length = p.end - p.start
      const seconds = s.seconds * (length / s.length)
      group.seconds += seconds
      group.distance += length
      group.joulesPerKg += seconds * p.wattsPerKg
      const last = spans.at(-1)
      if (last?.walking === p.walking && last.end === p.start) last.end = p.end
      else spans.push({ start: p.start, end: p.end, walking: p.walking })
    }
  }
  return { run, walk, spans }
}
