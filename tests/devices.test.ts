import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Encoder, type RecordMesg } from '@garmin/fitsdk'
import { parseFIT } from '../src/analysis/fit'
import { prepareRoute } from '../src/analysis/route'
import { analyze } from '../src/analysis'
import { normalizeDevice } from '../src/analysis/device'
import { readActivity } from '../src/analysis/import'
import type { Raw } from '../src/analysis/types'

const time = (t: number) => new Date(1700000000000 + t * 1000)
const encode = (messages: RecordMesg[]) => {
  const enc = new Encoder()
  for (const record of messages) enc.writeMesg({ ...record, mesgNum: 20 })
  return Uint8Array.from(enc.close()).buffer
}
const indoor = (points: Raw[]) =>
  prepareRoute(
    normalizeDevice({
      name: 'Indoor',
      segments: [points],
      device: { format: 'TCX', laps: [], pauses: [] },
    }),
  )

test('FIT binary decoding, enhanced data, sensors and semicircle conversion', async () => {
  const data = encode(
    Array.from({ length: 101 }, (_, i) => ({
      timestamp: time(i * 3),
      positionLat: 2 ** 29,
      positionLong: Math.round(((6.8 + i / 10000) * 2 ** 31) / 180),
      altitude: 1700,
      enhancedAltitude: 1750 + i,
      speed: 2,
      enhancedSpeed: 3.3,
      distance: i * 10,
      heartRate: 150,
      cadence: 85,
      fractionalCadence: 0.5,
      power: 200 + i,
      stepLength: 1050,
      temperature: 0,
      stanceTime: 240,
      verticalOscillation: 75,
    })),
  )
  const track = await readActivity(new File([data], 'Hill.FIT'))
  const sample = track.segments[0][0]
  assert.equal(track.name, 'Hill')
  assert.equal(sample.lat, 45)
  assert.ok(Math.abs(sample.lon! - 6.8) < 1e-6)
  assert.equal(sample.ele, 1750)
  assert.equal(sample.cadence, 171)
  assert.equal(sample.speed, 3.3)
  const r = prepareRoute(track),
    a = analyze(r, false)
  assert.equal(r.distanceSource, 'Device')
  assert.equal(r.distance, 1000)
  assert.equal(r.moving, 300)
  assert.equal(a.climbs.length, 1)
  assert.equal(a.stats.hr, 150)
  assert.deepEqual(
    a.sensors.find((s) => s.key === 'power'),
    { key: 'power', comparable: true, first: 225, second: 275, avg: 250, peak: 300 },
  )
  assert.equal(a.sensors.length, 7)
  assert.equal(a.sensors.find((s) => s.key === 'temperature')?.avg, 0)
})
test('paired FIT timer events override short stops and merge with long stationary intervals', () => {
  const e = new Encoder()
  for (const [t, d] of [
    [0, 0],
    [10, 30],
    [25, 30],
    [35, 60],
    [95, 60],
    [105, 90],
  ]) {
    const sample = { mesgNum: 20 as const, timestamp: time(t), distance: d }
    e.writeMesg(sample)
    if (t === 10 || t === 25 || t === 35 || t === 95) {
      const event = {
        mesgNum: 21 as const,
        timestamp: time(t),
        event: 'timer' as const,
        eventType: t === 10 || t === 35 ? ('stopAll' as const) : ('start' as const),
      }
      e.writeMesg(event)
    }
  }
  const route = prepareRoute(parseFIT(Uint8Array.from(e.close()).buffer, 'pauses.fit'))
  assert.deepEqual(
    route.stops.map((s) => s.seconds),
    [15, 60],
  )
  assert.equal(route.moving, 30)
  assert.equal(route.elapsed, 105)
  assert.equal(route.distance, 90)
  assert.equal(route.mapped.length, 0)
})
test('treadmill records use speed when neither GPS nor a distance counter is available', () => {
  const r = indoor([
    { time: 0, speed: 3, cadence: 163 },
    { time: 100, speed: 3, cadence: 169 },
  ])
  assert.equal(r.distanceSource, 'Speed')
  assert.equal(r.distance, 300)
  assert.equal(r.mapped.length, 0)
  assert.equal(analyze(r, false).sensors.find((s) => s.key === 'cadence')?.avg, 166)
})
test('bad distance counters fall back to GPS and missing coordinates never plot at zero', () => {
  const r = indoor([
    { lat: 45, lon: 6, time: 0, odometer: 500 },
    { lat: 45.001, lon: 6, time: 60, odometer: 15 },
  ])
  assert.equal(r.distanceSource, 'GPS')
  assert.ok(r.distance > 110 && r.distance < 112)
  const partial = indoor([
    { time: 0, odometer: 0 },
    { time: 10, odometer: 30, lat: 45, lon: 6 },
    { time: 20, odometer: 60, lat: 45.001, lon: 6 },
  ])
  assert.equal(partial.mapped[0][0].d, 30)
  assert.equal(partial.distance, 60)
})
test('corrupted and non-activity FIT files are rejected', () => {
  const file = encode([{ timestamp: time(1) }])
  assert.throws(() => prepareRoute(parseFIT(file, 'one.fit')), /samples/)
  const incomplete = file.slice(0, -2)
  assert.throws(() => parseFIT(incomplete, 'bad.fit'), /FIT/)
  assert.throws(() => parseFIT(new ArrayBuffer(0), 'blank.fit'), /FIT/)
})

test('distance drift and brief shuffling within one aid station count as one continuous stop', () => {
  // Synthetic 1 Hz trace. Each still period adds just under a metre to the
  // watch counter. The longer gap includes four steps and a return.
  const points: Raw[] = []
  function sample(time: number, odometer: number, offset: number, cadence = 0) {
    points.push({ time, odometer, lat: 45 + offset / 111195, lon: 7, cadence })
  }
  sample(0, 0, -30)
  let t = 10,
    d = 30
  for (const [rest, gap, drift] of [
    [56, 23, 4],
    [75, 1, 0.1],
    [71, 1, 0.1],
    [60, 1, 0.1],
    [54, 62, 10],
    [46, 1, 0.1],
    [52, 0, 0],
  ]) {
    for (let i = 0; i <= rest; i++) sample(t + i, d + i / rest, 2)
    t += rest
    d += 1
    for (let i = 1; i < gap; i++)
      sample(
        t + i,
        d + (drift * i) / gap,
        2 + 4 * Math.sin((Math.PI * i) / gap),
        gap === 62 && i <= 4 ? 100 : 0,
      )
    t += gap
    d += drift
  }
  sample(t + 10, d + 30, 32)
  const r = indoor(points)
  assert.equal(r.stops.length, 1)
  assert.equal(r.stops[0].start, 10)
  assert.equal(r.stops[0].seconds, 503)
  assert.equal(r.moving, 20)
  assert.equal(r.elapsed, r.moving + r.stops[0].seconds)
  assert.equal(analyze(r, false).stats.seconds, r.moving)
})

test('nearby stops stay separate after real movement, a long gap, or a return from outside the area', () => {
  for (const [gap, metres, excursion, cadence] of [
    [10, 12, 12, 0],
    [120, 10, 10, 0],
    [40, 12, 18, 0],
    [30, 10, 5, 120],
  ]) {
    const points: Raw[] = []
    for (let t = 0; t <= 100 + gap; t++) {
      const f = Math.max(0, Math.min(1, (t - 50) / gap))
      points.push({
        time: t,
        odometer: f * metres,
        lat: 45 + (excursion * Math.sin(Math.PI * f)) / 111195,
        lon: 7,
        cadence: f > 0 && f < 1 ? cadence : 0,
      })
    }
    const route = indoor(points)
    assert.equal(route.stops.length, 2)
  }
})
