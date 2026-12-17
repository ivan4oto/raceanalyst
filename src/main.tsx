import { useState, useRef, useEffect, useMemo, useCallback, type DragEvent } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowUpFromLine,
  CalendarDays,
  CircleHelp,
  Clock3,
  Flame,
  Gauge,
  Heart,
  Info,
  Mountain,
  Route as RouteIcon,
  Timer,
  Upload,
  X,
  Footprints,
} from 'lucide-react'
import { sensorDisplay, sensorText } from './sensorDisplay'
import { readActivity } from './analysis/import'
import { clearActivity, savedActivity, saveActivity } from './activityStorage'
import { prepareRoute } from './analysis/route'
import { analyze, type Analysis } from './analysis'
import { sampleTrack } from './sample'
import { duration, num, km, pace, metabolicDisplay, type MetabolicDisplay } from './format'
import { Profile, type Key } from './Profile'
import { useProfileSelection } from './useProfileSelection'
import { RouteMap } from './RouteMap'
import { AnalysisPanel } from './AnalysisPanel'
import 'leaflet/dist/leaflet.css'
import '@fontsource-variable/dm-sans/index.css'
import '@fontsource-variable/manrope/index.css'
import './style.css'

function Metrics({ analysis: a, metabolic }: { analysis: Analysis; metabolic: MetabolicDisplay }) {
  const { route: r, stats: s } = a
  const items = [
    { label: 'Distance', icon: RouteIcon, value: km(r.distance), unit: 'km', color: 'blue' },
    {
      label: 'Elevation gain',
      icon: Mountain,
      value: r.elevated ? num(s.gain) : '—',
      unit: 'm',
      color: 'green',
    },
    {
      label: 'Moving time',
      icon: Clock3,
      value: r.timed ? duration(r.moving) : '—',
      unit: '',
      color: 'orange',
    },
    { label: 'Avg. pace', icon: Timer, value: pace(s.pace), unit: '/km', color: 'blue' },
    {
      label: 'Avg. GAP',
      icon: Gauge,
      value: r.elevated ? pace(s.gap) : '—',
      unit: '/km',
      color: 'purple',
    },
    {
      label: s.metabolicWPerKg == null ? 'Avg. heart rate' : 'Avg. HR',
      title: 'Average heart rate',
      icon: Heart,
      value: num(s.hr ?? r.device?.hr ?? NaN),
      unit: 'bpm',
      color: 'red',
    },
  ]
  if (s.metabolicWPerKg != null) {
    items.splice(5, 0, {
      label: 'Metabolic',
      title: 'Estimated gross metabolic power',
      icon: Flame,
      value: metabolic.value(s.metabolicWPerKg),
      unit: metabolic.unit,
      color: 'amber',
    })
  }
  if (!r.elevated) {
    const available = a.sensors.filter((s) => s.avg != null)
    for (const slot of [1, 4]) {
      const channel = available.shift()
      if (!channel) break
      const { name, unit, icon } = sensorDisplay[channel.key]
      items[slot] = {
        label: 'Avg. ' + (channel.key === 'speed' ? 'speed' : name.toLowerCase()),
        icon,
        unit,
        value: sensorText(channel.key, channel.avg),
        color: items[slot].color,
      }
    }
  }
  return (
    <section
      className={s.metabolicWPerKg == null ? 'metrics card' : 'metrics card with-metabolic'}
      aria-label="Activity totals"
    >
      {items.map(({ label, icon: Icon, value, unit, color, title }) => (
        <div key={label} className="stat" title={title}>
          <div className="stat-name">
            <span className={color}>
              <Icon size={17} strokeWidth={2.2} />
            </span>
            {label}
          </div>
          <div className="value">
            {value} <span>{unit}</span>
          </div>
        </div>
      ))}
    </section>
  )
}

function Help({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => dialog.current?.showModal(), [])
  return (
    <dialog
      ref={dialog}
      onClose={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <article>
        <button className="square" onClick={close} aria-label="Close help">
          <X />
        </button>
        <h2>How it works</h2>
        <p>
          Drop one GPX, FIT, TCX or JSON file anywhere or select <b>Upload file</b>. The file stays in
          your browser. RaceAnalyst saves the last successful import here and restores it on refresh.
          Choose <b>Clear activity</b> to delete the browser copy and return to the sample. OpenTopoMap
          receives requests for tiles covering the route. The example uses simulated running data and an
          illustrated local map with real elevation contours.
        </p>
        <p>
          JSON tracks need a <code>stream</code> array with <code>point.lat</code> and{' '}
          <code>point.lng</code> in degrees. Use Unix seconds for <code>time</code> and metres for{' '}
          <code>elevation</code>.
        </p>
        <h3>Explore your run</h3>
        <p>
          Move across a graph, drag the runner, select a location on the map or use the slider. Replay
          advances by distance. The graph shows moving pace in minutes per kilometre and signed vertical
          speed in metres per hour over a local 120 m window. Negative VAM means descent.
        </p>
        <p>
          Drag across a chart or select two endpoints to see segment averages. With the chart focused,
          use the arrow keys to move and Enter to mark each endpoint. Escape clears the selection. GAP
          uses the altitude setting.
        </p>
        <h3>Watch recordings</h3>
        <p>
          FIT and TCX imports use cumulative device distance when available. Otherwise, distance comes
          from GPS or timed speed samples. Indoor runs keep the chart and replay controls without showing
          a map.
        </p>
        <p>
          Choose Sensors on the chart to see power, cadence, speed and other recorded metrics. Running
          cadence is shown in steps per minute. We double stride counts when the 90th percentile is at
          most 115. The Laps view uses the original device intervals. Watch timer time can differ from
          detected moving time.
        </p>
        <h3>Grade-adjusted pace (GAP)</h3>
        <p>
          On a steady grade, GAP is calculated as p / (1 + 2.666667g + 14.814815g²). Here p is moving
          pace and g is the grade as a decimal. A 20% descent has g = −0.20. Grades are capped at ±45%.
        </p>
        <p>
          GAP splits each kilometre when the slope changes by at least 3 percentage points or reverses
          direction. It merges stretches shorter than 30 m with a neighbour to reduce the effect of
          elevation noise. Each stretch contributes its distance multiplied by its grade cost. GAP is
          moving time divided by the total equivalent flat distance.
        </p>
        <p>Altitude is a separate adjustment.</p>
        <h3>Hybrid metabolic power</h3>
        <p>
          We estimate gross metabolic power with RE3 for running and LCDA for walking. Leave body weight
          blank for watts per kilogram (W/kg) or enter it in kilograms for watts (W). The weight applies
          only to the open activity and clears on refresh.
        </p>
        <p>
          We estimate gait from moving speed, uphill grade and cadence when available. The switch usually
          requires 10 seconds of consistent evidence. Slow running and fast walking can be difficult to
          distinguish. The Metabolic chart marks estimated running in orange and walking in blue.
        </p>
        <p>
          We use GAP’s slopes with local speeds and average power by moving time. The calculation needs
          timestamps and elevation. It skips stops and speeds above 12 m/s to reduce the effect of GPS
          jumps. The altitude toggle only affects GAP and pacing comparisons. Watch power is a separate
          reading.
        </p>
        <h3>Altitude adjustment</h3>
        <p>
          When enabled, estimated sea-level pace uses a{' '}
          <a target="_blank" rel="noreferrer" href="https://pmc.ncbi.nlm.nih.gov/articles/PMC12788364/">
            3.3% speed reduction per 1,000 m
          </a>{' '}
          of altitude, capped here at 3,000 m. This approximation affects GAP and pacing comparisons.
          Acclimatization and individual responses vary.
        </p>
        <h3>Pacing and stops</h3>
        <p>
          We compare equal-distance halves and the median slope across all pairs of ten distance blocks.
          A sustained change needs more than 2% in the same direction on both measures, with support from
          matching terrain when available. Matching weights each terrain by its shared distance. Without
          elevation we use recorded pace.
        </p>
        <p>
          FIT timer pauses count even when brief. Inferred stops require 45 seconds with a nearly
          stationary device distance or within a 20 m bounding diagonal and at most 10 m of displacement
          (3 m for two samples). Approach and departure points are trimmed around the time-weighted
          centre. Nearby device-distance stops count as one when gaps of up to 90 seconds show little
          progress and no sustained movement. Paused devices and sparse recordings can hide stops.
          Separate track segments exclude unrecorded gaps. Moving time excludes detected stops.
        </p>
        <small>
          Sample terrain by Mapzen. Europe terrain data produced using Copernicus data and information
          funded by the European Union – EU-DEM layers.
        </small>
      </article>
    </dialog>
  )
}

const demo = sampleTrack()
const initial = { name: demo.name, route: prepareRoute(demo), demo: true, id: 0 }
function App() {
  const [activity, setActivity] = useState(initial)
  const { name, route } = activity
  const [metric, setMetric] = useState<Key>('elevation')
  const [alt, setAlt] = useState(false)
  const [weight, setWeight] = useState('')
  const metabolic = useMemo(() => metabolicDisplay(Number(weight)), [weight])
  const [d, setD] = useState(route.distance * 0.31)
  const [playing, setPlaying] = useState(false)
  const [drag, setDrag] = useState(false)
  const [busy, setBusy] = useState(false)
  const [restoring, setRestoring] = useState(true)
  const [restoreFailed, setRestoreFailed] = useState(false)
  const [error, setError] = useState('')
  const [help, setHelp] = useState(false)
  const [big, setBig] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const explorer = useRef<HTMLDivElement>(null)
  const request = useRef(0)
  const a = useMemo(() => analyze(route, alt), [route, alt])
  const seek = useCallback(
    (v: number) => {
      setPlaying(false)
      setD(Math.min(route.distance, Math.max(0, v)))
    },
    [route],
  )
  const selection = useProfileSelection(route.distance, seek)
  const { select } = selection
  const showSensor = useCallback((key: Key) => {
    setMetric(key)
    setPlaying(false)
    explorer.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [])
  const jump = useCallback(
    (start: number, end?: number) => {
      select(end === undefined ? null : { start, end })
      seek(end === undefined ? start : (start + end) / 2)
      explorer.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    },
    [seek, select],
  )
  useEffect(() => {
    if (!playing) return
    let frame = 0,
      prev = performance.now()
    const tick = (now: number) => {
      const step = (route.distance * (now - prev)) / 60000
      prev = now
      setD((v) => Math.min(route.distance, v + step))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, route])
  useEffect(() => {
    if (d >= route.distance) setPlaying(false)
  }, [d, route])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBig('')
    }
    document.addEventListener('keydown', key)
    document.body.style.overflow = big ? 'hidden' : ''
    return () => document.removeEventListener('keydown', key)
  }, [big])
  useEffect(() => {
    void load()
  }, [])

  async function load(files?: FileList | null) {
    if (files !== undefined && !files?.length) return
    const id = ++request.current
    setBusy(true)
    setError('')
    setPlaying(false)
    try {
      if (files && files.length !== 1) throw new Error('Choose one activity file at a time.')
      // Snapshot the bytes before parsing so the saved copy is independent of the source file.
      const source = files?.[0]
      const input = source
        ? new File([await source.arrayBuffer()], source.name, { type: source.type })
        : await savedActivity()
      if (!input || id !== request.current) return
      const track = await readActivity(input)
      if (id !== request.current) return
      const next = prepareRoute(track)
      if (source) {
        try {
          await saveActivity(input)
        } catch {
          if (id === request.current)
            setError(
              'This activity opened, but the browser could not save it. Refreshing may restore an earlier activity.',
            )
        }
        if (id !== request.current) return
      }
      setRestoreFailed(false)
      select(null)
      setActivity({ name: track.name, route: next, demo: false, id })
      setWeight('')
      setMetric(
        next.elevated
          ? 'elevation'
          : next.timed
            ? 'pace'
            : next.points.some((p) => p.hr)
              ? 'hr'
              : (analyze(next, false).sensors[0]?.key ?? 'hr'),
      )
      setD(0)
      setBig('')
      setAlt(false)
      window.scrollTo({ top: 0 })
    } catch (e) {
      if (id !== request.current) return
      if (!files) {
        setRestoreFailed(true)
        setError('Could not restore the saved activity. Upload a file or clear the saved copy.')
      } else setError(e instanceof Error ? e.message : 'Could not read the file.')
    } finally {
      if (id === request.current) {
        setBusy(false)
        setRestoring(false)
      }
    }
  }
  async function forget() {
    const id = ++request.current
    setBusy(true)
    setError('')
    try {
      await clearActivity()
      if (id !== request.current) return
      setPlaying(false)
      setRestoreFailed(false)
      select(null)
      setActivity(initial)
      setWeight('')
      setMetric('elevation')
      setAlt(false)
      setD(initial.route.distance * 0.31)
    } catch {
      if (id === request.current) setError('The browser could not clear the saved activity.')
    } finally {
      if (id === request.current) setBusy(false)
    }
  }
  function over(e: DragEvent) {
    e.preventDefault()
    if (e.dataTransfer.types.includes('Files')) setDrag(true)
  }
  const date =
    route.date != null
      ? new Date(route.date * 1000).toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          timeZone: 'UTC',
        })
      : null
  return (
    <div
      className="app"
      onDragOver={over}
      onDragLeave={(e) => {
        if (!e.relatedTarget) setDrag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        load(e.dataTransfer.files)
      }}
    >
      <header>
        <div className="wrap">
          <div className="brand">
            <img alt="" src={import.meta.env.BASE_URL + 'mark.svg'} />
            RaceAnalyst
          </div>
          <div className="actions">
            <button className="help" onClick={() => setHelp(true)} aria-label="How it works">
              <CircleHelp size={18} />
              <span>How it works</span>
            </button>
            <input
              hidden
              ref={file}
              type="file"
              accept=".gpx,.fit,.tcx,.json,application/json,application/gpx+xml,application/vnd.garmin.tcx+xml,application/vnd.ant.fit"
              onChange={(e) => {
                load(e.target.files)
                e.target.value = ''
              }}
            />
            <button
              className="upload"
              onClick={() => file.current?.click()}
              title="Select a GPX, FIT, TCX or JSON file or drop it anywhere on this page"
            >
              <Upload size={18} />
              {busy ? 'Reading…' : 'Upload file'}
            </button>
          </div>
        </div>
      </header>
      {restoring ? (
        <main className="wrap" role="status">
          Restoring activity…
        </main>
      ) : (
        <main className="wrap">
          {error && (
            <div role="alert" className="alert">
              {error}
              <button onClick={() => setError('')} aria-label="Dismiss error">
                <X size={17} />
              </button>
            </div>
          )}
          <div className="intro">
            <div className="identity">
              <div className="title">
                <h1>{name}</h1>
                {activity.demo && <span className="badge">Sample activity</span>}
              </div>
              <div className="meta">
                <Footprints size={16} />
                {activity.demo
                  ? 'Trail run'
                  : (route.device?.sport?.replace(/^./, (s) => s.toUpperCase()) ?? 'Run')}
                {route.device && (
                  <>
                    <i />
                    {route.device.format}
                  </>
                )}
                {date && (
                  <>
                    <i />
                    <CalendarDays size={15} />
                    {date}
                  </>
                )}
                {(!activity.demo || restoreFailed) && (
                  <button
                    className="clear-activity"
                    disabled={busy}
                    onClick={forget}
                    title="Remove the browser copy and return to the sample activity"
                  >
                    <X size={14} /> Clear activity
                  </button>
                )}
              </div>
            </div>
            <div className="analysis-controls">
              {a.stats.metabolicWPerKg != null && (
                <label
                  className="weight"
                  title="Enter your body weight for hybrid metabolic power in watts"
                >
                  Body weight
                  <span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="1"
                      max="999"
                      step="any"
                      placeholder="—"
                      aria-label="Body weight in kilograms"
                      value={weight}
                      onChange={(e) => setWeight(e.target.value)}
                    />
                    kg
                  </span>
                  {weight && !metabolic.mass && <small role="alert">Use 1–999 kg</small>}
                </label>
              )}
              <div className="alt">
                <label>
                  <input
                    type="checkbox"
                    checked={alt}
                    disabled={!route.timed || !route.elevated}
                    onChange={(e) => setAlt(e.target.checked)}
                  />
                  <span className="toggle" />
                  Adjust for altitude
                </label>
                <button
                  aria-label="About altitude adjustment"
                  onClick={() => setHelp(true)}
                  title="Estimate equivalent sea-level effort in GAP and the summary"
                >
                  <Info size={15} />
                </button>
              </div>
            </div>
          </div>
          {!!route.warnings.length && (
            <div role="status" className="alert">
              {route.warnings.join(' ')}
            </div>
          )}
          <Metrics analysis={a} metabolic={metabolic} />
          <div
            className={
              'explorer ' + (!route.mapped.length ? 'indoor ' : '') + (big ? 'enlarged ' + big : '')
            }
            ref={explorer}
            key={activity.id}
          >
            <Profile
              selection={selection}
              metricKey={metric}
              setMetric={setMetric}
              analysis={a}
              metabolic={metabolic}
              d={d}
              seek={seek}
              expanded={big === 'chart'}
              expand={() => setBig(big ? '' : 'chart')}
            />
            <RouteMap
              route={route}
              d={d}
              demo={activity.demo}
              seek={seek}
              expanded={big === 'geo'}
              expand={() => setBig(big ? '' : 'geo')}
              playing={playing}
              play={() => {
                if (d === route.distance) setD(0)
                setPlaying(!playing)
              }}
            />
          </div>
          <AnalysisPanel
            key={'tabs' + activity.id}
            analysis={a}
            metabolic={metabolic}
            go={jump}
            showSensor={showSensor}
          />
          <footer>
            Drop a GPX, FIT, TCX or JSON file anywhere. This browser keeps your last imported activity.
          </footer>
        </main>
      )}
      {drag && (
        <div className="drop">
          <ArrowUpFromLine size={44} />
          Drop a GPX, FIT, TCX or JSON file here
        </div>
      )}
      {help && <Help close={() => setHelp(false)} />}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
