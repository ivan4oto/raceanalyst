import type { Raw, Track } from './types'

function first(node: Element, name: string) {
  return node.getElementsByTagNameNS('*', name)[0]?.textContent?.trim()
}

function numeric(val?: string | null) {
  return val && Number.isFinite(+val) ? +val : undefined
}

export function parseGPX(xml: string, filename: string): Track {
  if (/<!DOCTYPE/i.test(xml)) throw new Error('GPX files with custom XML declarations are unsupported.')
  const root = new DOMParser().parseFromString(xml, 'application/xml').documentElement
  if (root.localName !== 'gpx' || root.getElementsByTagName('parsererror').length)
    throw new Error('Invalid GPX. Choose a GPX file exported from your watch or tracking app.')
  let groups = Array.from(root.getElementsByTagNameNS('*', 'trkseg'))
  if (!groups.length) groups = Array.from(root.getElementsByTagNameNS('*', 'rte'))
  if (!groups.length) groups = [root]
  const segments = groups
    .map((group) => {
      const points: Raw[] = []
      for (const p of group.getElementsByTagNameNS('*', group.localName === 'rte' ? 'rtept' : 'trkpt')) {
        const lat = numeric(p.getAttribute('lat')),
          lon = numeric(p.getAttribute('lon'))
        if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue
        const time = Date.parse(first(p, 'time') ?? '') / 1000
        const hr = numeric(first(p, 'hr') ?? first(p, 'heartrate') ?? first(p, 'HeartRateBpm'))
        points.push({
          lat,
          lon,
          ele: numeric(first(p, 'ele')),
          time: Number.isFinite(time) ? time : undefined,
          hr: hr && hr > 0 && hr < 260 ? hr : undefined,
        })
      }
      return points
    })
    .filter((part) => part.length > 1)
  const name = groups[0]?.parentElement?.localName === 'trk' && first(groups[0].parentElement, 'name')
  return { name: name || first(root, 'name') || filename.replace(/\.gpx$/i, ''), segments }
}
