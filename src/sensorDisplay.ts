import { Footprints, Zap, Thermometer, Timer, Ruler, MoveVertical, Gauge } from 'lucide-react'
import type { Sensor } from './analysis/device'

export const sensorDisplay = {
  cadence: { name: 'Cadence', icon: Footprints, color: '#d77326', unit: 'spm' },
  power: { name: 'Power', icon: Zap, color: '#9a55d4', unit: 'W' },
  speed: { name: 'Device speed', icon: Gauge, color: '#3778f4', unit: 'km/h' },
  temperature: { name: 'Temperature', icon: Thermometer, color: '#d85254', unit: '°C' },
  stepLength: { name: 'Step length', icon: Ruler, color: '#098c99', unit: 'cm' },
  contact: { name: 'Ground contact', icon: Timer, color: '#9751ba', unit: 'ms' },
  oscillation: { name: 'Vertical oscillation', icon: MoveVertical, color: '#139872', unit: 'mm' },
}
export function sensorValue(key: Sensor, v?: number) {
  if (v == null || !Number.isFinite(v)) return NaN
  return key === 'speed' ? v * 3.6 : key === 'stepLength' ? v / 10 : v
}
export function sensorText(key: Sensor, v?: number) {
  const n = sensorValue(key, v)
  if (!Number.isFinite(n)) return '—'
  return n.toFixed(['stepLength', 'speed', 'oscillation', 'temperature'].includes(key) ? 1 : 0)
}
