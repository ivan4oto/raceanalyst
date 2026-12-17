export const num = (n: number) => (Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '—')

// Mass scales every Metabolic value equally, so changing it never requires reanalysing the track.
export function metabolicDisplay(kg?: number) {
  const mass = kg != null && kg >= 1 && kg <= 999 ? kg : undefined
  const unit = mass ? 'W' : 'W/kg'
  function value(perKg?: number) {
    if (perKg == null || !Number.isFinite(perKg)) return '—'
    return mass ? num(perKg * mass) : perKg.toFixed(1)
  }
  function format(perKg?: number) {
    const text = value(perKg)
    return text === '—' ? text : text + ' ' + unit
  }
  return { unit, mass, value, format, column: 'Metabolic (' + unit + ')' }
}
export type MetabolicDisplay = ReturnType<typeof metabolicDisplay>

export const km = (d: number) => (d / 1000).toFixed(2)
const pad = (n: number) => String(n).padStart(2, '0')
export function duration(seconds: number) {
  const n = Math.round(seconds)
  if (!Number.isFinite(n)) return '—'
  return (
    (n >= 3600 ? Math.floor(n / 3600) + ':' + pad(Math.floor(n / 60) % 60) : Math.floor(n / 60)) +
    ':' +
    pad(n % 60)
  )
}
export const pace = (s: number) =>
  s > 0 && Number.isFinite(s) ? Math.floor(Math.round(s) / 60) + ':' + pad(Math.round(s) % 60) : '—'
export const pct = (f: number) => (Math.abs(f) * 100).toFixed(1) + '%'
export const delta = (f: number) =>
  Math.abs(f) < 0.0005 ? 'unchanged' : pct(f) + (f > 0 ? ' slower' : ' faster')
