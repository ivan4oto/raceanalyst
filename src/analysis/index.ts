import { gaitReport } from './metabolic'
import { makeSections, aggregate, splits } from './sections'
import { climbs, descents } from './hills'
import { recordedLaps, sensorReport } from './sensors'
import { summarize } from './summary'
import type { Route } from './types'

export function analyze(route: Route, altitude: boolean) {
  const sections = makeSections(route, altitude && route.elevated)
  return {
    route,
    sensors: sensorReport(route),
    laps: recordedLaps(route, sections),
    sections,
    gait: gaitReport(sections),
    stats: aggregate(sections, 0, route.distance),
    splits: splits(sections, route.distance),
    climbs: climbs(route.parts, sections),
    descents: descents(route.parts, sections),
    summary: summarize(route, sections),
    altitude: altitude && route.elevated,
  }
}
export type Analysis = ReturnType<typeof analyze>
