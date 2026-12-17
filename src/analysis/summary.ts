import { aggregate, splits } from './sections'
import type { Route, Section, Terrain } from './types'

function median(values: number[]) {
  const sorted = values.slice().sort((a, b) => a - b)
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2
}
const terrains: Terrain[] = ['Climbing', 'Flat', 'Descending']

export function summarize(route: Route, sections: Section[]) {
  const d = route.distance
  const windows = splits(sections, d, d / 10)
  const first = aggregate(sections, 0, d / 2)
  const second = aggregate(sections, d / 2, d)
  const metric = route.elevated ? 'gap' : 'pace'
  const halfChange = second[metric] / first[metric] - 1
  // Theil–Sen slope across deciles, scaled to the separation of half midpoints.
  // A single fast closing decile affects only 9 of 45 pairwise slopes.
  const values = windows.map((w) => w[metric])
  const slopes = values.flatMap((v, i) => values.slice(i + 1).map((w, j) => (w - v) / (j + 1)))
  const trend = (median(slopes) * 5) / median(values)
  const finishChange = values[9] / aggregate(sections, 0, d * 0.9)[metric] - 1
  const terrain = route.elevated
    ? terrains
        .map((kind) => {
          const early = aggregate(sections, 0, d / 2, kind)
          const late = aggregate(sections, d / 2, d, kind)
          const weight = Math.min(early.distance, late.distance)
          const change =
            weight >= Math.max(100, d * 0.02) && early.gap > 0 && late.gap > 0
              ? late.gap / early.gap - 1
              : undefined
          const opening = aggregate(sections, 0, d / 3, kind)
          const closing = aggregate(sections, (2 * d) / 3, d, kind)
          const thirdChange =
            Math.min(opening.distance, closing.distance) >= Math.max(100, d * 0.02) &&
            opening.gap > 0 &&
            closing.gap > 0
              ? closing.gap / opening.gap - 1
              : undefined
          return {
            kind,
            early,
            late,
            change,
            thirdChange,
            weight,
            total: aggregate(sections, 0, d, kind),
          }
        })
        .filter((t) => t.total.distance > 0)
    : []
  const comparable = terrain.filter((t) => t.change !== undefined)
  const overlap = comparable.reduce((s, t) => s + t.weight, 0)
  const matched =
    overlap > d * 0.15 ? comparable.reduce((s, t) => s + t.weight * t.change!, 0) / overlap : undefined
  const consistent = (sign: number) =>
    sign * trend > 0.02 && sign * halfChange > 0.02 && (matched == null || sign * matched > 0)
  let label = 'Mixed pacing'
  if (!route.timed) label = 'Route overview'
  else if (d < 500 || route.recordedIntervals < 10 || values.some((v) => !(v > 0)))
    label = 'Limited pacing data'
  else if (consistent(-1)) label = 'Progressive pacing'
  else if (consistent(1)) label = 'Pace dropped off'
  else if (
    Math.abs(trend) <= 0.02 &&
    Math.abs(halfChange) <= 0.02 &&
    (matched == null || Math.abs(matched) <= 0.03)
  )
    label = 'Steady pacing'
  return { label, first, second, halfChange, trend, finishChange, terrain, matched, windows }
}
