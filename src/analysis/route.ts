import { sensorKeys, validPosition } from './device'
import { pausesFor, distance } from './stops'
import type { Point, Raw, Route, Stop, Track } from './types'

function fill(part: Raw[], key: 'time' | 'ele') {
  const first = part.findIndex((p) => p[key] !== undefined)
  if (first < 0) return false
  let last = part.length - 1
  while (part[last][key] === undefined) last--
  if (first === last) return false
  if (key === 'time' && (first > 0 || last < part.length - 1)) return false
  for (let i = 0; i < first; i++) part[i][key] = part[first][key]
  for (let i = last + 1; i < part.length; i++) part[i][key] = part[last][key]
  for (let i = first; i < last; ) {
    let j = i + 1
    while (part[j][key] === undefined) j++
    const diff = part[j][key]! - part[i][key]!
    if (key === 'time' && diff < 0) return false
    for (let k = i + 1; k < j; k++) part[k][key] = part[i][key]! + (diff * (k - i)) / (j - i)
    i = j
  }
  return key !== 'time' || part[last].time! > part[first].time!
}

// Only smooth dense observations, and keep each measurement's original time.
// Weight the neighbours by elapsed time so a straight constant-speed recording
// is unchanged even if the watch varies its sampling rate.
function cleanPositions(segment: Raw[]) {
  const valid = segment.filter((p, i) => {
    if (!i || i === segment.length - 1) return true
    const a = segment[i - 1],
      b = segment[i + 1]
    if (!validPosition(a) || !validPosition(b) || !validPosition(p)) return true
    if (a.time == null || b.time == null || p.time == null) return true
    const inbound = distance(a, p),
      outbound = distance(p, b)
    return (
      inbound < 60 ||
      inbound <= 12 * (p.time - a.time) ||
      outbound <= 12 * (b.time - p.time) ||
      distance(a, b) * 3 > inbound + outbound
    )
  })
  return valid.map((p, i) => {
    if (!i || i === valid.length - 1) return p
    const a = valid[i - 1],
      b = valid[i + 1]
    if (!validPosition(a) || !validPosition(b) || !validPosition(p)) return p
    if (distance(p, a) > 8 || distance(p, b) > 8 || Math.abs(b.lon - a.lon) > 180) return p
    const dt = b.time! - a.time!
    if (dt > 10 || b.time === p.time || a.time === p.time) return p
    const f = dt > 0 && p.time != null ? (p.time - a.time!) / dt : 0.5
    return {
      ...p,
      lat: (p.lat + a.lat * (1 - f) + b.lat * f) / 2,
      lon: (p.lon + a.lon * (1 - f) + b.lon * f) / 2,
    }
  })
}

export function interpolate(a: Point, b: Point, d: number): Point {
  const f = b.d === a.d ? 0 : (d - a.d) / (b.d - a.d)
  const mix = (x: number, y: number) => x + (y - x) * f
  const sample = (x?: number, y?: number) =>
    x != null && y != null ? mix(x, y) : f === 0 ? x : f === 1 ? y : undefined
  const p: Point = {
    d,
    lat: sample(a.lat, b.lat),
    lon: sample(a.lon, b.lon),
    z: mix(a.z, b.z),
    t: mix(a.t, b.t),
    part: a.part,
    hr: a.hr && b.hr ? mix(a.hr, b.hr) : f < 0.5 ? a.hr : b.hr,
  }
  for (const key of sensorKeys) if (a[key] != null || b[key] != null) p[key] = sample(a[key], b[key])
  return p
}

export function atDistance(points: Point[], d: number) {
  let lo = 0,
    hi = points.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (points[mid].d <= d) lo = mid
    else hi = mid
  }
  return interpolate(points[lo], points[hi], Math.max(points[lo].d, Math.min(points[hi].d, d)))
}

function resample(raw: Point[]) {
  // Equal spacing prevents slow sections with dense sampling dominating the filter.
  const length = raw.at(-1)!.d - raw[0].d
  const n = Math.ceil(length / 20)
  const sampled = Array.from({ length: n + 1 }, (_, i) => atDistance(raw, raw[0].d + (length * i) / n))
  const z = sampled.map((p, i) => {
    if (!i || i === n) return p.z
    return [sampled[i - 1].z, p.z, sampled[i + 1].z].sort((a, b) => a - b)[1]
  })
  return sampled.map((p, i) => {
    if (!i || i === n) return p
    const smoothed = (z[i - 1] + z[i] * 2 + z[i + 1]) / 4
    return { ...p, z: smoothed }
  })
}

// A valid cumulative distance stream takes precedence over GPS. Recover
// interior gaps but never extend the counter past its recorded endpoints.
function distanceSource(raw: Raw[], timed: boolean) {
  const firstPosition = raw.find(validPosition)
  const hasGPS =
    firstPosition &&
    raw.some((p) => validPosition(p) && (p.lat !== firstPosition.lat || p.lon !== firstPosition.lon))
  if (raw[0].odometer != null && raw.at(-1)!.odometer != null) {
    let prev = 0
    let valid = true
    for (let i = 1; i < raw.length; i++) {
      const end = raw[i].odometer
      if (end == null) continue
      const start = raw[prev].odometer!
      if (end < start || (timed && end - start > Math.max(150, 20 * (raw[i].time! - raw[prev].time!)))) {
        valid = false
        break
      }
      for (let j = prev + 1; j < i; j++)
        raw[j].odometer = start + ((end - start) * (j - prev)) / (i - prev)
      prev = i
    }
    if (valid && raw.at(-1)!.odometer! > raw[0].odometer) return 'Device'
  }
  if (hasGPS) return 'GPS'
  if (timed && raw.some((p) => p.speed != null && p.speed > 0)) {
    raw[0].odometer = 0
    for (let i = 1; i < raw.length; i++) {
      const a = raw[i - 1],
        b = raw[i]
      b.odometer =
        a.odometer! + (((a.speed ?? b.speed ?? 0) + (b.speed ?? a.speed ?? 0)) / 2) * (b.time! - a.time!)
    }
    return 'Speed'
  }
  if (firstPosition) return 'GPS'
  throw new Error(
    'No usable positions or distance. Choose a recording with GPS, distance, or timed speed samples.',
  )
}

function mapParts(samples: Point[][]) {
  const mapped: Route['mapped'] = []
  for (const part of samples) {
    let group: Route['mapped'][number] = []
    for (const p of part) {
      if (validPosition(p)) group.push(p)
      else {
        if (group.length > 1) mapped.push(group)
        group = []
      }
    }
    if (group.length > 1) mapped.push(group)
  }
  return mapped.filter((group) => group.some((p) => p.lat !== group[0].lat || p.lon !== group[0].lon))
}

export function prepareRoute(track: Track): Route {
  const segments = track.segments.filter((s) => s.length >= 2).map((s) => s.map((p) => ({ ...p })))
  if (!segments.length)
    throw new Error('No track found. Choose an activity with at least two recorded samples.')
  const missing = segments.some((s) => s.some((p) => p.ele == null || p.time == null))
  const recordedIntervals = segments.reduce(
    (n, part) => n + Math.max(0, part.filter((p) => p.time != null).length - 1),
    0,
  )
  const timed = segments.every((s) => fill(s, 'time'))
  const elevated = segments.every((s) => fill(s, 'ele'))
  const sources = new Set<Route['distanceSource']>()
  const samples: Point[][] = []
  const parts: Point[][] = [],
    stops: Stop[] = [],
    warnings: string[] = []
  if (!timed)
    warnings.push(
      'Missing or inconsistent timestamps. Only distance and available terrain data are shown.',
    )
  if (!elevated)
    warnings.push('No complete elevation profile. Grade and altitude analysis are unavailable.')
  if (missing && timed && elevated) warnings.push('Some missing samples were interpolated.')
  let d = 0,
    elapsed = 0,
    moving = 0,
    sparse = false
  for (const [part, segment] of segments.entries()) {
    const source = distanceSource(segment, timed)
    sources.add(source)
    const raw = source === 'GPS' ? cleanPositions(segment.filter(validPosition)) : segment
    if (raw.length < 2) continue
    const rests = timed ? pausesFor(raw, track.device?.pauses ?? [], source !== 'GPS') : []
    const points: Point[] = []
    const initial = raw[0].time!
    let removed = 0,
      restIndex = 0
    for (const p of raw) {
      const prev = points.at(-1)
      while (restIndex < rests.length && p.time! >= rests[restIndex].end) {
        const rest = rests[restIndex++],
          seconds = rest.end - rest.start
        stops.push({
          d,
          seconds,
          start: elapsed + rest.start - initial,
          point: prev ?? p,
          timer: rest.timer,
        })
        removed += seconds
      }
      if (restIndex < rests.length && p.time! > rests[restIndex].start) continue
      const t = moving + (timed ? p.time! - initial - removed : 0)
      let delta = 0
      if (prev) {
        if (source === 'GPS') {
          if (validPosition(prev) && validPosition(p)) delta = distance(prev, p)
        } else if (source === 'Speed')
          delta = (((p.speed ?? prev.speed ?? 0) + (prev.speed ?? p.speed ?? 0)) / 2) * (t - prev.t)
        else delta = p.odometer! - prev.odometer!
        if (restIndex && rests[restIndex - 1].end === p.time && t === prev.t) delta = 0
      }
      if (delta > 500) sparse = true
      d += delta
      if (!Number.isFinite(d) || d > 10000000)
        throw new Error('Track exceeds 10,000 km. Check the recording or split it into activities.')
      const point = { ...p, part, d, t, z: elevated ? p.ele! : 0 }
      if (!prev || delta > 0) points.push(point)
      else if (points.length > 1 && t > prev.t) points[points.length - 1] = point
    }
    if (points.length > 1) {
      samples.push(points)
      parts.push(resample(points))
    }
    if (timed) {
      const duration = raw.at(-1)!.time! - initial
      moving += duration - removed
      elapsed += duration
    }
  }
  if (d < 1)
    throw new Error('This recording has no measurable distance. Choose a recording with movement.')
  if (sparse) warnings.push('Widely spaced points limit terrain and pace accuracy.')
  if (segments.length > 1) warnings.push('Gaps between separate track segments are excluded.')
  const mapped = mapParts(samples)
  return {
    mapped,
    samples,
    device: track.device,
    distanceSource: sources.size === 1 ? [...sources][0] : 'Mixed',
    parts,
    points: parts.flat(),
    stops,
    timed,
    elevated,
    distance: d,
    elapsed,
    moving,
    recordedIntervals,
    date: segments[0][0].time,
    warnings,
  }
}
