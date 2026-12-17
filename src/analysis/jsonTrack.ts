import { validPosition } from './device'
import type { Raw, Track } from './types'

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function sample(value: unknown, index: number): Raw {
  const point = object(value) ? value.point : null
  if (
    !object(value) ||
    !object(point) ||
    typeof point.lat !== 'number' ||
    typeof point.lng !== 'number' ||
    !validPosition({ lat: point.lat, lon: point.lng })
  ) {
    throw new Error(
      `Invalid JSON track point ${index + 1}. Expected point.lat and point.lng in degrees.`,
    )
  }
  const { time, elevation } = value
  if (
    time != null &&
    (typeof time !== 'number' ||
      !Number.isFinite(new Date(time * 1000).getTime()) ||
      Math.abs(time) >= 1e11)
  ) {
    throw new Error(`Invalid time at JSON track point ${index + 1}. Use Unix timestamps in seconds.`)
  }
  if (elevation != null && (typeof elevation !== 'number' || !Number.isFinite(elevation))) {
    throw new Error(`Invalid elevation at JSON track point ${index + 1}. Use metres.`)
  }
  return { lat: point.lat, lon: point.lng, time: time ?? undefined, ele: elevation ?? undefined }
}

export function parseJSONTrack(text: string, filename: string): Track {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Invalid JSON. Check that the activity export is complete.')
  }
  if (!object(data) || !Array.isArray(data.stream) || data.stream.length < 2)
    throw new Error('Expected a JSON activity with a stream array containing at least two track points.')
  const name = typeof data.name === 'string' ? data.name.trim() : ''
  return { name: name || filename.replace(/\.json$/i, ''), segments: [data.stream.map(sample)] }
}
