import { validPosition, type Pause } from './device'
import type { Geo, Raw } from './types'

export const rad = Math.PI / 180
export function distance(a: Geo, b: Geo) {
  const x = Math.sin(((b.lat - a.lat) * rad) / 2)
  const y = Math.sin(((b.lon - a.lon) * rad) / 2)
  return (
    12742000 *
    Math.asin(Math.min(1, Math.sqrt(x * x + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * y * y)))
  )
}

// A stationary cluster must stay compact on BOTH axes. Trim the walk in/out
// by checking displacement between the first and last observations.
function stationaryLocations(points: (Raw & Geo)[]) {
  const stops: { from: number; to: number; seconds: number }[] = []
  for (let from = 0; from < points.length - 1; from++) {
    const a = points[from]
    let north = a.lat,
      south = a.lat,
      east = a.lon,
      west = a.lon
    let to = from
    for (let j = from + 1; j < points.length; j++) {
      const b = points[j]
      north = Math.max(north, b.lat)
      south = Math.min(south, b.lat)
      west = Math.min(west, b.lon)
      east = Math.max(east, b.lon)
      if (distance({ lat: north, lon: east }, { lat: south, lon: west }) > 20) break
      if (distance(a, b) <= (j === from + 1 ? 3 : 10)) to = j
    }
    if (points[to].time! - a.time! < 45) continue
    // Time-weighted centre gives a pair bracketing an auto-pause the same
    // influence as many observations at the same spot. Exclude approaches.
    let lat = 0,
      lon = 0
    for (let k = from + 1; k <= to; k++) {
      const prev = points[k - 1],
        curr = points[k]
      const weight = (curr.time! - prev.time!) / (points[to].time! - a.time!)
      lat += (weight * (prev.lat + curr.lat)) / 2
      lon += (weight * (prev.lon + curr.lon)) / 2
    }
    let start = from
    while (start < to && distance(points[start], { lat, lon }) > 4) start++
    while (to > start && distance(points[to], { lat, lon }) > 4) to--
    const seconds = points[to].time! - points[start].time!
    if (seconds >= 45 && (to > start + 1 || distance(points[start], points[to]) <= 3)) {
      stops.push({ from: start, to, seconds })
      from = to
    }
  }
  return stops
}

export function detectStops(points: Raw[]) {
  if (points.every(validPosition)) return stationaryLocations(points)
  return []
}

// A watch may accumulate small increments even at a standstill. Keep the
// original stop as the spatial anchor so successive fragments can't chain
// along a trail. Only bridge gaps between two already-confirmed rests.
function sameRest(points: Raw[], from: number, previous: number, next: number, end: number) {
  const anchor = points[from],
    a = points[previous],
    b = points[next]
  if (b.time! - a.time! > 90 || b.odometer! - a.odometer! > 15) return false

  let movingSince = a.time!
  for (let k = previous + 1; k <= end; k++) {
    const p = points[k]
    if (validPosition(anchor) && validPosition(p)) {
      if (distance(anchor, p) > 15) return false
    } else if (p.odometer! - anchor.odometer! > 5) return false

    // A few steps around an aid station are common. Sustained movement
    // or a quick transfer to another location separates two stops.
    if (k <= next) {
      if ((p.speed ?? 0) >= 1 || (p.cadence ?? 0) >= 60) {
        if (p.time! - movingSince >= 8) return false
      } else movingSince = p.time!
    }
  }
  const elapsed = b.time! - a.time!
  const progress = b.odometer! - a.odometer!
  return progress <= 2 || progress <= elapsed * 0.5
}

function stationaryDistance(part: Raw[]): Pause[] {
  // Slide both ends forward. Skipping to the end of the first qualifying
  // window can miss the rest of a pause when the counter drifts.
  const windows: { from: number; to: number }[] = []
  let j = 0
  for (let i = 0; i < part.length - 1; i++) {
    while (j + 1 < part.length && part[j + 1].odometer! - part[i].odometer! <= 1) j++
    if (part[j].time! - part[i].time! < 45) continue
    const last = windows.at(-1)
    if (last && last.to >= i) last.to = j
    else windows.push({ from: i, to: j })
  }
  const rests: typeof windows = []
  for (const window of windows) {
    const prev = rests.at(-1)
    if (prev && sameRest(part, prev.from, prev.to, window.from, window.to)) prev.to = window.to
    else rests.push(window)
  }
  return rests.map(({ from, to }) => ({ start: part[from].time!, end: part[to].time! }))
}

// Use the watch timer when available. Derive additional rests from a stationary
// distance counter or a GPS cluster, then union the intervals to avoid duplicates.
export function pausesFor(part: Raw[], timer: Pause[], deviceDistance: boolean) {
  const first = part[0].time!,
    last = part.at(-1)!.time!
  const intervals = timer
    .map((p) => ({ start: Math.max(first, p.start), end: Math.min(last, p.end), timer: true }))
    .filter((p) => p.end > p.start)
  if (deviceDistance) {
    for (const rest of stationaryDistance(part)) intervals.push({ ...rest, timer: false })
  } else {
    for (const s of detectStops(part))
      intervals.push({ start: part[s.from].time!, end: part[s.to].time!, timer: false })
  }
  const merged: typeof intervals = []
  for (const p of intervals.sort((a, b) => a.start - b.start)) {
    const prev = merged.at(-1)
    if (prev && p.start <= prev.end) {
      prev.end = Math.max(prev.end, p.end)
      prev.timer ||= p.timer
    } else merged.push(p)
  }
  return merged
}
