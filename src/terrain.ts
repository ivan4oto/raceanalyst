import L from 'leaflet'

// Decode the bundled Mapzen Terrarium height grid. Render slope shading,
// hypsometric tints and contour intervals in projected map coordinates.
let terrain: Promise<string> | undefined
async function renderTerrain() {
  const w = 768,
    h = 512
  const grid = document.createElement('canvas')
  grid.width = w
  grid.height = h
  const ctx = grid.getContext('2d')!
  await Promise.all(
    Array.from({ length: 6 }, async (_, i) => {
      const image = new Image()
      const x = i % 3,
        y = Math.floor(i / 3)
      image.src = import.meta.env.BASE_URL + 'terrain/' + (2125 + x) + '-' + (1457 + y) + '.png'
      await image.decode()
      ctx.drawImage(image, x * 256, y * 256)
    }),
  )
  const raw = ctx.getImageData(0, 0, w, h).data
  const z = Float32Array.from(
    { length: w * h },
    (_, i) => raw[i * 4] * 256 + raw[i * 4 + 1] + raw[i * 4 + 2] / 256 - 32768,
  )
  const scale = 3
  grid.width = w * scale
  grid.height = h * scale
  const out = ctx.createImageData(grid.width, grid.height)
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  for (let y = 0; y < grid.height; y++)
    for (let x = 0; x < grid.width; x++) {
      const ix = Math.min(w - 2, Math.floor(x / scale)),
        iy = Math.min(h - 2, Math.floor(y / scale))
      const a = iy * w + ix,
        b = a + w,
        u = x / scale - ix,
        v = y / scale - iy
      const top = z[a] * (1 - u) + z[a + 1] * u,
        bottom = z[b] * (1 - u) + z[b + 1] * u
      const height = top * (1 - v) + bottom * v
      const slope = (z[a + 1] - z[a]) * (1 - v) + (z[b + 1] - z[b]) * v
      const shade = Math.max(-36, Math.min(31, (slope + bottom - top) * 0.72))
      const step = height % 60
      const contour = clamp(1 - Math.min(step, 60 - step) / (2 + Math.hypot(slope, bottom - top) * 0.27))
      const forest = clamp((height - 1100) / 220) * clamp((2180 - height) / 470)
      const snow = clamp((height - 2150) / 900)
      const light = shade - contour * (height % 300 < 30 || height % 300 > 270 ? 48 : 30)
      const offset = (y * grid.width + x) * 4
      out.data[offset] = 243 - 59 * forest + light - 6 * snow
      out.data[offset + 1] = 240 - 18 * forest + light + 4 * snow
      out.data[offset + 2] = 221 - 39 * forest + light + 22 * snow
      out.data[offset + 3] = 255
    }
  ctx.putImageData(out, 0, 0)
  return grid.toDataURL('image/webp', 0.94)
}

export function sampleTerrain(map: L.Map) {
  terrain ??= renderTerrain()
  const bounds = L.latLngBounds(
    map.unproject([2125 * 256, 1457 * 256], 12),
    map.unproject([2128 * 256, 1459 * 256], 12),
  )
  terrain
    .then((url) => {
      if (map.getContainer().querySelector('.leaflet-pane'))
        L.imageOverlay(url, bounds, { pane: 'tilePane' }).addTo(map)
    })
    .catch(() => {
      terrain = undefined
    })
  const river: L.LatLngTuple[] = [
    [45.893, 6.796],
    [45.904, 6.824],
    [45.912, 6.848],
    [45.92, 6.864],
    [45.921, 6.87],
    [45.925, 6.874],
    [45.93, 6.883],
    [45.932, 6.89],
    [45.943, 6.9],
    [45.949, 6.909],
    [45.955, 6.916],
    [45.961, 6.918],
    [45.964, 6.925],
    [45.974, 6.93],
    [45.98, 6.939],
    [45.995, 6.944],
    [46.009, 6.957],
  ]
  L.polyline(river, { color: '#77bfeb', weight: 2.4, opacity: 0.9, interactive: false }).addTo(map)
  const road = river.map(([lat, lng], i) =>
    L.latLng(lat + 0.0009 * Math.sin(i), lng + 0.0025 + 0.001 * Math.sin(i)),
  )
  L.polyline(road, { color: 'white', weight: 4, interactive: false }).addTo(map)
  L.polyline(road, { color: '#ffd581', weight: 2, interactive: false }).addTo(map)
  const labels: [number, number, string][] = [
    [45.917, 6.863, 'Chamonix'],
    [45.937, 6.892, 'Les Praz'],
    [45.984, 6.947, 'Argentière'],
    [45.956, 6.921, 'Les Bois'],
    [45.968, 6.85, 'Aiguilles Rouges'],
    [45.929, 6.958, 'Les Drus'],
    [45.954, 6.806, 'Le Brévent'],
    [45.986, 6.893, 'Lac Blanc'],
    [45.908, 6.827, 'Les Bossons'],
  ]
  labels.forEach(([lat, lng, name], i) => {
    L.marker([lat, lng], {
      interactive: false,
      keyboard: false,
      icon: L.divIcon({ className: 'place place-' + i, html: name, iconSize: [110, 18] }),
    }).addTo(map)
  })
}
