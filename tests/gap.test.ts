import test from 'node:test'
import assert from 'node:assert/strict'
import {
  customGap,
  minettiGap,
  flatEquivalent,
  altitudeFactor,
  runningCost,
  customCost,
} from '../src/analysis/gap'
import { analyze } from '../src/analysis'
import { prepareRoute } from '../src/analysis/route'
import { aggregate } from '../src/analysis/sections'
import { gradientSegments } from '../src/analysis/gradientSegments'
import { sampleTrack } from '../src/sample'
import { pace } from '../src/format'

const close = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' vs ' + expected)

// Exact distance and time samples. Use the same elevation filtering and
// splitting as a watch file, including the short transition at the summit.
function kilometre(height: (d: number) => number, time: (d: number) => number) {
  const samples = Array.from({ length: 101 }, (_, i) => {
    const d = i * 10
    return { odometer: d, ele: height(d), time: time(d) }
  })
  return prepareRoute({ name: 'Test', segments: [samples] })
}

test('Custom uses the quadratic cost for signed decimal grades', () => {
  close(customGap(300, -0.2), 300 / 1.0592592)
  close(customGap(300, -0.1), 300 / 0.88148145)
  close(customGap(300, 0.1), 300 / 1.41481485)
  close(customGap(300, 0.2), 300 / 2.125926)
  close(customCost(0), 1)
  close(customGap(330, 0), 330)
  close(customCost(-0.6), customCost(-0.45))
  close(customCost(0.6), customCost(0.45))
})

test('fixed Custom and Minetti curves support altitude correction', () => {
  for (const grade of [-0.5, -0.1, 0, 0.1, 0.5]) {
    close(minettiGap(360, grade), (360 * 3.6) / runningCost(grade))
    close(customGap(360, grade), 360 / customCost(grade))
    close(flatEquivalent(360, grade, 2000), customGap(360, grade) * altitudeFactor(2000))
    close(
      flatEquivalent(360, grade, 2000, 'minetti'),
      ((360 * 3.6) / runningCost(grade)) * altitudeFactor(2000),
    )
  }
})

test('a 5:30 kilometre losing 200 m uses the selected formula', () => {
  const r = kilometre(
    (d) => 500 - 0.2 * d,
    (d) => 0.33 * d,
  )
  const custom = analyze(r, false).splits[0]
  close(custom.gain, 0)
  close(custom.loss, 200)
  close(custom.pace, 330)
  close(custom.gap, 330 / 1.0592592)
  assert.equal(pace(custom.gap), '5:12')
  assert.equal(pace(analyze(r, false, 'minetti').splits[0].gap), '11:00')
})

test('Custom still accepts a summary profile when individual gradients are unavailable', () => {
  const profile = { distance: 2000, uphillDistance: 500, downhillDistance: 800, gain: 50, loss: 40 }
  const expected = 330 / (0.25 * customCost(0.1) + 0.4 * customCost(-0.05) + 0.35)
  close(customGap(330, profile), expected)
  const flat = { distance: 800, uphillDistance: 0, downhillDistance: 0, gain: 0, loss: 0 }
  close(customGap(330, flat), 330)
  close(customGap(330, { ...flat, distance: 0 }), 0)
  close(customGap(330, { ...flat, uphillDistance: 400, gain: 40 }), 330 / (0.5 * customCost(0.1) + 0.5))
  close(
    customGap(330, { ...flat, downhillDistance: 400, loss: 40 }),
    330 / (0.5 * customCost(-0.1) + 0.5),
  )
})

test('Custom keeps distinct slopes across track breaks, splits and clipped ranges', () => {
  // Separate tracks keep boundaries exact despite elevation smoothing.
  const segments = [
    [200, 10],
    [300, 40],
    [800, -40],
    [700, 0],
  ].map(([length, rise]) => [
    { time: 0, ele: 500, odometer: 0 },
    { time: length * 0.33, ele: 500 + rise, odometer: length },
  ])
  const r = prepareRoute({ name: 'Mixed', segments })
  const a = analyze(r, false)
  const uphill = 200 * customCost(0.05) + 300 * customCost(40 / 300)
  close(a.stats.gap, 660000 / (uphill + 800 * customCost(-0.05) + 700))
  close(a.splits[0].gap, 330000 / (uphill + 500 * customCost(-0.05)))
  close(a.splits[1].gap, 330 / (0.3 * customCost(-0.05) + 0.7))
  close(a.summary.first.gap, a.splits[0].gap)
  close(a.summary.second.gap, a.splits[1].gap)
  close(aggregate(a.sections, 995, 1495).gap, 330 / (0.61 * customCost(-0.05) + 0.39))
  close(aggregate(a.sections, 0, 2000, 'Climbing').gap, 165000 / uphill)
  const adjustedSeconds = analyze(r, true).sections.reduce((s, p) => s + p.seconds * p.altitudeFactor, 0)
  close(analyze(r, true).stats.gap, (a.stats.gap * adjustedSeconds) / r.moving)
})

test('a climb that steepens from 10% to 30% splits at 300 m in both directions', () => {
  for (const sign of [1, -1]) {
    const r = kilometre(
      (d) => 500 + sign * (0.1 * Math.min(d, 300) + 0.3 * Math.max(0, d - 300)),
      (d) => 0.33 * d,
    )
    const a = analyze(r, false)
    const slopes = gradientSegments(a.sections)
    assert.deepEqual(
      slopes.map((s) => [s.start, s.end]),
      [
        [0, 300],
        [300, 1000],
      ],
    )
    // The existing elevation filter shifts one metre of rise across the bend.
    const first = customCost((sign * 31) / 300)
    const second = customCost((sign * 209) / 700)
    close(a.stats.gap, 330 / (0.3 * first + 0.7 * second))
    close(a.splits[0].gap, a.stats.gap)
    close(aggregate(a.sections, 295, 315).gap, 330 / (0.25 * first + 0.75 * second))
    assert.ok(a.stats.gap < customGap(330, sign * 0.24))
    if (sign > 0) assert.equal(pace(a.stats.gap), '2:06')
  }
})

test('Custom reuses slope boundaries for partial kilometres and disjoint terrain ranges', () => {
  const samples = Array.from({ length: 138 }, (_, i) => {
    const d = 10 * i
    const ele =
      500 +
      Math.min(d, 400) * 0.1 -
      Math.max(0, Math.min(300, d - 400)) * 0.1 +
      Math.max(0, d - 700) * 0.2
    return { odometer: d, ele, time: d * 0.35 }
  })
  const a = analyze(prepareRoute({ name: 'Rolling', segments: [samples] }), true)
  const slopes = gradientSegments(a.sections)
  assert.ok(slopes.some((s) => s.end === 1000))
  assert.equal(slopes.at(-1)!.end, 1370)
  assert.ok(a.sections.some((s) => s.a.d < 1000 && s.b.d > 1000))
  const equivalent = (start: number, end: number) =>
    slopes.reduce(
      (sum, s) =>
        sum + Math.max(0, Math.min(end, s.end) - Math.max(start, s.start)) * customCost(s.grade),
      0,
    )
  for (const terrain of [undefined, 'Climbing'] as const) {
    for (const [start, end] of [
      [0, 1370],
      [150, 1050],
      [1000, 1370],
    ]) {
      let metres = 0,
        seconds = 0
      for (const s of a.sections) {
        if (terrain && s.terrain !== terrain) continue
        const from = Math.max(start, s.a.d),
          to = Math.min(end, s.b.d)
        if (from >= to) continue
        metres += equivalent(from, to)
        seconds += (s.seconds * s.altitudeFactor * (to - from)) / s.length
      }
      close(aggregate(a.sections, start, end, terrain).gap, (1000 * seconds) / metres)
    }
  }
})

test('small elevation jitter and a single spike do not create extra slopes on level ground', () => {
  const r = kilometre(
    (d) => 500 + (d === 500 ? 8 : 0.1 * Math.sin((d * Math.PI) / 100)),
    (d) => d * 0.3,
  )
  const a = analyze(r, false)
  assert.equal(gradientSegments(a.sections).length, 1)
  close(a.stats.gap, 300)
})

test('balanced hills use the supplied denominator for Custom and retain the Minetti penalty', () => {
  for (const grade of [0.01, 0.05, 0.1, 0.2, 0.3, 0.45]) {
    const height = (d: number) => 500 + grade * Math.min(d, 1000 - d)
    const even = kilometre(height, (d) => 0.3 * d)
    const variable = kilometre(height, (d) => (d <= 500 ? 0.4 * d : 200 + 0.2 * (d - 500)))
    const { stats: s, sections } = analyze(even, false)
    assert.deepEqual(
      gradientSegments(sections).map((s) => s.end),
      [500, 1000],
    )
    close(s.gain, s.loss)
    close(s.pace, 300)
    const g = s.gain / 500
    close(s.gap, 300 / (1 + 14.814815 * g ** 2))
    assert.ok(s.gap < s.pace)
    close(analyze(variable, false).stats.gap, s.gap)
    assert.ok(analyze(even, false, 'minetti').stats.gap > s.pace)
  }
})

test('custom is the default across totals, splits, terrain and pacing comparisons', () => {
  const route = prepareRoute(sampleTrack())
  const custom = analyze(route, false)
  const minetti = analyze(route, false, 'minetti')
  assert.equal(custom.formula, 'custom')
  close(custom.stats.gap, analyze(route, false, 'custom').stats.gap)
  assert.notEqual(custom.stats.gap, minetti.stats.gap)
  assert.notEqual(custom.splits[0].gap, minetti.splits[0].gap)
  assert.notEqual(custom.summary.terrain[0].total.gap, minetti.summary.terrain[0].total.gap)
  assert.notEqual(custom.summary.halfChange, minetti.summary.halfChange)
  assert.equal(custom.stats.pace, minetti.stats.pace)
  assert.equal(custom.climbs[0].vam, minetti.climbs[0].vam)
  const total = minetti.splits.reduce((sum, s) => sum + s.distance * s.gap, 0)
  close(minetti.stats.gap, total / route.distance)
})
