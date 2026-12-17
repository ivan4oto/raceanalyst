import { Encoder } from '@garmin/fitsdk'
import assert from 'node:assert/strict'

const date = (t) => new Date(1700000000000 + t * 1000)
function fit() {
  const encoder = new Encoder()
  encoder.writeMesg({ mesgNum: 0, type: 'activity', timeCreated: date(0), manufacturer: 'garmin' })
  for (let i = 0; i <= 200; i++) {
    encoder.writeMesg({
      mesgNum: 20,
      timestamp: date(i * 3),
      positionLat: Math.round(((45.921 + i * 0.00006) * 2 ** 31) / 180),
      positionLong: Math.round(((6.87 + i * 0.000091) * 2 ** 31) / 180),
      distance: 10 * i,
      enhancedAltitude: 1000 + Math.min(i, 200 - i),
      enhancedSpeed: 3 + 0.1 * Math.cos(i / 10),
      power: Math.round(235 + 22 * Math.sin(i / 13) + 13 * Math.cos(i / 22)),
      heartRate: 140 + Math.round(i / 20),
      cadence: 84 + Math.round(4 * Math.sin(i / 8)),
      stanceTime: 225 + i / 10,
      verticalOscillation: 75 + i / 20,
      stepLength: 1030 + i / 10,
      temperature: 19 + Math.round(i / 50),
    })
    if (i === 100 || i === 200)
      encoder.writeMesg({
        mesgNum: 19,
        startTime: date((i - 100) * 3),
        timestamp: date(i * 3),
        totalDistance: 1000,
        totalTimerTime: 300,
        avgCadence: 86,
        avgPower: 240,
        avgHeartRate: 145,
        totalCalories: 68,
      })
  }
  encoder.writeMesg({
    mesgNum: 18,
    sport: 'running',
    startTime: date(0),
    timestamp: date(600),
    totalTimerTime: 600,
    totalCalories: 136,
  })
  return Buffer.from(encoder.close())
}
function tcx() {
  const laps = [0, 1]
    .map((n) => {
      const samples = Array.from(
        { length: 101 },
        (_, i) => `<Trackpoint>
    <Time>${date((100 * n + i) * 3).toISOString()}</Time>
    <DistanceMeters>${i * 10}</DistanceMeters>
    <HeartRateBpm><Value>${140 + n * 10}</Value></HeartRateBpm>
    <Extensions><ns3:TPX><ns3:RunCadence>85</ns3:RunCadence>
    <ns3:Speed>3.32</ns3:Speed><ns3:Watts>${210 + i}</ns3:Watts></ns3:TPX></Extensions></Trackpoint>`,
      ).join('')
      return `<Lap StartTime="${date(300 * n).toISOString()}"><TotalTimeSeconds>300</TotalTimeSeconds><DistanceMeters>1000</DistanceMeters>
      <Calories>61</Calories><Track>${samples}</Track></Lap>`
    })
    .join('')
  return `<?xml version="1.0"?><TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"
 xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2"><Activities><Activity Sport="Running">${laps}</Activity></Activities></TrainingCenterDatabase>`
}

export async function watchChecks(page) {
  const upload = (name, buffer) =>
    page.locator('[type=file]').setInputFiles({ name, buffer, mimeType: 'application/octet-stream' })
  const text = (selector) => page.locator(selector).innerText()
  await upload('Alpine run.FIT', fit())
  await page.getByText('Alpine run', { exact: true }).waitFor({ timeout: 5000 })
  await page.reload()
  await page.getByRole('heading', { name: 'Alpine run' }).waitFor()
  assert.match(await text('.metrics'), /2.00/)
  assert.match(await text('.recorded'), /136 kcal/)
  assert.equal(await page.locator('.recorded tbody tr').count(), 7)
  const select = page.getByLabel('Sensor graph')
  for (const key of [
    'cadence',
    'oscillation',
    'speed',
    'temperature',
    'contact',
    'stepLength',
    'power',
  ]) {
    await select.selectOption(key)
    assert.ok((await page.locator('.plot .path path').count()) >= 2)
    assert.doesNotMatch(await text('.readings'), /NaN|Infinity/)
  }
  await page.locator('.plot').hover({ position: { x: 200, y: 80 } })
  await page.waitForTimeout(500)
  await page.screenshot({ path: '/tmp/race-fit.png', fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: '/tmp/race-fit-phone.png', fullPage: true })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.setViewportSize({ width: 1280, height: 840 })
  await page.locator('.analysis-tabs button').filter({ hasText: 'Laps' }).click()
  assert.match(await text('.detail'), /172 spm/)
  assert.match(await text('.detail'), /240 W/)
  assert.match(await text('.detail'), /Metabolic \(W\/kg\)/)
  await page.getByRole('button', { name: 'Lap 2' }).click()
  assert.equal(await text('.tag'), '1.50 km')
  const transfer = await page.evaluateHandle((data) => {
    const dt = new DataTransfer()
    dt.items.add(new File([data], 'Treadmill.TCX', { type: 'application/xml' }))
    return dt
  }, tcx())
  await page.locator('main').dispatchEvent('drop', { dataTransfer: transfer })
  await page.getByText('Treadmill', { exact: true }).waitFor({ timeout: 3000 })
  assert.equal(await page.locator('.leaflet').count(), 0)
  assert.match(await text('.metrics'), /2.00/)
  assert.match(await text('.metrics'), /145/)
  assert.match(await text('.metrics'), /170 spm/)
  assert.match(await text('.metrics'), /260 W/)
  assert.match(await text('.recorded'), /170 spm/)
  assert.match(await text('.recorded'), /122 kcal/)
  await page.getByRole('button', { name: 'Power', exact: true }).click()
  await page.waitForTimeout(500)
  assert.equal(await select.inputValue(), 'power')
  await page.screenshot({ path: '/tmp/race-tcx.png', fullPage: true })
  const outdoor = tcx()
    .replace(/<DistanceMeters>.*?<\/DistanceMeters>/g, '')
    .replace(/<Time>(.*?)<\/Time>/g, (_, t) => {
      const i = (Date.parse(t) - date(0).getTime()) / 3000
      return `<Time>${t}</Time><Position><LatitudeDegrees>${45.921 + i * 0.00006}</LatitudeDegrees><LongitudeDegrees>${6.87 + i * 0.000091}</LongitudeDegrees></Position><AltitudeMeters>${1100 + i * 0.6}</AltitudeMeters>`
    })
  await upload('Outdoor.tcx', Buffer.from(outdoor))
  await page.getByText('Outdoor', { exact: true }).waitFor({ timeout: 3000 })
  assert.equal(await page.locator('.leaflet').count(), 1)
  assert.match(await text('.recorded'), /GPS/)
  await page.locator('.analysis-tabs button').filter({ hasText: 'Climbs' }).click()
  assert.match(await text('.detail'), /170 spm/)
  assert.match(await text('.detail'), /Avg power/)
  for (const name of ['bad.fit', 'bad.tcx']) {
    await upload(name, Buffer.from('bad data'))
    await page.getByRole('alert').waitFor({ timeout: 3000 })
    await page.getByRole('button', { name: 'Dismiss error' }).click()
    assert.equal(await text('h1'), 'Outdoor')
  }
}
