import { watchChecks } from './watch.mjs'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  const errors = []
  page.on('pageerror', (err) => {
    errors.push(err.message)
    console.log(err.message)
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log(msg.text())
  })
  await page.goto('http://127.0.0.1:5173/')
  await page.waitForSelector('.leaflet-image-layer', { timeout: 5000 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: '/tmp/race-desktop.png', fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: '/tmp/race-mobile.png', fullPage: true })
  assert.deepEqual(errors, [])
  await page.setViewportSize({ width: 1280, height: 840 })
  const press = async (name) => page.getByRole('button', { name, exact: true }).click()
  const text = async (selector) => page.locator(selector).innerText()
  const average = (name) => page.locator('.stat').filter({ hasText: name }).locator('.value').innerText()
  const reading = (name) =>
    page.locator('.readings > div').filter({ hasText: name }).locator('strong').innerText()
  const initialGap = await average('Avg. GAP')
  const initialMetabolic = await average('Metabolic')
  assert.match(initialMetabolic, /\d+\.\d W\/kg/)
  const metabolicGraph = page.locator('.chart-tabs').getByRole('button', { name: 'Metabolic' })
  const metabolicPanel = page.locator('.analysis-tabs').getByRole('button', { name: 'Metabolic' })
  const weight = page.getByLabel('Body weight in kilograms')
  await metabolicGraph.click()
  assert.ok(await page.locator('.plot .path').isVisible())
  assert.match(await text('.gridline >> nth=0'), /W\/kg/)
  await metabolicPanel.click()
  assert.match(await text('.detail'), /metabolic power/)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: '/tmp/race-metabolic-mobile.png', fullPage: true })
  await page.setViewportSize({ width: 1280, height: 840 })
  await page.getByRole('button', { name: 'Metabolic (W/kg)' }).click()
  const sorted = await page.locator('.detail tbody td.emphasis').allTextContents()
  assert.deepEqual(
    sorted,
    [...sorted].sort((a, b) => Number(b) - Number(a)),
  )
  await press('Elevation')
  await press('GAP')
  const firstSplit = () => text('.detail tbody tr:first-child td:nth-child(7)')
  assert.equal(await page.locator('.detail input[type=range]:visible').count(), 0)
  await press('Summary')
  const graph = page.locator('.plot')
  const spot = async () => page.locator('.runner').getAttribute('style')
  const before = await spot()
  await graph.hover({ position: { x: 120, y: 45 } })
  await page.waitForTimeout(100)
  assert.notEqual(before, await spot())
  assert.equal(await text('.tag'), await text('.player strong'))
  assert.match(await text('.readings'), /GAP/)
  const moveOnPlot = async (fraction) => {
    const chartBox = await graph.boundingBox()
    await page.mouse.move(chartBox.x + chartBox.width * fraction, chartBox.y + 45)
  }
  await moveOnPlot(0.7)
  await page.mouse.down()
  await moveOnPlot(0.2)
  await page.mouse.up()
  assert.match(await text('.range-info'), /Segment averages/)
  const selected = await text('.readings')
  await moveOnPlot(0.9)
  assert.equal(await text('.readings'), selected)
  await page.locator('.profile').screenshot({ path: '/tmp/selected-profile.png' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('.profile').screenshot({ path: '/tmp/selected-mobile.png' })
  await page.setViewportSize({ width: 1280, height: 840 })
  await graph.click()
  assert.equal(await page.locator('.range-band').count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Clear selection' }).count(), 0)
  await moveOnPlot(0.2)
  await page.mouse.down()
  await page.mouse.up()
  assert.match(await text('.range-info'), /endpoint/)
  await moveOnPlot(0.7)
  await page.mouse.down()
  await page.mouse.up()
  assert.equal(await text('.readings'), selected)
  await press('Heart rate')
  assert.equal(await text('.readings'), selected)
  await press('Elevation')
  await graph.press('Escape')
  assert.equal(await page.locator('.range-band').count(), 0)
  await graph.press('Home')
  await graph.press('Enter')
  await graph.press('End')
  await graph.press('Enter')
  assert.equal(await reading('GAP'), initialGap.split(' ')[0])
  assert.equal(await reading('Metabolic'), initialMetabolic.split(' ')[0])
  await weight.fill('70.5')
  const watts = await average('Metabolic')
  assert.match(watts, /[\d,]+ W$/)
  assert.equal(await reading('Metabolic'), watts.split(' ')[0])
  assert.equal(await average('Avg. GAP'), initialGap)
  await weight.fill('-1')
  assert.equal(await average('Metabolic'), initialMetabolic)
  await weight.fill('')
  await press('Clear selection')
  await graph.hover({ position: { x: 120, y: 45 } })
  const initial = await text('.tag')
  const runner = await page.locator('.runner').boundingBox()
  await page.mouse.move(runner.x + 16, runner.y + 16)
  await page.mouse.down()
  await page.mouse.move(runner.x + 105, runner.y + 7, { steps: 10 })
  await page.mouse.up()
  await page.waitForTimeout(100)
  assert.notEqual(initial, await text('.tag'))
  const past = await text('.tag')
  await page.locator('.player input').press('ArrowRight')
  assert.notEqual(past, await text('.tag'))
  await press('Play route')
  await page.waitForTimeout(200)
  await press('Pause replay')
  for (const tab of ['Pace', 'VAM', 'Heart rate', 'Elevation']) await press(tab)
  for (const name of ['map', 'chart']) {
    await press('Expand ' + name)
    await press('Close expanded ' + name)
  }
  await press('How it works')
  await press('Close help')
  await page.locator('.toggle').click()
  assert.notEqual(initialGap, await average('Avg. GAP'))
  assert.equal(await average('Metabolic'), initialMetabolic)
  for (const label of ['Climbs', 'Descents', 'GAP', 'Stops']) {
    await page.locator('.analysis-tabs button').filter({ hasText: label }).click()
    assert.ok((await page.locator('.detail tbody tr').count()) > 0)
    if (label === 'Climbs' || label === 'Descents') {
      const row = page.locator('.hill-row').first()
      const bounds = (await row.locator('button').innerText()).replaceAll(' ', '')
      const pace = await row.locator('td').nth(4).innerText()
      if (label === 'Climbs') await row.locator('button').click()
      else await row.locator('td').nth(2).click()
      assert.equal(await text('.range-info span:first-of-type'), bounds + ' km')
      assert.equal(await reading('Pace'), pace)
      assert.equal(await reading('Metabolic'), await row.locator('td').nth(5).innerText())
      assert.ok(await page.locator('.range-band').isVisible())
      await page.waitForTimeout(500)
    }
  }
  await press('Stop 1')
  assert.equal(await page.locator('.range-band').count(), 0)
  await page.waitForTimeout(500)
  const open = async (content) =>
    page
      .locator('[type=file]')
      .setInputFiles({ name: 'run.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(content) })
  const points = Array.from(
    { length: 101 },
    (_, i) =>
      '<trkpt lat="' +
      (45.921 + i * 0.00021) +
      '" lon="' +
      (6.87 + i * 0.00025) +
      '"><ele>' +
      (1000 + Math.min(i, 100 - i) * 3) +
      '</ele><time>' +
      new Date(1700000000000 + 10000 * i).toISOString() +
      '</time><extensions><x:hr>144</x:hr></extensions></trkpt>',
  ).join('')
  await open(
    '<gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:x="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"><trk><name>Test Activity</name><trkseg>' +
      points +
      '</trkseg></trk></gpx>',
  )
  await page.getByText('Test Activity').waitFor({ timeout: 3000 })
  assert.match(await text('.metrics'), /144/)
  await page.waitForTimeout(1500)
  await page.screenshot({ path: '/tmp/race-import.png' })
  console.log('tiles loaded', await page.locator('.leaflet-tile-loaded').count())
  await open('<gpx>')
  await page.getByRole('alert').waitFor()
  await press('Dismiss error')
  await page.reload()
  await page.getByRole('heading', { name: 'Test Activity' }).waitFor()
  assert.match(await text('.metrics'), /144/)
  const drop = async (xml) => {
    const transfer = await page.evaluateHandle((data) => {
      const dt = new DataTransfer()
      dt.items.add(new File([data], 'test.gpx', { type: 'application/gpx+xml' }))
      return dt
    }, xml)
    await page.locator('main').dispatchEvent('drop', { dataTransfer: transfer })
  }
  await drop(
    '<gpx><rte><name>Untimed</name><rtept lat="45" lon="6"><ele>40</ele></rtept><rtept lat="45.001" lon="6"><ele>60</ele></rtept></rte></gpx>',
  )
  await page.getByText('Untimed').waitFor({ timeout: 3000 })
  await page.reload()
  await page.getByRole('heading', { name: 'Untimed' }).waitFor()
  assert.ok(await page.getByRole('button', { name: 'Pace', exact: true }).isDisabled())
  assert.ok(await metabolicGraph.isDisabled())
  await open(
    '<gpx xmlns:x="urn:hr"><trk><name>Multitrack</name><trkseg>' +
      points.replace(/<ele>.*?<\/ele>/g, '') +
      '</trkseg><trkseg>' +
      points +
      '</trkseg></trk></gpx>',
  )
  await page.getByText('Multitrack').waitFor({ timeout: 3000 })
  assert.ok(await page.getByRole('button', { name: 'Elevation', exact: true }).isDisabled())
  assert.ok(await metabolicGraph.isDisabled())
  assert.doesNotMatch(await text('main'), /NaN|Infinity/)
  assert.deepEqual(errors, [])
  // Synthetic distance streams exercise the exact user-facing kilometre examples.
  const loadKm = async (name, seconds, elevation, changeAt = 500) => {
    const points = [0, changeAt, 1000]
      .map(
        (d, i) =>
          `<Trackpoint><Time>${new Date(1700000000000 + seconds * d).toISOString()}</Time><AltitudeMeters>${elevation[i]}</AltitudeMeters><DistanceMeters>${d}</DistanceMeters></Trackpoint>`,
      )
      .join('')
    const xml = `<TrainingCenterDatabase><Activities><Activity Sport="Running"><Lap><Track>${points}</Track></Lap></Activity></Activities></TrainingCenterDatabase>`
    await page
      .locator('[type=file]')
      .setInputFiles({ name: name + '.tcx', mimeType: 'application/xml', buffer: Buffer.from(xml) })
    await page.getByRole('heading', { name, exact: true }).waitFor()
    await press('GAP')
  }
  await loadKm('Walking', 1000, [500, 550, 600])
  await metabolicPanel.click()
  assert.equal(await average('Metabolic'), '6.8 W/kg')
  assert.match(await text('.gait-report'), /Walking 16:40 · 1.00 km/)
  await weight.fill('70')
  assert.equal(await average('Metabolic'), '474 W')
  assert.match(await text('.gait-report'), /113 kcal/)
  await loadKm('Level', 250, [500, 500, 500])
  assert.equal(await average('Metabolic'), '16.4 W/kg')
  await weight.fill('70')
  assert.equal(await average('Metabolic'), '1,147 W')
  await metabolicGraph.click()
  assert.equal(await reading('Metabolic'), '1,147')
  assert.match(await text('.gridline >> nth=0'), / W$/)
  await metabolicPanel.click()
  assert.equal(await text('.detail tbody td.emphasis'), '1,147')
  await loadKm('Descent', 330, [500, 400, 300])
  assert.equal(await weight.inputValue(), '')
  assert.equal(await firstSplit(), '5:12')
  await loadKm('Balanced', 300, [500, 550, 500])
  assert.equal(await firstSplit(), '4:24')
  assert.match(await text('.detail'), /full route/)
  await loadKm('Steepening climb', 330, [500, 530, 740], 300)
  assert.equal(await firstSplit(), '2:06')
  await graph.press('Home')
  await graph.press('Enter')
  await graph.press('End')
  await graph.press('Enter')
  assert.deepEqual(await Promise.all(['Pace', 'GAP', 'VAM'].map(reading)), ['5:30', '2:06', '+2,618'])
  await loadKm('Gentle hills', 300, [500, 505, 500])
  assert.equal(await page.locator('.range-band').count(), 0)
  assert.equal(await firstSplit(), '5:00')
  await loadKm('Slight rise', 300, [500, 500.1, 500.2])
  assert.equal(await firstSplit(), '5:00')
  await watchChecks(page)
  await page.reload()
  await page.getByRole('heading', { name: 'Outdoor' }).waitFor()
  const json = {
    name: 'Saved JSON',
    stream: [0, 1, 2].map((i) => ({
      point: { lat: 45 + i * 0.001, lng: 6 },
      elevation: 120 + i,
      time: 1700000000 + 30 * i,
    })),
  }
  await page.locator('[type=file]').setInputFiles({
    name: 'track.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(json)),
  })
  await page.getByRole('heading', { name: 'Saved JSON' }).waitFor()
  await page.reload()
  await page.getByRole('heading', { name: 'Saved JSON' }).waitFor()
  await press('Clear activity')
  await page.getByText('Sample activity', { exact: true }).waitFor()
  await page.reload()
  await page.getByText('Sample activity', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Browser checks passed')
} finally {
  await browser.close()
}
