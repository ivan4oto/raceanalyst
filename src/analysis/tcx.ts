import { normalizeDevice, type Device } from './device'
import type { Raw, Track } from './types'

const descendants = (node: Element, key: string) => Array.from(node.getElementsByTagNameNS('*', key))
const value = (node: Element, key: string) =>
  node.getElementsByTagNameNS('*', key)[0]?.textContent?.trim()
function number(node: Element, key: string) {
  const v = value(node, key)
  return v && Number.isFinite(+v) ? +v : undefined
}
function timestamp(v?: string | null) {
  const t = Date.parse(v ?? '')
  return Number.isFinite(t) ? t / 1000 : undefined
}

function record(p: Element): Raw {
  return {
    lat: number(p, 'LatitudeDegrees'),
    lon: number(p, 'LongitudeDegrees'),
    time: timestamp(value(p, 'Time')),
    ele: number(p, 'AltitudeMeters'),
    odometer: number(p, 'DistanceMeters'),
    hr: number(p, 'HeartRateBpm'),
    cadence: number(p, 'RunCadence') ?? number(p, 'Cadence'),
    power: number(p, 'Watts') ?? number(p, 'Power'),
    speed: number(p, 'Speed'),
    temperature: number(p, 'Temperature') ?? number(p, 'Temp'),
  }
}

export function parseTCX(xml: string, filename: string): Track {
  if (/<!DOCTYPE/i.test(xml)) throw new Error('Unsupported TCX document declaration.')
  const root = new DOMParser().parseFromString(xml, 'application/xml').documentElement
  if (root.localName !== 'TrainingCenterDatabase' || descendants(root, 'parsererror').length)
    throw new Error('Invalid TCX. Choose a Training Center XML export.')
  const activities = descendants(root, 'Activity')
  const courses = descendants(root, 'Course')
  const runs = activities.length ? activities : courses.length ? courses : [root]
  const device: Device = {
    format: 'TCX',
    laps: [],
    pauses: [],
    sport: runs[0].getAttribute('Sport') ?? undefined,
  }
  const segments: Raw[][] = []
  for (const run of runs) {
    let current: Raw[] = []
    const laps = descendants(run, 'Lap')
    const groups = laps.some((l) => descendants(l, 'Track').length) ? laps : [run]
    for (const group of groups) {
      const tracks = descendants(group, 'Track')
      const points = tracks.map((t) => descendants(t, 'Trackpoint').map(record)).filter((p) => p.length)
      if (group.localName === 'Lap') {
        // Lap totals are direct children. Descending into a Track here would
        // mistake its first DistanceMeters or Cadence for a lap average.
        const stat = (key: string) => {
          const s = Array.from(group.children)
            .find((c) => c.localName === key)
            ?.textContent?.trim()
          return s && Number.isFinite(+s) ? +s : undefined
        }
        device.laps.push({
          start: timestamp(group.getAttribute('StartTime')) ?? points[0]?.[0].time,
          seconds: stat('TotalTimeSeconds'),
          distance: stat('DistanceMeters'),
          hr: stat('AverageHeartRateBpm'),
          calories: stat('Calories'),
          power: number(group, 'AvgWatts'),
          cadence: number(group, 'AvgRunCadence') ?? stat('Cadence'),
        })
      }
      for (const [index, part] of points.entries()) {
        const last = current.at(-1),
          first = part[0]
        // A lap boundary normally continues the same track. Some watches
        // reset the distance counter at every lap.
        if (index > 0 || (last?.time != null && first.time != null && first.time < last.time)) {
          if (current.length) segments.push(current)
          current = []
        }
        if (
          current.length &&
          last?.odometer != null &&
          first.odometer != null &&
          first.odometer < last.odometer - 1
        ) {
          for (const p of part) if (p.odometer != null) p.odometer += last.odometer
        }
        for (const p of part) current.push(p)
      }
    }
    if (current.length) segments.push(current)
  }
  if (device.laps.length && device.laps.every((l) => l.seconds != null))
    device.timer = device.laps.reduce((s, l) => s + l.seconds!, 0)
  const name =
    Array.from(runs[0].children)
      .find((c) => c.localName === 'Name')
      ?.textContent?.trim() || filename.replace(/\.tcx$/i, '')
  return normalizeDevice({ name, segments, device })
}
