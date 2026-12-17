import { altitudeFactor, createGapCalculator } from './gap'
import { assignMetabolicPower } from './metabolic'
import type { Route, Section, Stats, Terrain } from './types'

export function makeSections(route: Route, altitude: boolean) {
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
        altitudeFactor: altitudeScale,
        hr,
      })
    }
  }
  if (route.timed && route.elevated) assignMetabolicPower(sections)
  return sections
}

// Weight partial sections at the exact distance boundaries, including the final split.
export function aggregate(sections: Section[], start: number, end: number, terrain?: Terrain): Stats {
  let distance = 0,
    seconds = 0,
    gain = 0,
    loss = 0,
    joulesPerKg = 0,
    metabolicSeconds = 0,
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
    const weight = s.seconds * f
    seconds += weight
    gain += Math.max(0, s.rise * f)
    loss += Math.max(0, -s.rise * f)
    calculator.add(s, cursor, limit)
    if (s.metabolic)
      for (const piece of s.metabolic) {
        const overlap = Math.min(limit, piece.end) - Math.max(cursor, piece.start)
        if (overlap <= 0) continue
        const time = s.seconds * (overlap / s.length)
        joulesPerKg += piece.wattsPerKg * time
        metabolicSeconds += time
      }
    if (s.hr) {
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
    metabolicWPerKg: metabolicSeconds ? joulesPerKg / metabolicSeconds : undefined,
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
