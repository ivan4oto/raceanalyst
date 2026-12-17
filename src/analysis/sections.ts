import { altitudeFactor, createGapCalculator, type GapFormula } from './gap'
import type { Route, Section, Stats, Terrain } from './types'

export function makeSections(route: Route, altitude: boolean, formula: GapFormula) {
  const sections: Section[] = []
  for (const part of route.parts) {
    for (let i = 1; i < part.length; i++) {
      const a = part[i - 1],
        b = part[i]
      const length = b.d - a.d,
        rise = b.z - a.z,
        grade = rise / length,
        seconds = b.t - a.t
      const terrain = grade > 0.03 ? 'Climbing' : grade < -0.03 ? 'Descending' : 'Flat'
      const altitudeScale = altitude ? altitudeFactor((a.z + b.z) / 2) : 1
      const hr = a.hr && b.hr ? (a.hr + b.hr) / 2 : (a.hr ?? b.hr)
      sections.push({
        a,
        b,
        length,
        rise,
        grade,
        seconds,
        terrain,
        formula,
        altitudeFactor: altitudeScale,
        hr,
      })
    }
  }
  return sections
}

// Weight partial sections at the exact distance boundaries, including the final split.
export function aggregate(sections: Section[], start: number, end: number, terrain?: Terrain): Stats {
  let distance = 0,
    seconds = 0,
    gain = 0,
    loss = 0,
    beats = 0,
    recorded = 0,
    hrMetres = 0,
    hrDistance = 0
  const calculator = createGapCalculator(sections, start)
  let lo = 0,
    hi = sections.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (sections[mid].b.d <= start) lo = mid + 1
    else hi = mid
  }
  for (let i = lo; i < sections.length && sections[i].a.d < end; i++) {
    const s = sections[i]
    if (terrain && terrain !== s.terrain) continue
    const cursor = Math.max(start, s.a.d)
    const limit = Math.min(end, s.b.d)
    const len = limit - cursor
    const f = len / s.length
    distance += len
    seconds += s.seconds * f
    gain += Math.max(0, s.rise * f)
    loss += Math.max(0, -s.rise * f)
    calculator.add(s, cursor, limit)
    if (s.hr) {
      const weight = s.seconds * f
      beats += s.hr * weight
      recorded += weight
      hrMetres += s.hr * len
      hrDistance += len
    }
  }
  return {
    start,
    end,
    distance,
    seconds,
    gain,
    loss,
    pace: (seconds * 1000) / distance,
    gap: calculator.gap({ distance, gain, loss }),
    vam: ((gain - loss) * 3600) / seconds,
    grade: (gain - loss) / distance,
    hr: recorded ? beats / recorded : hrDistance ? hrMetres / hrDistance : undefined,
  }
}

export function splits(sections: Section[], distance: number, step = 1000) {
  return Array.from({ length: Math.ceil(distance / step - 1e-10) }, (_, i) =>
    aggregate(sections, i * step, Math.min(distance, (i + 1) * step)),
  )
}
