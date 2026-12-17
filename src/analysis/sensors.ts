import { sensorKeys, type Sensor } from './device'
import type { Route, Point, Section } from './types'
import { aggregate } from './sections'

// Keep the original sampling rate for sensor summaries. Use the share of
// moving time inside the requested distance range and never treat gaps as zero.
function firstAfter(part: Point[], start: number) {
  let lo = 1,
    hi = part.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (part[mid].d <= start) lo = mid + 1
    else hi = mid
  }
  return lo
}

export function sensorRange(route: Route, key: Sensor | 'hr' | 'z', start: number, end: number) {
  // Elevation follows the smoothed profile and is averaged over distance.
  const parts = key === 'z' ? route.parts : route.samples
  const byTime = route.timed && key !== 'z'
  let total = 0,
    weight = 0,
    possible = 0,
    peak = -Infinity
  for (const part of parts) {
    for (let i = firstAfter(part, start); i < part.length && part[i - 1].d < end; i++) {
      const a = part[i - 1],
        b = part[i]
      const v0 = a[key],
        v1 = b[key]
      const x = Math.max(0, (start - a.d) / (b.d - a.d)),
        y = Math.min(1, (end - a.d) / (b.d - a.d))
      const w = (byTime ? b.t - a.t : b.d - a.d) * (y - x)
      possible += w
      if (v0 == null && v1 == null) continue
      const left = v0 ?? v1!,
        right = v1 ?? v0!
      const lo = left + (right - left) * x,
        hi = left + (right - left) * y
      total += (w * (lo + hi)) / 2
      weight += w
      peak = Math.max(peak, lo, hi)
    }
  }
  return {
    coverage: possible ? weight / possible : 0,
    avg: weight ? total / weight : undefined,
    peak: Number.isFinite(peak) ? peak : undefined,
  }
}

export function sensorReport(route: Route) {
  if (!route.device) return []
  const d = route.distance
  return sensorKeys.flatMap((key) => {
    const { avg, peak } = sensorRange(route, key, 0, d)
    if (peak == null) return []
    const early = sensorRange(route, key, 0, d / 2),
      late = sensorRange(route, key, d / 2, d)
    return [
      {
        key,
        avg,
        peak,
        first: early.avg,
        second: late.avg,
        comparable: early.coverage >= 0.8 && late.coverage >= 0.8,
      },
    ]
  })
}

export function recordedLaps(route: Route, sections: Section[]) {
  const laps = route.device?.laps ?? []
  if (!laps.length) return []
  const atTime = (time: number) => {
    for (const part of route.samples) {
      if (part.at(-1)!.time! < time) continue
      const index = part.findIndex((p) => p.time! >= time)
      if (index === 0) return part[0].d
      if (index > 0) {
        const prev = part[index - 1],
          next = part[index]
        return prev.d + ((next.d - prev.d) * (time - prev.time!)) / (next.time! - prev.time!)
      }
    }
    return route.distance
  }
  let start = 0
  return laps.map((lap, i) => {
    const next = laps[i + 1]
    const end = next
      ? Math.max(
          start,
          Math.min(
            route.distance,
            lap.distance != null
              ? start + lap.distance
              : route.timed && next.start != null
                ? atTime(next.start)
                : start,
          ),
        )
      : route.distance
    const stats = aggregate(sections, start, end)
    const seconds = lap.seconds ?? stats.seconds
    const distance = lap.distance ?? stats.distance
    const row = {
      ...lap,
      start,
      end,
      seconds,
      distance,
      pace: distance ? (seconds * 1000) / distance : 0,
      metabolicWPerKg: stats.metabolicWPerKg,
      hr: lap.hr ?? stats.hr,
      cadence: lap.cadence ?? sensorRange(route, 'cadence', start, end).avg,
      power: lap.power ?? sensorRange(route, 'power', start, end).avg,
    }
    start = end
    return row
  })
}
