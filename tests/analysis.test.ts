import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../src/analysis'
import { altitudeFactor, flatEquivalent, runningCost } from '../src/analysis/gap'
import { prepareRoute } from '../src/analysis/route'
import { detectStops } from '../src/analysis/stops'
import type { Raw } from '../src/analysis/types'

const p = (metres: number, time: number, ele = 500): Raw => ({
  lat: 0,
  lon: ((metres / 6371000) * 180) / Math.PI,
  time,
  ele,
})
const activity = (...segments: Raw[][]) => prepareRoute({ name: 'Test', segments })
const close = (a: number, b: number, tolerance = 0.001) =>
  assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)
function run(length: number, secondsPerKm = (i: number) => 300 + 0 * i) {
  let time = 0
  return Array.from({ length: length * 10 + 1 }, (_, i) => {
    if (i) time += secondsPerKm((i - 1) / 10) / 10
    return p(i * 100, time)
  })
}

test('published cost and altitude model', () => {
  close(runningCost(0), 3.6)
  close(runningCost(0.1), 5.968214)
  close(flatEquivalent(300, 0), 300)
  assert.ok(flatEquivalent(300, 0.1) < 300)
  assert.ok(flatEquivalent(300, -0.1) > 300)
  close(altitudeFactor(-50), 1)
  close(altitudeFactor(4100), 0.901)
  close(runningCost(1), runningCost(0.45))
})
test('flat pace, heart rate and optional altitude adjustment', () => {
  const r = activity(run(5).map((point) => ({ ...point, hr: 155, ele: 2000 })))
  const a = analyze(r, false),
    adjusted = analyze(r, true)
  close(a.stats.distance, 5000)
  close(a.stats.seconds, 1500)
  close(a.stats.pace, 300)
  close(a.stats.gap, 300)
  close(a.stats.hr!, 155)
  close(adjusted.stats.gap, 300 * 0.934)
  close(adjusted.summary.first.gap, 300 * 0.934)
  close(adjusted.stats.pace, a.stats.pace)
  assert.equal(a.climbs.length, 0)
  assert.equal(a.splits.length, 5)
  assert.equal(a.summary.label, 'Steady pacing')
})
test('up and down in one kilometre retain their separate costs, speeds and heart rates', () => {
  const r = activity(
    Array.from({ length: 101 }, (_, i) => ({
      ...p(i * 10, Math.min(i, 50) * 6 + Math.max(i - 50, 0) * 3, 1000 + Math.min(i, 100 - i)),
      hr: i <= 50 ? 165 : 145,
    })),
  )
  const a = analyze(r, false)
  assert.equal(a.climbs.length, 1)
  assert.equal(a.descents.length, 1)
  close(a.climbs[0].vam, 600, 45)
  close(a.descents[0].vam, -1200, 90)
  close(a.climbs[0].hr!, 165, 2)
  close(a.descents[0].hr!, 145, 2)
  close(a.stats.gain, 50, 3)
  close(a.stats.loss, 50, 3)
  assert.ok(Math.abs(a.stats.gap - a.stats.pace) > 5)
  close(a.splits[0].gap, a.stats.gap)
})
test('stationary jitter is excluded from moving distance and time', () => {
  const stationary = Array.from({ length: 61 }, (_, i) => p(100 + 2 * Math.sin(i), 50 + i))
  const r = activity([p(0, 0), ...stationary, p(200, 160)])
  assert.equal(r.stops.length, 1)
  close(r.distance, 200)
  close(r.stops[0].seconds, 60)
  close(r.elapsed, 160)
  close(r.moving, 100)
  close(analyze(r, false).stats.pace, 500)
  assert.equal(detectStops([p(0, 0), p(0, 44)]).length, 0)
  assert.equal(detectStops([p(0, 0), p(1, 45)]).length, 1)
  assert.equal(detectStops(Array.from({ length: 200 }, (_, i) => p(i * 0.5, i))).length, 0)
})
test('unrecorded gaps add neither distance, elevation nor time', () => {
  const r = activity([p(0, 0), p(500, 180)], [p(9000, 500, 1300), p(9500, 680, 1300)])
  close(r.distance, 1000)
  close(r.moving, 360)
  const a = analyze(r, false)
  close(a.stats.gain, 0)
  close(a.stats.gap, 360)
  assert.equal(a.climbs.length, 0)
})
test('three fast kilometres cannot decide a 100 km pacing verdict', () => {
  const r = activity(run(100, (i) => (i >= 97 ? 180 : 420)))
  const s = analyze(r, false).summary
  assert.ok(s.halfChange < -0.02)
  assert.ok(s.finishChange < -0.15)
  close(s.trend, 0)
  assert.equal(s.label, 'Mixed pacing')
})
test('sustained changes are detected in both directions', () => {
  const label = (slope: number) =>
    analyze(activity(run(50, (i) => 380 + slope * i)), false).summary.label
  assert.equal(label(2), 'Pace dropped off')
  assert.equal(label(-2), 'Progressive pacing')
})
test('untimed, inconsistent and empty records', () => {
  const r = activity([
    { lat: 1, lon: 1 },
    { lat: 1.04, lon: 1 },
  ])
  assert.equal(r.timed, false)
  assert.equal(r.elevated, false)
  assert.equal(analyze(r, false).summary.label, 'Route overview')
  assert.equal(activity([p(0, 90), p(100, 45)]).timed, false)
  assert.throws(() => activity([]))
  assert.throws(() => activity([p(0, 0), p(0, 90)]))
})
test('a sparse out-and-back keeps the turnaround and avoids an invented trend', () => {
  const r = activity([p(0, 0), p(650, 225), p(0, 460)])
  close(r.distance, 1300)
  assert.equal(analyze(r, false).summary.label, 'Limited pacing data')
})
test('an isolated high speed GPS spike does not add distance', () => {
  const r = activity([p(0, 0), p(20, 10), p(500, 11), p(24, 12), p(40, 20)])
  close(r.distance, 40)
})
test('a two-point watch pause stays identifiable between dense samples', () => {
  const r = activity([p(0, 0), p(5, 2), p(10, 4), p(10, 64), p(15, 66), p(20, 68)])
  assert.equal(r.stops.length, 1)
  close(r.moving, 8)
})

test('flat approaches and summits do not dilute the climb', () => {
  const points = Array.from({ length: 201 }, (_, i) =>
    p(i * 10, i * 4, 100 + Math.max(0, Math.min(40, i - 80))),
  )
  const a = analyze(activity(points), false)
  assert.equal(a.climbs.length, 1)
  close(a.climbs[0].distance, 400, 45)
  close(a.climbs[0].vam, 900, 100)
})
