import { Decoder, Stream, type EventMesg } from '@garmin/fitsdk'
import { normalizeDevice, type Device, type Pause } from './device'
import type { Raw, Track } from './types'

function time(v?: Date | number | string) {
  if (v == null || typeof v === 'string') return undefined
  return v instanceof Date ? v.getTime() / 1000 : v + 631065600
}
const degrees = (n?: number) => (n == null ? undefined : (n * 180) / 2 ** 31)

function timerPauses(events: EventMesg[]): Pause[] {
  const pauses: Pause[] = []
  let start: number | undefined
  for (const e of events) {
    const t = time(e.timestamp)
    if (t == null || e.event !== 'timer') continue
    if (String(e.eventType).startsWith('stop')) start ??= t
    if (e.eventType === 'start') {
      if (start != null && t > start) pauses.push({ start, end: t })
      start = undefined
    }
  }
  return pauses
}

export function parseFIT(buffer: ArrayBuffer, filename: string): Track {
  const decoder = new Decoder(Stream.fromArrayBuffer(buffer))
  if (buffer.byteLength < 14 || !decoder.isFIT() || !decoder.checkIntegrity())
    throw new Error('Invalid or incomplete FIT file. Try exporting the activity again.')
  let powerField: number | undefined
  const { messages, errors } = decoder.read({
    // Component expansion copies legacy speed/altitude over the native
    // enhanced fields when a watch writes both. Preserve the originals.
    expandComponents: false,
    mergeHeartRates: false,
    fieldDescriptionListener: (key, _id, field) => {
      if (/^(running |run |stryd )?power$/i.test(String(field.fieldName).trim())) powerField = key
    },
  })
  if (errors.length)
    throw new Error('Unable to decode this FIT file. Check that the recording is complete.')
  const needsMerge =
    messages.hrMesgs?.length || messages.recordMesgs?.some((p) => p.compressedSpeedDistance)
  const expanded = needsMerge
    ? new Decoder(Stream.fromArrayBuffer(buffer)).read().messages.recordMesgs
    : undefined
  const session = messages.sessionMesgs?.[0]
  const device: Device = {
    format: 'FIT',
    sport: session?.sport != null ? String(session.sport) : undefined,
    calories: session?.totalCalories,
    timer: session?.totalTimerTime,
    hr: session?.avgHeartRate,
    pauses: timerPauses(messages.eventMesgs ?? []),
    laps: (messages.lapMesgs ?? []).map((l) => ({
      start: time(l.startTime),
      distance: l.totalDistance,
      seconds: l.totalTimerTime ?? l.totalElapsedTime,
      hr: l.avgHeartRate,
      power: l.avgPower,
      cadence: l.avgRunningCadence ?? l.avgCadence,
      calories: l.totalCalories,
    })),
  }
  const points: Raw[] = (messages.recordMesgs ?? []).map((p, i) => {
    const power = powerField == null ? undefined : p.developerFields?.[powerField]
    return {
      lat: degrees(p.positionLat),
      lon: degrees(p.positionLong),
      time: time(p.timestamp),
      ele: p.enhancedAltitude ?? p.altitude,
      odometer: p.distance ?? expanded?.[i]?.distance,
      hr: p.heartRate ?? expanded?.[i]?.heartRate,
      speed: p.enhancedSpeed ?? p.speed ?? expanded?.[i]?.speed,
      temperature: p.temperature,
      cadence: p.cadence == null ? p.cadence256 : p.cadence + (p.fractionalCadence ?? 0),
      power: p.power ?? (typeof power === 'number' ? power : undefined),
      contact: p.stanceTime,
      stepLength: p.stepLength,
      oscillation: p.verticalOscillation,
    }
  })
  return normalizeDevice({ name: filename.replace(/\.fit$/i, ''), segments: [points], device })
}
