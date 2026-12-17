import { ChartSpline } from 'lucide-react'
import type { Analysis } from './analysis'
import type { Sensor } from './analysis/device'
import { sensorDisplay, sensorText } from './sensorDisplay'
import { duration, km, num, pace, type MetabolicDisplay } from './format'

export function DeviceReport({ a, showSensor }: { a: Analysis; showSensor: (key: Sensor) => void }) {
  const device = a.route.device
  if (!device) return null
  return (
    <section className="card detail recorded">
      <div className="recorded-heading">
        <h3>{device.format} recording</h3>
        <div className="recorded-meta">
          <span>
            Distance from{' '}
            <b>
              {
                { Device: 'watch', Speed: 'speed samples', GPS: 'GPS', Mixed: 'multiple sources' }[
                  a.route.distanceSource
                ]
              }
            </b>
          </span>
          {device.timer != null && (
            <span>
              Watch time <b>{duration(device.timer)}</b>
            </span>
          )}
          {device.calories != null && (
            <span>
              Energy <b>{num(device.calories)} kcal</b>
            </span>
          )}
        </div>
      </div>
      {!!a.sensors.length && (
        <>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Sensor</th>
                  <th>First half</th>
                  <th>Second half</th>
                  <th>Average</th>
                  <th>Peak</th>
                </tr>
              </thead>
              <tbody>
                {a.sensors.map(({ key, first, second, avg, peak }) => {
                  const { name, unit, icon: Icon, color } = sensorDisplay[key]
                  return (
                    <tr key={key}>
                      <td>
                        <button
                          onClick={() => showSensor(key)}
                          title={'Show ' + name.toLowerCase() + ' on the chart'}
                        >
                          <Icon size={16} style={{ color }} />
                          {name}
                          <ChartSpline size={15} />
                        </button>
                      </td>
                      {[first, second, avg, peak].map((n, i) => (
                        <td key={i} data-label={['First half', 'Second half', 'Average', 'Peak'][i]}>
                          {n != null ? sensorText(key, n) + ' ' + unit : '—'}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <small>
            Select a sensor to plot it. Averages use {a.route.timed ? 'moving time' : 'distance'} within
            each half of the route.
          </small>
        </>
      )}
    </section>
  )
}

export function LapTable({
  a,
  go,
  metabolic,
}: {
  a: Analysis
  go: (d: number) => void
  metabolic: MetabolicDisplay
}) {
  const cols = (['hr', 'cadence', 'power', 'calories'] as const).filter((key) =>
    a.laps.some((l) => l[key] != null),
  )
  return (
    <>
      <h3>Recorded laps</h3>
      <p>
        Select a lap to inspect its midpoint. Recorded totals take precedence over estimates from the
        track.
      </p>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Lap</th>
              <th>Distance</th>
              <th>Time</th>
              <th>Pace /km</th>
              {a.stats.metabolicWPerKg != null && <th>{metabolic.column}</th>}
              {cols.map((k) => (
                <th key={k}>
                  {{ hr: 'Avg HR', cadence: 'Cadence', power: 'Power', calories: 'Energy' }[k]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {a.laps.map((l, i) => (
              <tr key={i}>
                <td>
                  <button onClick={() => go((l.start + l.end) / 2)}>Lap {i + 1}</button>
                </td>
                <td>{km(l.distance)} km</td>
                <td>{l.seconds ? duration(l.seconds) : '—'}</td>
                <td>{pace(l.pace)}</td>
                {a.stats.metabolicWPerKg != null && <td>{metabolic.value(l.metabolicWPerKg)}</td>}
                {cols.map((k) => (
                  <td key={k}>
                    {l[k] == null
                      ? '—'
                      : num(l[k]) + ' ' + { hr: 'bpm', cadence: 'spm', power: 'W', calories: 'kcal' }[k]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
