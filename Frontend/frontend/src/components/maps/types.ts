import type { LatLngExpression } from 'leaflet'
import type { ExplanationPayload } from '../../lib/api'

export type MapPolygonPositions = LatLngExpression[] | LatLngExpression[][] | LatLngExpression[][][]

export type MapViewMode = 'region' | 'location'

export type LiveMapRegion = {
  id: string
  mode: MapViewMode
  name: string
  normalizedName: string
  score: number
  facilityCount: number
  criticalCount: number
  countryCode: string | null
  shapeType: string | null
  isMedicalDesert: boolean
  explanation?: ExplanationPayload
  centroid: LatLngExpression | null
  positions: MapPolygonPositions
  hasMetrics: boolean
  coordinateSource?: string | null
}
