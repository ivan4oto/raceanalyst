import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../src/analysis'
import { prepareRoute } from '../src/analysis/route'
import { aggregate } from '../src/analysis/sections'
import { lcdaWattsPerKg } from '../src/analysis/metabolic'
import { re3WattsPerKg } from '../src/analysis/re3'
import { gradientSegments } from '../src/analysis/gradientSegments'

function close(value: number | undefined, expected: number) {
  assert.ok(value != null && Math.abs(value - expected) < 1e-8, value + ' vs ' + expected)
}
function activity(speeds: number[], grade = 0, cadence?: number) {
  let time = 0
  const samples = [0, ...speeds].map((speed, i) => {
    if (i) time += 20 / speed
    return { odometer: i * 20, ele: i * 20 * grade, time, cadence }
  })
  return analyze(prepareRoute({ name: 'Mixed', segments: [samples] }), false)
}

test('LCDA converts decimal grade to signed percentage points', () => {
  close(lcdaWattsPerKg(1, 0), 3.62)
  close(lcdaWattsPerKg(1, 0.1), 6.773246219727138)
  close(lcdaWattsPerKg(1, -0.1), 2.619835624337152)
  close(activity([1, 1], 0.1).stats.metabolicWPerKg, 6.773246219727138)
})

test('walking and running on one slope use local speeds and exact moving seconds', () => {
  const a = activity([3, 3, 1, 1, 3, 3])
  assert.equal(gradientSegments(a.sections).length, 1)
  assert.deepEqual(
    a.gait.spans.map((p) => [p.start, p.end, p.walking]),
    [
      [0, 40, false],
      [40, 80, true],
      [80, 120, false],
    ],
  )
  close(a.gait.walk.seconds, 40)
  close(a.gait.run.distance, 80)
  close(aggregate(a.sections, 25, 50).metabolicWPerKg, (5 * 12.29 + 10 * 3.62) / 15)
  close(a.stats.metabolicWPerKg, ((80 / 3) * 12.29 + 40 * 3.62) / (80 / 3 + 40))
})

test('cadence and incline shift gait inference, brief changes are suppressed', () => {
  close(activity([1.9, 1.9]).gait.walk.distance, 40)
  close(activity([1.9, 1.9], 0, 170).gait.run.distance, 40)
  close(activity([1.9, 1.9], 0.1).gait.run.distance, 40)
  close(activity([1, 2.2, 1]).gait.walk.distance, 60)
  close(activity([1, 2.2, 2.2, 1]).gait.run.distance, 40)
})

test('a section crossing a kilometre uses each GAP slope on its own side', () => {
  const segments = [
    [
      { odometer: 0, ele: 0, time: 0 },
      { odometer: 980, ele: 0, time: 245 },
      { odometer: 1010, ele: 6, time: 252.5 },
    ],
  ]
  const a = analyze(prepareRoute({ name: 'Boundary', segments }), false)
  const slopes = gradientSegments(a.sections)
  for (const d of [999, 1000]) {
    const slope = slopes.find((p) => p.start <= d && p.end > d)!
    close(aggregate(a.sections, d, d + 1).metabolicWPerKg, re3WattsPerKg(4, slope.grade))
  }
})
