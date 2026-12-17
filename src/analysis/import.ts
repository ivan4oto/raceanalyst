import { parseJSONTrack } from './jsonTrack'
import { parseGPX } from './gpx'
import { parseTCX } from './tcx'
import type { Track } from './types'

export async function readActivity(file: File): Promise<Track> {
  switch (file.name.split('.').pop()?.toLowerCase()) {
    case 'json':
      return parseJSONTrack(await file.text(), file.name)
    case 'gpx':
      return parseGPX(await file.text(), file.name)
    case 'tcx':
      return parseTCX(await file.text(), file.name)
    case 'fit': {
      const [{ parseFIT }, buffer] = await Promise.all([import('./fit'), file.arrayBuffer()])
      return parseFIT(buffer, file.name)
    }
    default:
      throw new Error('Choose a GPX, FIT, TCX or JSON file.')
  }
}
