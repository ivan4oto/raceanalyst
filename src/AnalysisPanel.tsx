import { DeviceReport, LapTable } from './DeviceReport'
import type { Sensor } from './analysis/device'
import { sensorRange } from './analysis/sensors'
import { memo, useState, type ReactNode } from 'react'
import {
  Activity,
  Flag,
  ArrowDownRight,
  ArrowUpRight,
  ChartNoAxesCombined,
  CirclePause,
  Gauge,
  Mountain,
  MoveRight,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import type { Analysis } from './analysis'
import { duration, num, km, pace, pct, delta } from './format'

type Sort = { key: unknown; col: number; desc: boolean } | null

// Sorts rows by the numeric value of a column; rows without a value stay last.
function useSort<T>(rows: T[], cols: ((row: T) => number | null | undefined)[], key: unknown) {
  const [sort, setSort] = useState<Sort>(null)
  const active = sort && sort.key === key && sort.col < cols.length ? sort : null
  const order = rows.map((row, index) => ({ row, index }))
  if (active) {
    const get = cols[active.col]
    const sign = active.desc ? -1 : 1
    const value = (r: T) => {
      const v = get(r)
      return v == null || !Number.isFinite(v) ? null : v
    }
    order.sort((x, y) => {
      const a = value(x.row),
        b = value(y.row)
      if (a == null || b == null) return a == null && b == null ? x.index - y.index : a == null ? 1 : -1
      return a === b ? x.index - y.index : sign * (a - b)
    })
  }
  const th = (col: number, label: ReactNode) => (
    <th aria-sort={active?.col === col ? (active.desc ? 'descending' : 'ascending') : undefined}>
      <button
        className="sort"
        onClick={() =>
          setSort(active?.col === col ? { key, col, desc: !active.desc } : { key, col, desc: col !== 0 })
        }
      >
        {label}
        <i aria-hidden="true">{active?.col === col ? (active.desc ? '▾' : '▴') : ''}</i>
      </button>
    </th>
  )
  return { order, th }
}

function Summary({ a }: { a: Analysis }) {
  const { summary: s, route: r } = a
  const adjusted = r.elevated ? 'grade-adjusted ' : ''
  const metric = r.elevated ? 'gap' : 'pace'
  const limited = s.label === 'Limited pacing data'
  const comparison =
    a.sensors.find((sensor) => sensor.key === 'power' && sensor.comparable) ??
    a.sensors.find((sensor) => sensor.key === 'cadence' && sensor.comparable)
  const Insight =
    s.label === 'Pace dropped off'
      ? TrendingDown
      : s.label === 'Progressive pacing'
        ? TrendingUp
        : Activity
  return (
    <div className="summary">
      <article className="insight">
        <h3>
          <span>
            <Insight size={21} />
          </span>
          {s.label}
        </h3>
        {!r.timed ? (
          <p>
            This route covers {km(r.distance)} km
            {r.elevated && ' with ' + num(a.stats.gain) + ' m of ascent'}. Use a timestamped track for
            performance comparisons.
          </p>
        ) : limited ? (
          <p>
            This track has too little timed distance for a reliable pacing trend. Moving time was{' '}
            {duration(r.moving)}.
          </p>
        ) : (
          <>
            <p>
              Your {adjusted}pace was <b>{delta(s.halfChange)}</b> in the second half. You averaged{' '}
              <b>{pace(s.first[metric])} /km</b> in the first half and{' '}
              <b>{pace(s.second[metric])} /km</b> in the second.{' '}
              {Math.abs(s.trend) > 0.02
                ? 'The trend across all ten distance blocks was ' + delta(s.trend) + '.'
                : Math.abs(s.finishChange) > 0.05
                  ? 'The final 10% was ' +
                    delta(s.finishChange) +
                    ' than the rest, with no sustained trend across the run.'
                  : 'Pace stayed broadly even across the ten distance blocks.'}
            </p>
            <p>
              {s.matched != null
                ? 'On comparable terrain, your adjusted pace was ' + delta(s.matched) + '. '
                : ''}
              {comparison && (
                <>
                  {comparison.key === 'power' ? 'Power' : 'Cadence'} averaged{' '}
                  <b>
                    {num(comparison.first!)} {comparison.key === 'power' ? 'W' : 'spm'}
                  </b>{' '}
                  in the first half and{' '}
                  <b>
                    {num(comparison.second!)} {comparison.key === 'power' ? 'W' : 'spm'}
                  </b>{' '}
                  in the second.{' '}
                </>
              )}
              {r.stops.length
                ? 'You stopped ' +
                  r.stops.length +
                  (r.stops.length === 1 ? ' time' : ' times') +
                  ' for ' +
                  duration(r.elapsed - r.moving) +
                  ' in total.'
                : 'No sustained stops detected.'}
              {a.altitude ? ' GAP includes altitude.' : ''}
            </p>
          </>
        )}
        <img src={import.meta.env.BASE_URL + 'foothills.svg'} alt="" />
      </article>
      <div className="card terrain-summary">
        <h3>{r.elevated ? 'Performance by terrain' : 'Pace by distance'}</h3>
        <table>
          <thead>
            <tr>
              <th>{r.elevated ? 'Terrain' : 'Block'}</th>
              <th>Distance</th>
              <th>Pace</th>
              {r.elevated && <th>GAP</th>}
              <th>{r.elevated ? '2nd half' : 'Time'}</th>
              {r.elevated && <th>Last third</th>}
            </tr>
          </thead>
          <tbody>
            {r.elevated
              ? s.terrain.map(({ kind, total, change, thirdChange }) => {
                  const Icon =
                    kind === 'Climbing' ? ArrowUpRight : kind === 'Flat' ? MoveRight : ArrowDownRight
                  return (
                    <tr key={kind}>
                      <td>
                        <Icon size={16} /> {kind}
                      </td>
                      <td>{km(total.distance)} km</td>
                      <td>{pace(total.pace)}</td>
                      <td>{pace(total.gap)}</td>
                      <td
                        className={
                          change == null || !r.timed ? '' : change > 0.005 ? 'slower' : 'faster'
                        }
                      >
                        {change == null || !r.timed ? '—' : delta(change)}
                      </td>
                      <td
                        className={
                          thirdChange == null || !r.timed
                            ? ''
                            : thirdChange > 0.005
                              ? 'slower'
                              : 'faster'
                        }
                      >
                        {thirdChange == null || !r.timed ? '—' : delta(thirdChange)}
                      </td>
                    </tr>
                  )
                })
              : s.windows.map((w, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>{km(w.distance)} km</td>
                    <td>{pace(w.pace)}</td>
                    <td>{r.timed ? duration(w.seconds) : '—'}</td>
                  </tr>
                ))}
          </tbody>
        </table>
        {r.elevated && (
          <small>
            Second half compares GAP on matching terrain with the first half; last third compares it with
            the first third. Flat includes grades within ±3%.
          </small>
        )}
      </div>
    </div>
  )
}

const tabs = [
  { title: 'Summary', icon: ChartNoAxesCombined },
  { title: 'GAP', icon: Gauge },
  { title: 'Climbs', icon: TrendingUp },
  { title: 'Descents', icon: TrendingDown },
  { title: 'Stops', icon: CirclePause },
]
export const AnalysisPanel = memo(function AnalysisPanel({
  analysis: a,
  go,
  showSensor,
}: {
  showSensor: (key: Sensor) => void
  analysis: Analysis
  go: (start: number, end?: number) => void
}) {
  const [tab, setTab] = useState(0)
  const { route: r } = a
  const hills = tab === 2 ? a.climbs : a.descents
  const count = [null, null, a.climbs.length, a.descents.length, r.stops.length, a.laps.length]
  const views = a.laps.length ? [...tabs, { title: 'Laps', icon: Flag }] : tabs
  const channels = a.sensors.filter((s) => s.key === 'power' || s.key === 'cadence')
  const channelAvg = (start: number, end: number) =>
    channels.map(({ key }) => sensorRange(r, key, start, end).avg)
  const sensorCols = channels.map(
    (_, i) => (s: { start: number; end: number }) => channelAvg(s.start, s.end)[i],
  )
  const sensorLabels = channels.map(({ key }) => (key === 'power' ? 'Avg power' : 'Cadence'))
  const splitSort = useSort(
    a.splits,
    [
      (s) => s.start,
      (s) => s.distance,
      (s) => s.gain,
      (s) => s.loss,
      (s) => s.seconds,
      (s) => s.pace,
      (s) => s.gap,
      (s) => s.hr,
      ...sensorCols,
    ],
    'splits',
  )
  const hillSort = useSort(
    hills,
    [
      (s) => s.start,
      (s) => s.distance,
      (s) => Math.abs(s.gain - s.loss),
      (s) => s.grade,
      (s) => s.pace,
      (s) => s.hr,
      ...sensorCols,
      (s) => Math.abs(s.vam),
      (s) => Math.abs(s.second) - Math.abs(s.first),
    ],
    tab,
  )
  const sensorRow = (start: number, end: number) =>
    channels.map(({ key }) => {
      const v = sensorRange(r, key, start, end).avg
      return <td key={key}>{v == null ? '—' : num(v) + (key === 'power' ? ' W' : ' spm')}</td>
    })
  return (
    <section className="analysis">
      <h2>Performance analysis</h2>
      <div className="analysis-tabs" role="group" aria-label="Analysis type">
        {views.map(({ title, icon: Icon }, i) => (
          <button key={title} aria-pressed={i === tab} onClick={() => setTab(i)}>
            <Icon size={18} />
            {title}
            {count[i] != null && <span>{count[i]}</span>}
          </button>
        ))}
      </div>
      {tab === 0 && (
        <>
          <Summary a={a} />
          <DeviceReport a={a} showSensor={showSensor} />
        </>
      )}
      {tab > 0 && (
        <div className="card detail">
          {tab === 5 && <LapTable a={a} go={go} />}
          {tab === 1 && (
            <>
              <h3>Grade-adjusted pace</h3>
              <p>
                {!r.elevated || !r.timed
                  ? 'GAP requires both elevation and timestamps. Showing the available splits.'
                  : 'Grade-adjusted pace is ' +
                    pace(a.stats.gap) +
                    ' /km' +
                    (pace(a.stats.gap) === pace(a.stats.pace)
                      ? '. '
                      : ', ' + delta(a.stats.gap / a.stats.pace - 1) + ' than moving pace. ') +
                    (a.altitude ? 'Includes altitude adjustment.' : 'Uses grade only.')}
              </p>
              {r.elevated && r.timed && (
                <>
                  <small>
                    GAP splits each kilometre where the slope changes and adjusts each stretch
                    separately. Overall GAP uses the full route.
                  </small>
                </>
              )}
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      {splitSort.th(0, 'Split')}
                      {splitSort.th(1, 'Distance')}
                      {splitSort.th(2, 'Ascent')}
                      {splitSort.th(3, 'Descent')}
                      {splitSort.th(4, 'Time')}
                      {splitSort.th(5, 'Pace /km')}
                      {splitSort.th(6, 'GAP /km')}
                      {splitSort.th(7, 'Avg HR')}
                      {sensorLabels.map((l, i) => splitSort.th(8 + i, l))}
                    </tr>
                  </thead>
                  <tbody>
                    {splitSort.order.map(({ row: s, index: i }) => (
                      <tr key={i}>
                        <td>
                          <button onClick={() => go((s.start + s.end) / 2)}>Km {i + 1}</button>
                        </td>
                        <td>{km(s.distance)} km</td>
                        <td className={r.elevated && s.gain > s.loss ? 'ascent' : ''}>
                          {r.elevated ? num(s.gain) + ' m' : '—'}
                        </td>
                        <td className={r.elevated && s.loss > s.gain ? 'descent' : ''}>
                          {r.elevated ? num(s.loss) + ' m' : '—'}
                        </td>
                        <td>{r.timed ? duration(s.seconds) : '—'}</td>
                        <td>{pace(s.pace)}</td>
                        <td>
                          <b>{r.elevated ? pace(s.gap) : '—'}</b>
                        </td>
                        <td>{s.hr ? num(s.hr) + ' bpm' : '—'}</td>
                        {sensorRow(s.start, s.end)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {(tab === 2 || tab === 3) && (
            <>
              <h3>
                <Mountain size={19} />
                {tab === 2 ? 'Climbing' : 'Descending'} performance
              </h3>
              <p>
                {!r.elevated
                  ? 'Elevation data is required.'
                  : (hills.length ? '' : 'No qualifying segments. ') +
                    'Segments cover at least 100 m, with 15 m of vertical change and an average grade of at least 3%. Vertical speed compares the first and second halves of each segment in m/h.'}
              </p>
              {!!hills.length && (
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        {hillSort.th(0, 'Segment (km)')}
                        {hillSort.th(1, 'Distance')}
                        {hillSort.th(2, tab === 2 ? 'Gain' : 'Loss')}
                        {hillSort.th(3, 'Grade')}
                        {hillSort.th(4, 'Pace /km')}
                        {hillSort.th(5, 'Avg HR')}
                        {sensorLabels.map((l, i) => hillSort.th(6 + i, l))}
                        {hillSort.th(
                          6 + channels.length,
                          'Avg ' + (tab === 2 ? 'VAM' : 'descent') + ' (m/h)',
                        )}
                        {hillSort.th(7 + channels.length, 'Vertical speed')}
                      </tr>
                    </thead>
                    <tbody>
                      {hillSort.order.map(({ row: s }, i) => (
                        <tr key={i} className="hill-row" onClick={() => go(s.start, s.end)}>
                          <td>
                            <button title="Select segment on the activity profile">
                              {km(s.start)} – {km(s.end)}
                            </button>
                          </td>
                          <td>{km(s.distance)} km</td>
                          <td>{num(Math.abs(s.gain - s.loss))} m</td>
                          <td>
                            {s.grade < 0 ? '−' : ''}
                            {pct(s.grade)}
                          </td>
                          <td>{pace(s.pace)}</td>
                          <td>{s.hr ? num(s.hr) + ' bpm' : '—'}</td>
                          {sensorRow(s.start, s.end)}
                          <td>
                            <b>{num(Math.abs(s.vam))}</b>
                          </td>
                          <td>
                            {r.timed ? num(Math.abs(s.first)) + ' → ' + num(Math.abs(s.second)) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
          {tab === 4 && (
            <>
              <h3>
                {!r.timed
                  ? 'Stops unavailable'
                  : r.stops.length
                    ? duration(r.elapsed - r.moving) + ' stopped'
                    : 'No stops detected'}
              </h3>
              <p>
                {r.timed
                  ? 'Elapsed time ' +
                    duration(r.elapsed) +
                    ' · Moving time ' +
                    duration(r.moving) +
                    (r.device
                      ? '. Watch timer pauses count immediately. Other stops require at least 45 seconds with little movement.'
                      : '. Stops require at least 45 seconds in a 20 m area with little net displacement.')
                  : 'Stop detection requires recorded timestamps.'}
              </p>
              {!!r.stops.length && (
                <table>
                  <thead>
                    <tr>
                      <th>Stop</th>
                      <th>Distance</th>
                      <th>Elapsed time</th>
                      <th>Duration</th>
                      <th>Elevation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.stops.map((s, i) => (
                      <tr key={i}>
                        <td>
                          <button onClick={() => go(s.d)}>Stop {i + 1}</button>
                          {s.timer ? ' · Timer' : ''}
                        </td>
                        <td>{km(s.d)} km</td>
                        <td>{duration(s.start)}</td>
                        <td>
                          <b>{duration(s.seconds)}</b>
                        </td>
                        <td>{s.point.ele != null ? num(s.point.ele) + ' m' : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </div>
      )}
    </section>
  )
})
