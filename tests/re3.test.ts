import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../src/analysis'
import { re3WattsPerKg } from '../src/analysis/re3'
import { prepareRoute } from '../src/analysis/route'
import { aggregate } from '../src/analysis/sections'
import { metabolicDisplay } from '../src/format'

function close(actual: number | undefined, expected: number) {
  assert.ok(actual != null && Math.abs(actual - expected) < 1e-8, actual + ' vs ' + expected)
}

test('corrected RE3 uses speed in m/s and signed decimal grade', () => {
  close(re3WattsPerKg(3, 0), 12.29)
  close(re3WattsPerKg(3, 0.1), 20.3201206063)
  close(re3WattsPerKg(3, -0.1), 8.0273205497)
  close(re3WattsPerKg(3, -0.2), 7.3914965681)
  close(re3WattsPerKg(3, -0.43), 12.29)
})

test('RE3 scales by body mass before rounding and falls back to W/kg without a valid weight', () => {
  const power = re3WattsPerKg(3, 0.1)
  assert.equal(metabolicDisplay(70).format(power), '1,422 W')
  assert.equal(metabolicDisplay(70.5).format(power), '1,433 W')
  for (const kg of [undefined, 0, -70, NaN, Infinity]) {
    assert.equal(metabolicDisplay(kg).format(power), '20.3 W/kg')
    assert.equal(metabolicDisplay(kg).format(undefined), '—')
  }
})

test('RE3 weights local power by moving time across splits, clipped ranges, hills and watch laps', () => {
  const route = prepareRoute({
    name: 'Mixed grades',
    device: { format: 'FIT', laps: [{ distance: 600, power: 225 }, { distance: 600 }], pauses: [] },
    segments: [
      [
        { odometer: 0, time: 0, ele: 1000 },
        { odometer: 600, time: 200, ele: 1060 },
      ],
      [
        { odometer: 0, time: 500, ele: 1500 },
        { odometer: 600, time: 650, ele: 1440 },
      ],
    ],
  })
  const a = analyze(route, false)
  const up = re3WattsPerKg(3, 0.1)
  const down = re3WattsPerKg(4, -0.1)
  const mean = (u: number, d: number) => (u * up + d * down) / (u + d)
  close(a.stats.metabolicWPerKg, mean(200, 150))
  close(a.splits[0].metabolicWPerKg, mean(200, 100))
  close(a.splits[1].metabolicWPerKg, down)
  close(aggregate(a.sections, 585, 650).metabolicWPerKg, mean(5, 12.5))
  close(aggregate(a.sections, 0, 1200, 'Descending').metabolicWPerKg, down)
  close(a.climbs[0].metabolicWPerKg, up)
  close(a.descents[0].metabolicWPerKg, down)
  close(a.laps[0].metabolicWPerKg, up)
  assert.equal(a.laps[0].power, 225)
  const adjusted = analyze(route, true)
  assert.notEqual(adjusted.stats.gap, a.stats.gap)
  assert.equal(adjusted.stats.metabolicWPerKg, a.stats.metabolicWPerKg)
})

test('RE3 skips missing data, zero-time intervals and impossible speeds without diluting the mean', () => {
  const samples = [
    { time: 0, odometer: 0, ele: 500 },
    { time: 0, odometer: 20, ele: 500 },
    { time: 1, odometer: 120, ele: 500 },
    { time: 21, odometer: 180, ele: 500 },
  ]
  const run = (points: { time?: number; odometer: number; ele?: number }[]) =>
    analyze(prepareRoute({ name: 'Test', segments: [points] }), false)
  const a = run(samples)
  close(a.stats.metabolicWPerKg, 12.29)
  assert.equal(aggregate(a.sections, 0, 120).metabolicWPerKg, undefined)
  assert.equal(
    run(samples.map(({ time, odometer }) => ({ time, odometer }))).stats.metabolicWPerKg,
    undefined,
  )
  assert.equal(
    run(samples.map(({ ele, odometer }) => ({ ele, odometer }))).stats.metabolicWPerKg,
    undefined,
  )
})
