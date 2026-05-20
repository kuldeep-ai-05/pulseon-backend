import type { LatLngExpression } from 'leaflet'

export type MapRegion = {
  id: string
  name: string
  sector: string
  score: number
  hospitals: number
  catchment: string
  confidence: string
  risk: 'Good' | 'Moderate' | 'Critical'
  color: string
  center: LatLngExpression
  positions: LatLngExpression[]
  recommendation: string
}

export const mapRegions: MapRegion[] = [
  {
    id: 'savannah-region',
    name: 'Savannah Region',
    sector: 'GH-SV ADM1',
    score: 42,
    hospitals: 3,
    catchment: '12.4k',
    confidence: '94%',
    risk: 'Moderate',
    color: '#facc15',
    center: [9.68, -1.08],
    positions: [
      [8.92, -1.72],
      [10.12, -1.42],
      [10.38, -0.42],
      [9.58, 0.08],
      [8.84, -0.68],
    ],
    recommendation:
      'Medical desert flag is active under current thresholds. Review critical facilities and synced evidence coverage before assigning intervention priority.',
  },
  {
    id: 'greater-accra',
    name: 'Greater Accra',
    sector: 'GH-AA ADM1',
    score: 81,
    hospitals: 5,
    catchment: '18.7k',
    confidence: '91%',
    risk: 'Good',
    color: '#16a34a',
    center: [5.65, -0.18],
    positions: [
      [5.38, -0.48],
      [5.92, -0.44],
      [6.02, 0.04],
      [5.67, 0.24],
      [5.36, -0.04],
    ],
    recommendation:
      'Maintain current data coverage and use this region as a comparison point for facilities with stronger verified evidence.',
  },
  {
    id: 'northern-region',
    name: 'Northern Region',
    sector: 'GH-NP ADM1',
    score: 28,
    hospitals: 2,
    catchment: '9.8k',
    confidence: '96%',
    risk: 'Critical',
    color: '#dc2626',
    center: [9.4, -0.84],
    positions: [
      [8.72, -1.42],
      [10.04, -1.18],
      [10.24, -0.16],
      [9.36, 0.22],
      [8.68, -0.46],
    ],
    recommendation:
      'Immediate review recommended. The region combines low readiness with limited synced evidence for several facilities.',
  },
  {
    id: 'ashanti-region',
    name: 'Ashanti Region',
    sector: 'GH-AH ADM1',
    score: 63,
    hospitals: 4,
    catchment: '15.1k',
    confidence: '89%',
    risk: 'Moderate',
    color: '#93c5fd',
    center: [6.9, -1.45],
    positions: [
      [6.42, -1.9],
      [7.34, -1.86],
      [7.48, -1.08],
      [6.86, -0.72],
      [6.34, -1.18],
    ],
    recommendation:
      'Mixed readiness is present. Review facility-level verification summaries to separate evidence gaps from true service gaps.',
  },
]
