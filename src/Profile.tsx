import { useMemo, type CSSProperties } from 'react'
import {
  Clock,
  Flame,
  Gauge,
  MousePointer2,
  X,
  Mountain,
  Timer,
  Heart,
  TrendingUp,
  Maximize,
  Minimize,
  ChevronDown,
  Activity,
} from 'lucide-react'
import type { Analysis } from './analysis'
import type { useProfileSelection } from './useProfileSelection'
import { sensorRange } from './analysis/sensors'
import { aggregate } from './analysis/sections'
import { atDistance } from './analysis/route'
import { duration, km, num, pace, type MetabolicDisplay } from './format'
import { sensorDisplay, sensorText, sensorValue } from './sensorDisplay'
import type { Sensor } from './analysis/device'

const metrics = [
  { key: 'elevation', name: 'Elevation', icon: Mountain, color: '#009e73', unit: 'm' },
  { key: 'pace', name: 'Pace', icon: Timer, color: '#3679f6', unit: '/km' },
  { key: 'vam', name: 'VAM', icon: TrendingUp, color: '#8856dc', unit: 'm/h' },
  { key: 'metabolic', name: 'Metabolic', icon: Flame, color: '#d66b19', unit: 'W/kg' },
  { key: 'hr', name: 'Heart rate', icon: Heart, color: '#f25a70', unit: 'bpm' },
] as const
const gapReading = { name: 'GAP', icon: Gauge, color: '#7655c8', unit: '/km' }
const elapsedReading = { name: 'Elapsed', icon: Clock, color: '#5b6b7c', unit: '' }

// Moving time plus every stop passed so far.
function elapsedAt(a: Analysis, d: number) {
  const { route } = a
  const stopped = route.stops.reduce((sum, s) => sum + (s.d <= d ? s.seconds : 0), 0)
  return atDistance(route.points, d).t + stopped
}
type CoreKey = (typeof metrics)[number]['key']
export type Key = CoreKey | Sensor
function isSensor(key: Key | 'gap' | 'elapsed'): key is Sensor {
  return key in sensorDisplay
}

function niceStep(range: number, count: number) {
  const x = range / count
  const p = 10 ** Math.floor(Math.log10(x))
  return ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((v) => v * p >= x) ?? 10) * p
}

function reading(a: Analysis, d: number) {
  const p = atDistance(a.route.points, d)
  const part = a.route.parts.find((group) => group[0].part === p.part)!
  const s = aggregate(a.sections, Math.max(part[0].d, d - 60), Math.min(part.at(-1)!.d, d + 60))
  const raw = a.route.device ? atDistance(a.route.samples[a.route.parts.indexOf(part)], d) : p
  return {
    elapsed: elapsedAt(a, d),
    elevation: p.z,
    pace: s.pace,
    gap: s.gap,
    metabolic: s.metabolicWPerKg ?? NaN,
    vam: s.vam,
    hr: raw.hr ?? NaN,
    part: p.part,
    raw,
  }
}

function graph(a: Analysis, key: Key, mass?: number) {
  const { distance, points } = a.route
  const n = Math.min(
    isSensor(key) ? a.route.samples.reduce((sum, part) => sum + part.length, 0) : points.length,
    2000,
  )
  const data = Array.from({ length: n }, (_, i) => {
    const d = (distance * i) / (n - 1)
    const s = reading(a, d)
    return {
      x: d / distance,
      value: isSensor(key) ? sensorValue(key, s.raw[key]) : s[key] * (mass ?? 1),
      part: s.part,
    }
  })
  const values = data.map((p) => p.value).filter(Number.isFinite)
  if (!values.length) return null
  const min = Math.min(...values),
    max = Math.max(...values)
  const resolution = key === 'metabolic' && !mass ? 0.1 : 1
  const margin = Math.max(2 * resolution, (max - min) * 0.05)
  const step = Math.max(resolution, niceStep(max - min + margin * 2, 4.7))
  const low = Math.floor((min - margin * 0.3) / step) * step
  const high = Math.ceil((max + margin) / step) * step
  const y = (v: number) => (key === 'pace' ? (v - low) / (high - low) : (high - v) / (high - low))
  const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step)
  const dx = niceStep(distance / 1000, 6)
  const xs = Array.from(
    { length: Math.floor(distance / (1000 * dx) + 0.000001) + 1 },
    (_, i) => +(i * dx).toFixed(4),
  )
  if (distance / 1000 - xs.at(-1)! > 0.8 * dx) xs.push(+(distance / 1000).toFixed(2))
  const paths: { line: string; fill: string }[] = []
  let line = '',
    start = 0,
    last = 0
  for (const [i, p] of data.entries()) {
    if (Number.isFinite(p.value)) {
      if (!line) start = p.x * 1000
      last = p.x * 1000
      line += (line ? 'L' : 'M') + last.toFixed(2) + ' ' + (y(p.value) * 300).toFixed(2)
    }
    if (line && (!Number.isFinite(p.value) || p.part !== data[i + 1]?.part)) {
      paths.push({ line, fill: line + 'L' + last + ' 300H' + start + 'Z' })
      line = ''
    }
  }
  return { ticks, xs, y, paths }
}

type Props = {
  selection: ReturnType<typeof useProfileSelection>
  metricKey: Key
  setMetric: (k: Key) => void
  analysis: Analysis
  metabolic: MetabolicDisplay
  d: number
  seek: (d: number) => void
  expanded: boolean
  expand: () => void
}
export function Profile({
  selection,
  analysis: a,
  metabolic,
  d,
  seek,
  expanded,
  expand,
  metricKey: key,
  setMetric: set,
}: Props) {
  const { route } = a
  const extra = isSensor(key) ? key : null
  const available = {
    elevation: route.elevated,
    pace: route.timed,
    gap: route.timed && route.elevated,
    metabolic: a.stats.metabolicWPerKg != null,
    vam: route.timed && route.elevated,
    hr: route.points.some((p) => p.hr),
  }
  const metric = extra ? sensorDisplay[extra] : metrics.find((m) => m.key === key)!
  const mass = key === 'metabolic' ? metabolic.mass : undefined
  const plot = useMemo(() => graph(a, key, mass), [a, key, mass])
  const tickLabel = (v: number) => {
    if (key === 'pace') return pace(v)
    if (key === 'metabolic') return Number(v.toFixed(2)) + ' ' + metabolic.unit
    return num(v) + (key === 'elevation' ? ' m' : '')
  }
  const s = reading(a, d)
  const x = (d / route.distance) * 100
  const ExtraIcon = extra ? sensorDisplay[extra].icon : Activity
  const remaining = a.sensors.filter((s) => s.key !== extra)
  const { range, anchor, clear, mark, handlers } = selection
  // Cadence stays on the chart but is not shown as a reading.
  const sensorReading = extra && extra !== 'cadence' ? extra : null
  const readings: (Key | 'gap' | 'elapsed')[] = sensorReading
    ? [sensorReading, 'elapsed', 'elevation', 'pace', 'gap', 'hr']
    : ['elapsed', 'elevation', 'pace', 'gap', 'vam', 'hr']
  if (available.metabolic) readings.splice(readings.indexOf('gap') + 1, 0, 'metabolic')
  const spare = remaining.filter((s) => s.key !== 'cadence')
  for (const [i, k] of readings.entries()) {
    if (k !== 'elapsed' && !isSensor(k) && !available[k] && spare.length)
      readings[i] = spare.shift()!.key
  }
  const averages = useMemo(() => {
    if (!range) return null
    const { start, end } = range
    const stats = aggregate(a.sections, start, end)
    return {
      elapsed: elapsedAt(a, end) - elapsedAt(a, start),
      elevation: sensorRange(route, 'z', start, end).avg ?? NaN,
      pace: stats.pace,
      gap: stats.gap,
      metabolic: stats.metabolicWPerKg ?? NaN,
      vam: stats.vam,
      hr: sensorRange(route, 'hr', start, end).avg ?? NaN,
    }
  }, [a, route, range])
  const sensorAverages = useMemo(() => {
    const values: Partial<Record<Sensor, number>> = {}
    if (range)
      for (const k of readings) {
        if (isSensor(k)) values[k] = sensorRange(route, k, range.start, range.end).avg
      }
    return values
  }, [route, range, extra])
  const values = averages ?? s
  const marker = range?.start ?? anchor
  return (
    <section
      className={
        'card profile' +
        (a.sensors.length ? ' with-sensors' : '') +
        (available.metabolic ? ' with-metabolic' : '')
      }
      aria-label="Activity profile"
      style={{ '--metric': metric.color } as CSSProperties}
    >
      <div className="chart-head">
        <div className="chart-tabs" role="group" aria-label="Graph metric">
          {metrics.map(({ key: k, name, icon: Icon, color }) => (
            <button
              key={k}
              disabled={!available[k]}
              aria-pressed={key === k}
              onClick={() => set(k)}
              title={
                !available[k]
                  ? name + ' data unavailable'
                  : k === 'metabolic'
                    ? 'hybrid metabolic power'
                    : name
              }
              style={{ '--tab': color } as CSSProperties}
            >
              <Icon size={17} />
              {name}
            </button>
          ))}
          {a.sensors.length > 0 && (
            <label className={'sensor-select' + (extra ? ' active' : '')}>
              <ExtraIcon size={16} />
              <span>{extra ? metric.name : 'Sensors'}</span>
              <ChevronDown size={14} />
              <select
                aria-label="Sensor graph"
                value={extra ?? ''}
                onChange={(e) => set(e.target.value as Sensor)}
              >
                <option value="" disabled>
                  Sensor graphs
                </option>
                {a.sensors.map(({ key: k }) => (
                  <option key={k} value={k}>
                    {sensorDisplay[k].name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <button
          className="square"
          onClick={expand}
          aria-label={expanded ? 'Close expanded chart' : 'Expand chart'}
        >
          {expanded ? <Minimize /> : <Maximize />}
        </button>
      </div>
      {plot && (isSensor(key) || available[key]) ? (
        <div className={key === 'metabolic' ? 'graph metabolic' : 'graph'}>
          <div
            className="plot"
            {...handlers}
            aria-describedby="range-help"
            role="slider"
            aria-label="Graph distance"
            aria-valuetext={km(d) + ' km'}
            aria-valuemin={0}
            aria-valuemax={Math.round(route.distance)}
            aria-valuenow={Math.round(d)}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                if (!e.repeat) mark(d)
              } else if (e.key === 'Escape' && (range || anchor !== null)) {
                e.stopPropagation()
                clear()
              } else if (e.key === 'Home' || e.key === 'End') {
                e.preventDefault()
                seek(e.key === 'Home' ? 0 : route.distance)
              } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault()
                seek(d + ((e.key === 'ArrowRight' ? 1 : -1) * route.distance) / 200)
              }
            }}
          >
            {plot.ticks.map((v) => (
              <div key={v} className="gridline" style={{ top: plot.y(v) * 100 + '%' }}>
                <span>{tickLabel(v)}</span>
              </div>
            ))}
            {plot.xs.map((v) => (
              <div
                key={v}
                className="x-label"
                style={{ left: Math.min(100, (v * 100000) / route.distance) + '%' }}
              >
                {v} km
              </div>
            ))}
            <svg className="path" viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true">
              {key === 'metabolic' &&
                a.gait.spans.map((span) => (
                  <rect
                    key={span.start}
                    x={(1000 * span.start) / route.distance}
                    width={(1000 * (span.end - span.start)) / route.distance}
                    y="291"
                    height="9"
                    fill={span.walking ? '#3679f6' : metric.color}
                  />
                ))}
              <defs>
                <linearGradient id="wash" x1="0" x2="0" y1="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={key === 'elevation' ? '#18c787' : metric.color}
                    stopOpacity=".62"
                  />
                  <stop
                    offset="100%"
                    stopColor={key === 'elevation' ? '#68eaaa' : metric.color}
                    stopOpacity=".09"
                  />
                </linearGradient>
              </defs>
              {plot.paths.map(({ line, fill }, i) => (
                <g key={i}>
                  <path d={fill} fill="url(#wash)" />
                  <path
                    d={line}
                    fill="none"
                    stroke={metric.color}
                    strokeWidth="2.25"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              ))}
            </svg>
            {marker !== null && (
              <div
                className="range-band"
                style={{
                  left: (100 * marker) / route.distance + '%',
                  width: (range ? (100 * (range.end - range.start)) / route.distance : 0) + '%',
                }}
              />
            )}
            <div className="hair" style={{ left: x + '%' }}>
              <div
                className="tag"
                style={{
                  transform:
                    'translateX(' +
                    -Math.max(15, Math.min(85, 50 + (x < 8 ? x - 8 : x > 92 ? x - 92 : 0) * 5)) +
                    '%)',
                }}
              >
                {km(d)} km
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="empty">No graph data for this recording.</div>
      )}
      <div id="range-help" className={'range-info' + (marker !== null ? ' active' : '')}>
        {range ? (
          <>
            <b>Segment averages</b>
            <span>
              {km(range.start)}–{km(range.end)} km
            </span>
            <span className="range-length">{km(range.end - range.start)} km selected</span>
          </>
        ) : anchor !== null ? (
          <span>Start at {km(anchor)} km · Choose an endpoint</span>
        ) : (
          <>
            <MousePointer2 size={13} />{' '}
            {key === 'metabolic' ? (
              <>
                <b className="running-key">Run</b>
                <b className="walking-key">Walk</b> · Drag for averages
              </>
            ) : (
              'Drag or select two points for segment averages'
            )}
          </>
        )}
        {marker !== null && (
          <button aria-label="Clear selection" onClick={clear}>
            <X size={14} />
            Clear
          </button>
        )}
      </div>
      <div className={sensorReading ? 'readings has-extra' : 'readings'}>
        {readings.map((k) => {
          const {
            icon: Icon,
            name,
            unit,
            color,
          } = k === 'gap'
            ? gapReading
            : k === 'elapsed'
              ? elapsedReading
              : isSensor(k)
                ? sensorDisplay[k]
                : metrics.find((m) => m.key === k)!
          const value = isSensor(k)
            ? sensorText(k, range ? sensorAverages[k] : s.raw[k])
            : k === 'elapsed'
              ? route.timed
                ? duration(values.elapsed)
                : '—'
              : !available[k]
                ? '—'
                : k === 'metabolic'
                  ? metabolic.value(values.metabolic)
                  : k === 'pace' || k === 'gap'
                    ? pace(values[k])
                    : (k === 'vam' && values[k] > 0.5 ? '+' : '') + num(values[k])
          return (
            <div key={k}>
              <div className="small" title={k === 'metabolic' ? 'hybrid metabolic power' : name}>
                <Icon color={color} size={16} />
                <span className="sensor-title">{name}</span>
              </div>
              <strong>{value}</strong> <span>{k === 'metabolic' ? metabolic.unit : unit}</span>
            </div>
          )
        })}
      </div>
    </section>
  )
}
