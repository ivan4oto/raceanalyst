import type { Geo, Track } from './types'

export const sensorKeys = [
  'cadence',
  'power',
  'speed',
  'temperature',
  'stepLength',
  'contact',
  'oscillation',
] as const
export type Sensor = (typeof sensorKeys)[number]
export type Sensors = Partial<Record<Sensor, number>>
export type Lap = {
  start?: number
  seconds?: number
  distance?: number
  hr?: number
  cadence?: number
  power?: number
  calories?: number
}
export type Pause = { start: number; end: number }
export type Device = {
  format: 'FIT' | 'TCX'
  laps: Lap[]
  pauses: Pause[]
  calories?: number
  sport?: string
  timer?: number
  hr?: number
}

export function validPosition<T extends Partial<Geo>>(p: T): p is T & Geo {
  return p.lat != null && p.lon != null && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180
}

export function normalizeDevice(track: Track & { device: Device }) {
  const { device, segments } = track
  // Many running exporters store complete stride cycles. Decide once per
  // recording so a low cadence while walking never changes the multiplier.
  const cadence = segments.flatMap((part) => part.flatMap((p) => (p.cadence ? [p.cadence] : [])))
  if (!cadence.length) for (const l of device.laps) if (l.cadence) cadence.push(l.cadence)
  cadence.sort((a, b) => a - b)
  const running = !/cycling|biking/i.test(device.sport ?? '')
  const double = running && cadence[Math.floor(cadence.length * 0.9)] <= 115
  for (const part of segments)
    for (const p of part) {
      if (!validPosition(p)) {
        delete p.lat
        delete p.lon
      }
      if (!p.hr || p.hr < 0 || p.hr >= 260) delete p.hr
      if (p.cadence != null && double) p.cadence *= 2
      if (p.odometer != null && !(p.odometer >= 0)) delete p.odometer
      for (const key of sensorKeys) {
        const value = p[key]
        if (value != null && (!Number.isFinite(value) || (value < 0 && key !== 'temperature')))
          delete p[key]
      }
    }
  for (const lap of device.laps) if (lap.cadence != null && double) lap.cadence *= 2
  if (device.calories == null && device.laps.length && device.laps.every((l) => l.calories != null))
    device.calories = device.laps.reduce((s, l) => s + l.calories!, 0)
  return track
}
