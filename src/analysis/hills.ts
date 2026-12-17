import { aggregate } from './sections'
import type { Point, Section } from './types'

// Hysteresis preserves sustained hills through minor reversals. The threshold
// for ending an effort is smaller than the minimum qualifying vertical change.
function findHills(parts: Point[][], sections: Section[], direction: 1 | -1) {
  return parts.flatMap((part) => {
    const runs: [Point, Point][] = []
    let base = part[0],
      peak = base,
      checkpoint = base
    const commit = () => {
      const rise = (peak.z - base.z) * direction,
        length = peak.d - base.d
      if (rise >= 15 && length >= 100 - 1e-6 && rise / length >= 0.03) runs.push([base, peak])
    }
    for (const p of part) {
      if ((p.z - peak.z) * direction > 1e-6) peak = p
      // Do not dilute VAM by including long level approaches or summits.
      if ((p.z - checkpoint.z) * direction >= 2 - 1e-6) checkpoint = p
      if (
        (p.z - base.z) * direction <= 1e-6 ||
        (peak.z - p.z) * direction >= 8 ||
        p.d - checkpoint.d > 200
      ) {
        commit()
        checkpoint = base = peak = p
      }
    }
    commit()
    return runs.map(([a, b]) => {
      const middle = (a.d + b.d) / 2
      return {
        ...aggregate(sections, a.d, b.d),
        first: aggregate(sections, a.d, middle).vam,
        second: aggregate(sections, middle, b.d).vam,
      }
    })
  })
}

export const climbs = (parts: Point[][], sections: Section[]) => findHills(parts, sections, 1)
export const descents = (parts: Point[][], sections: Section[]) => findHills(parts, sections, -1)
