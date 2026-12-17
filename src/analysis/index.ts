import { makeSections, aggregate, splits } from './sections'
import { climbs, descents } from './hills'
import { recordedLaps, sensorReport } from './sensors'
import { summarize } from './summary'
import { DEFAULT_GAP, type GapFormula } from './gap'
import type { Route } from './types'

export function analyze(route: Route, altitude: boolean, formula: GapFormula = DEFAULT_GAP) {
  const sections = makeSections(route, altitude && route.elevated, formula)
  return {
    route,
    formula,
    sensors: sensorReport(route),
    laps: recordedLaps(route, sections),
    sections,
    stats: aggregate(sections, 0, route.distance),
    splits: splits(sections, route.distance),
    climbs: climbs(route.parts, sections),
    descents: descents(route.parts, sections),
    summary: summarize(route, sections),
    altitude: altitude && route.elevated,
  }
}
export type Analysis = ReturnType<typeof analyze>
