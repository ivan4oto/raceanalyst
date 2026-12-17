import { useEffect, useRef, useState, type CSSProperties } from 'react'
import L from 'leaflet'
import { Maximize, Minimize, Play, Pause, LocateFixed, Plus, Minus } from 'lucide-react'
import { validPosition } from './analysis/device'
import { atDistance } from './analysis/route'
import type { Route } from './analysis/types'
import { sampleTerrain } from './terrain'
import { km } from './format'

const runner =
  '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round"><circle cx="15" cy="4" r="2" fill="white" stroke="none"/><path d="m5 10 3-3 5 1 3 4 4-1M13 8l-3 6 5 2 1 5M10 14l-3 4H3"/></svg>'
const icon = L.divIcon({ className: 'runner', html: runner, iconSize: [36, 36] })
const start = L.divIcon({ className: 'start', html: '', iconSize: [17, 17] })
const finish = L.divIcon({ className: 'finish', html: '', iconSize: [18, 18] })

type Props = {
  route: Route
  demo: boolean
  d: number
  seek: (d: number) => void
  expanded: boolean
  expand: () => void
  playing: boolean
  play: () => void
}
export function RouteMap({ route, d, demo, seek, expanded, expand, playing, play }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const controls = useRef<{ map: L.Map; marker: L.Marker; fit: () => void } | undefined>(undefined)
  const seekRef = useRef(seek)
  seekRef.current = seek
  const positionRef = useRef(d)
  positionRef.current = d
  const [unavailable, setUnavailable] = useState(false)
  const positionAt = (distance: number) => {
    const part = route.mapped.find((part) => part[0].d <= distance && part.at(-1)!.d >= distance)
    if (!part) return
    const p = atDistance(part, distance)
    if (validPosition(p)) return L.latLng(p.lat, p.lon)
  }
  useEffect(() => {
    if (!route.mapped.length) return
    const map = L.map(container.current!, {
      attributionControl: false,
      zoomControl: false,
      scrollWheelZoom: false,
      zoomSnap: 0.05,
      zoomDelta: 0.75,
      maxZoom: 18,
      minZoom: demo ? 11.5 : 1,
      zoomAnimation: false,
      fadeAnimation: false,
    })
    const coordinates = route.mapped.map((group) => group.map((p) => L.latLng(p.lat, p.lon)))
    const bounds = L.latLngBounds(coordinates.flat())
    const fit = () =>
      map.fitBounds(bounds, {
        paddingTopLeft: [43, 35],
        paddingBottomRight: [map.getSize().x < 390 ? 65 : 55, 105],
        maxZoom: 16,
        animate: false,
      })
    fit()
    if (demo) {
      sampleTerrain(map)
      map.setMaxBounds(
        L.latLngBounds(
          map.unproject([2125 * 256, 1457 * 256], 12),
          map.unproject([2128 * 256, 1459 * 256], 12),
        ),
      )
    } else {
      const tiles = L.tileLayer('https://tile.opentopomap.org/{z}/{x}/{y}.png', {
        maxNativeZoom: 17,
        className: 'topo',
      })
      tiles.on('tileerror', () => setUnavailable(true))
      tiles.addTo(map)
    }
    L.polyline(coordinates, { weight: 7.5, color: 'white', opacity: 0.98, interactive: false }).addTo(
      map,
    )
    L.polyline(coordinates, { weight: 4.2, color: '#2667ef', interactive: false }).addTo(map)
    const first = coordinates[0][0],
      last = coordinates.at(-1)!.at(-1)!
    L.marker(first, { icon: start, interactive: false, keyboard: false, title: 'Start' }).addTo(map)
    if (first.distanceTo(last) > 75)
      L.marker(last, { icon: finish, interactive: false, keyboard: false, title: 'Finish' }).addTo(map)
    const marker = L.marker(first, {
      icon,
      draggable: true,
      zIndexOffset: 2000,
      keyboard: true,
      title: 'Drag runner along route',
      alt: 'Runner',
    }).addTo(map)
    let dragging = false
    const nearest = (latlng: L.LatLng) => {
      const distance = nearestDistance(route, latlng.lat, latlng.lng, positionRef.current)
      seekRef.current(distance)
      return positionAt(distance) ?? latlng
    }
    marker.on('dragstart', () => {
      dragging = true
    })
    marker.on('drag', () => {
      const p = nearest(marker.getLatLng())
      L.DomUtil.setPosition(marker.getElement()!, map.latLngToLayerPoint(p))
    })
    marker.on('dragend', () => {
      dragging = false
      marker.setLatLng(nearest(marker.getLatLng()))
    })
    map.on('click', (e) => nearest(e.latlng))
    const target = L.polyline(coordinates, { weight: 19, opacity: 0 }).addTo(map)
    target.on('mousemove', (e) => {
      if (!dragging) nearest(e.latlng)
    })
    const observer = new ResizeObserver(() => {
      map.invalidateSize({ pan: false })
      fit()
    })
    observer.observe(container.current!)
    controls.current = { map, marker, fit }
    return () => {
      observer.disconnect()
      map.remove()
      controls.current = undefined
    }
  }, [route, demo])
  useEffect(() => {
    if (!controls.current) return
    const { map, marker } = controls.current
    if (marker.getElement()?.classList.contains('leaflet-drag-target')) return
    const position = positionAt(d)
    marker.setOpacity(position ? 1 : 0)
    if (!position) return
    marker.setLatLng(position)
    const pixel = map.latLngToContainerPoint(position)
    if (pixel.y < 17 || pixel.y > map.getSize().y - 90 || pixel.x < 18 || pixel.x > map.getSize().x - 25)
      map.panTo(position, { animate: false })
  }, [d, route])
  const player = (
    <div className="player">
      <button onClick={play} aria-label={playing ? 'Pause replay' : 'Play route'}>
        {playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
      </button>
      <input
        aria-label="Runner position"
        type="range"
        min="0"
        max={route.distance}
        step="any"
        value={d}
        aria-valuetext={km(d) + ' km'}
        style={{ '--progress': (100 * d) / route.distance + '%' } as CSSProperties}
        onChange={(e) => seek(+e.target.value)}
      />
      <strong>{km(d)} km</strong>
    </div>
  )
  if (!route.mapped.length)
    return (
      <section className="indoor-player">
        <span>No GPS track recorded</span>
        {player}
      </section>
    )
  return (
    <section className="card map" aria-label="Topographic route map">
      <div className="leaflet" ref={container} />
      <div className="map-tools">
        <button
          className="square"
          onClick={expand}
          aria-label={expanded ? 'Close expanded map' : 'Expand map'}
        >
          {expanded ? <Minimize /> : <Maximize />}
        </button>
        <button className="square" onClick={() => controls.current?.fit()} aria-label="Fit route">
          <LocateFixed />
        </button>
        <div className="zoom">
          <button className="square" aria-label="Zoom in" onClick={() => controls.current?.map.zoomIn()}>
            <Plus />
          </button>
          <button
            className="square"
            aria-label="Zoom out"
            onClick={() => controls.current?.map.zoomOut()}
          >
            <Minus />
          </button>
        </div>
      </div>
      {unavailable && <span className="map-warning">Some map tiles unavailable</span>}
      {player}
      <div className="credits">
        {demo ? (
          <a
            href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md"
            target="_blank"
            rel="noreferrer"
          >
            Mapzen · EU-DEM / Copernicus
          </a>
        ) : (
          <>
            © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, SRTM ·{' '}
            <a href="https://opentopomap.org/">OpenTopoMap</a> (CC BY-SA)
          </>
        )}
      </div>
    </section>
  )
}

// Project onto edges, preserving the current leg at crossings and on return trips.
function nearestDistance(route: Route, lat: number, lon: number, current: number) {
  const scale = Math.cos((lat * Math.PI) / 180)
  let best = Infinity,
    distance = current
  for (const part of route.mapped) {
    for (let i = 1; i < part.length; i++) {
      const a = part[i - 1],
        b = part[i]
      const dx = (b.lon - a.lon) * scale,
        dy = b.lat - a.lat
      const x = (lon - a.lon) * scale,
        y = lat - a.lat
      const fraction = Math.min(1, Math.max(0, (x * dx + y * dy) / (dx * dx + dy * dy || 1)))
      const error = (x - dx * fraction) ** 2 + (y - dy * fraction) ** 2
      const along = a.d + (b.d - a.d) * fraction
      if (
        error < best - 1e-16 ||
        (Math.abs(error - best) < 1e-16 && Math.abs(along - current) < Math.abs(distance - current))
      ) {
        best = error
        distance = along
      }
    }
  }
  return distance
}
