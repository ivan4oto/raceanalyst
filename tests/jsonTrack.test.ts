import test from 'node:test'
import assert from 'node:assert/strict'
import { readActivity } from '../src/analysis/import'
import { parseJSONTrack } from '../src/analysis/jsonTrack'
import { prepareRoute } from '../src/analysis/route'
import { analyze } from '../src/analysis'

const point = { lat: 45, lng: 6 }
const next = { lat: 45.01, lng: 6 }
test('JSON streams use Unix seconds, metres and GPS distance', async () => {
  const data = {
    stream: [
      { point, time: 1700000000, elevation: 0 },
      { point: next, time: 1700000400, elevation: 100 },
    ],
  }
  const track = await readActivity(
    new File([JSON.stringify(data)], 'Morning.JSON', { type: 'application/json' }),
  )
  assert.equal(track.name, 'Morning')
  const route = prepareRoute(track)
  assert.equal(route.elapsed, 400)
  assert.equal(route.mapped[0][0].lon, 6)
  assert.equal(route.date, 1700000000)
  assert.ok(Math.abs(route.distance - 1112) < 1)
  const a = analyze(route, false)
  assert.equal(a.stats.gain, 100)
  assert.ok(a.stats.gap < a.stats.pace)
  assert.equal(a.climbs.length, 1)
  assert.equal(a.stats.hr, undefined)
})
test('JSON tracks without times or heights still provide a route', () => {
  const track = parseJSONTrack(
    JSON.stringify({ name: 'Course', stream: [{ point }, { point: next }] }),
    'track.json',
  )
  assert.equal(track.name, 'Course')
  const route = prepareRoute(track)
  assert.equal(route.timed, false)
  assert.equal(route.elevated, false)
  assert.equal(route.mapped.length, 1)
})
test('invalid JSON and incompatible stream samples produce actionable errors', () => {
  for (const data of ['{', 'null', '{}', '{"stream":[]}', JSON.stringify({ stream: [{ point }, null] })])
    assert.throws(() => parseJSONTrack(data, 'track.json'), /JSON/)
  for (const invalid of [
    { point: { lat: 91, lng: 0 } },
    { point: { lat: 1, lon: 2 } },
    { point, time: 1700000000000 },
    { point, elevation: 'abc' },
  ]) {
    assert.throws(
      () => parseJSONTrack(JSON.stringify({ stream: [{ point }, invalid] }), 'track.json'),
      /point 2/,
    )
  }
})
