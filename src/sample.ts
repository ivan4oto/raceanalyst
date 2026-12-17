import { distance } from './analysis/stops'
import type { Geo, Raw, Track } from './analysis/types'

// Relative energy cost of running at a grade, used to pace the synthetic track.
function runningCost(grade: number) {
  return 3.6 + grade * (19.5 + grade * (46.3 + grade * (-43.3 + grade * (-30.4 + grade * 155.4))))
}

// Synthetic demonstration track in the Chamonix valley. It goes through
// the same route processing and analysis as an uploaded file.
const path = [
  [45.923, 6.869],
  [45.925, 6.864],
  [45.93, 6.864],
  [45.934, 6.854],
  [45.938, 6.855],
  [45.943, 6.85],
  [45.942, 6.86],
  [45.946, 6.867],
  [45.944, 6.876],
  [45.948, 6.881],
  [45.954, 6.88],
  [45.956, 6.889],
  [45.963, 6.891],
  [45.967, 6.897],
  [45.973, 6.896],
  [45.972, 6.906],
  [45.979, 6.914],
  [45.98, 6.922],
  [45.982, 6.929],
  [45.976, 6.94],
  [45.977, 6.948],
  [45.97, 6.959],
  [45.968, 6.95],
  [45.96, 6.951],
  [45.961, 6.939],
  [45.954, 6.931],
  [45.952, 6.923],
  [45.944, 6.92],
  [45.94, 6.925],
  [45.933, 6.915],
  [45.934, 6.902],
  [45.928, 6.898],
  [45.929, 6.889],
  [45.923, 6.885],
  [45.921, 6.877],
  [45.923, 6.869],
]
const profile = [
  [0, 1038],
  [0.035, 1100],
  [0.064, 1330],
  [0.08, 1310],
  [0.133, 1670],
  [0.151, 1705],
  [0.19, 1550],
  [0.22, 1410],
  [0.25, 1450],
  [0.28, 1590],
  [0.293, 1600],
  [0.35, 2020],
  [0.379, 2110],
  [0.4, 2060],
  [0.437, 1870],
  [0.466, 1945],
  [0.501, 2210],
  [0.53, 2325],
  [0.56, 2160],
  [0.585, 2100],
  [0.64, 1630],
  [0.68, 1510],
  [0.712, 1270],
  [0.74, 1260],
  [0.766, 1370],
  [0.81, 1620],
  [0.836, 1580],
  [0.854, 1440],
  [0.87, 1460],
  [0.91, 1200],
  [0.936, 1170],
  [0.957, 1080],
  [1, 1038],
]

export function sampleTrack(): Track {
  const points: (Geo & Raw)[] = []
  let seed = 43
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5
  const sin = Math.sin
  let t = Date.parse('2025-06-14T06:24:00Z') / 1000
  let previousElevation = profile[0][1]
  const n = (path.length - 1) * 32
  for (let i = 0; i <= n; i++) {
    const f = i / n,
      k = Math.min(path.length - 2, Math.floor(i / 32)),
      r = i / 32 - k
    const [lat, lon] = path[k].map((a, j) => a + (path[k + 1][j] - a) * r)
    const l = profile.findIndex(([x]) => x >= f) || 1
    const [x0, z0] = profile[l - 1],
      [x1, z1] = profile[l]
    const z =
      z0 +
      ((z1 - z0) * (f - x0)) / (x1 - x0) +
      9 * sin(i * 0.27) +
      7 * sin(i * 0.075) +
      4 * sin(i * 0.52)
    const p: Geo & Raw = {
      lat: lat + 0.00026 * sin(i * 0.35) + 0.00012 * sin(i * 0.61) + rand() * 0.00011,
      lon: lon + 0.00044 * sin(i * 0.29) + 0.00016 * sin(i * 0.6) + rand() * 0.00026,
      ele: z + rand() * 12,
    }
    const len = i ? distance(points.at(-1)!, p) : 0
    const grade = i ? (z - previousElevation) / len : 0
    if (i)
      t +=
        (len *
          0.321 *
          (1 + 0.16 * f + 0.044 * sin(i * 0.1) + 0.05 * sin(i * 0.039) + rand() * 0.12) *
          runningCost(Math.max(-0.25, Math.min(0.32, grade)))) /
        3.6
    p.time = t
    p.hr = Math.round(
      147 + Math.min(16, Math.max(-12, grade * 87)) + f * 10 + 4 * sin(i * 0.038) + rand() * 5,
    )
    points.push(p)
    previousElevation = z
    if (i === 351 || i === 810) {
      t += i === 351 ? 85 : 63
      points.push({ ...p, time: t })
    }
  }
  return { name: 'Chamonix Trail Loop', segments: [points], demo: true }
}
