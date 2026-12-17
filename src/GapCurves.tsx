import { useState } from 'react'
import { customGap, minettiGap } from './analysis/gap'
import { pace } from './format'

// The reference chart holds the observed pace at five minutes per km.
const baseline = 300
const x = (grade: number) => ((grade + 30) / 60) * 100
const y = (seconds: number) => (1 - seconds / 660) * 100

export function GapCurves() {
  const [grade, setGrade] = useState(-20)
  const curves = [
    { name: 'Minetti', color: '#2563eb', gap: (g: number) => minettiGap(baseline, g) },
    { name: 'Custom', color: '#e99513', gap: (g: number) => customGap(baseline, g) },
  ]
  return (
    <details className="gap-preview">
      <summary>Compare grade curves</summary>
      <p>
        Each line shows GAP for a steady grade at a recorded 5:00/km, before altitude adjustment. Move
        across the chart to compare paces.
      </p>
      <div className="curve-values">
        <b>
          {grade > 0 ? '+' : ''}
          {grade}% grade
        </b>
        {curves.map((c) => (
          <span key={c.name}>
            <i style={{ background: c.color }} />
            {c.name} <b>{pace(c.gap(grade / 100))}</b>
          </span>
        ))}
      </div>
      <div className="curve-plot">
        {[0, 2, 4, 6, 8, 10].map((min) => (
          <div key={min} className="gridline" style={{ top: y(min * 60) + '%' }}>
            <span>{min}:00</span>
          </div>
        ))}
        {[-30, -20, -10, 0, 10, 20, 30].map((g) => (
          <div key={g} className="x-label" style={{ left: x(g) + '%' }}>
            {g}%
          </div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {curves.map((c) => (
            <polyline
              key={c.name}
              points={Array.from({ length: 121 }, (_, i) => {
                const g = i / 2 - 30
                return x(g) + ',' + y(c.gap(g / 100))
              }).join(' ')}
              fill="none"
              stroke={c.color}
              strokeWidth={c.name === 'Custom' ? 3.5 : 2}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        <div className="curve-guide" style={{ left: x(grade) + '%' }}>
          {curves.map((c) => (
            <i key={c.name} style={{ top: y(c.gap(grade / 100)) + '%', background: c.color }} />
          ))}
        </div>
        <input
          type="range"
          min="-30"
          max="30"
          step="0.5"
          value={grade}
          aria-label="Preview grade"
          aria-valuetext={grade + '%'}
          onChange={(event) => setGrade(Number(event.target.value))}
          onPointerMove={(event) => {
            if (event.pointerType !== 'mouse' || event.buttons) return
            const box = event.currentTarget.getBoundingClientRect()
            setGrade(Math.round(((event.clientX - box.left) * 120) / box.width) / 2 - 30)
          }}
        />
      </div>
    </details>
  )
}
