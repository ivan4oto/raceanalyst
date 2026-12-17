import type { Device, Sensors } from './device'
export type Geo = { lat: number; lon: number }
export type Raw = Partial<Geo> &
  Sensors & { ele?: number; time?: number; hr?: number; odometer?: number }
export type Track = { name: string; segments: Raw[][]; demo?: boolean; device?: Device }
export type Point = Raw & { d: number; t: number; z: number; part: number }
export type Stop = { start: number; seconds: number; d: number; point: Raw; timer?: boolean }
export type Route = {
  device?: Device
  samples: Point[][]
  mapped: (Point & Geo)[][]
  distanceSource: 'GPS' | 'Device' | 'Speed' | 'Mixed'
  points: Point[]
  parts: Point[][]
  stops: Stop[]
  timed: boolean
  elevated: boolean
  distance: number
  moving: number
  elapsed: number
  date?: number
  warnings: string[]
  recordedIntervals: number
}
export type Terrain = 'Climbing' | 'Flat' | 'Descending'
export type Section = {
  a: Point
  b: Point
  length: number
  seconds: number
  rise: number
  grade: number
  altitudeFactor: number
  metabolic?: { start: number; end: number; walking: boolean; wattsPerKg: number }[]
  terrain: Terrain
  hr?: number
}
export type Stats = {
  start: number
  end: number
  distance: number
  seconds: number
  gain: number
  loss: number
  pace: number
  gap: number
  metabolicWPerKg?: number
  vam: number
  grade: number
  hr?: number
}
