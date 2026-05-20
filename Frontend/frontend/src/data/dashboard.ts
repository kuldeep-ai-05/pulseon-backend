import type { LatLngExpression } from 'leaflet'

export const sidebarItems = [
  { label: 'Dashboard', icon: 'dashboard', to: '/dashboard' },
  { label: 'Maps', icon: 'maps', to: '/maps' },
  { label: 'Hospitals', icon: 'hospitals', to: '/hospitals' },
  { label: 'Insights', icon: 'insights', to: '/insights' },
  { label: 'Data Upload', icon: 'upload', to: '/data-upload' },
  { label: 'Settings', icon: 'settings', to: '/settings' },
]

export const topNavItems = [
  { label: 'Dashboard', to: '/dashboard' },
  { label: 'Insights', to: '/insights' },
  { label: 'Data Upload', to: '/data-upload' },
]

export const kpis = [
  { label: 'Tracked Facilities', value: '958', trend: 'Synced', icon: 'F', tone: 'sky' },
  { label: 'Medical Deserts', value: '26', trend: 'At risk', icon: 'D', tone: 'amber' },
  { label: 'Flagged Facilities', value: '184', trend: 'Review', icon: 'C', tone: 'slate' },
  { label: 'Avg Readiness', value: '41.33', trend: 'Network', icon: 'A', tone: 'teal' },
] as const

export const monthlyPoints = [2980, 3070, 2990, 2520, 2010, 2280, 2470, 2230, 1960, 1820, 2460, 2050]
export const quarterlyPoints = [3120, 2260, 2410, 1980]
export const monthlyLabels = ['Jan', 'Mar', 'May', 'Jul', 'Sep', 'Nov', 'Dec']
export const quarterlyLabels = ['Q1', 'Q2', 'Q3', 'Q4']

export const quickActions = ['Add Hospital', 'Generate Insight', 'Upload Data']

export const alertCards = [
  {
    tag: 'critical',
    title: 'Equipment Shortage in Region 4',
    description: 'Dialysis supply levels dropped 30% below the safety threshold in centralized review.',
    timestamp: '2h ago',
    action: 'Resolve',
  },
  {
    tag: 'success',
    title: "Efficiency Gains: Saint Luke's",
    description: 'Patient processing time improved by 12% following AI-driven staff reallocation.',
    timestamp: '5h ago',
    action: 'Details',
  },
  {
    tag: 'info',
    title: 'Regional Score Divergence',
    description: 'Unexpected 4-point drop in healthcare score for Northern Hospital cluster.',
    timestamp: '8h ago',
    action: 'Audit',
  },
]

export const dashboardMapRegions = [
  {
    name: 'Greater Accra Signal',
    score: 81,
    hospitals: 5,
    color: '#16a34a',
    center: [5.65, -0.18] as LatLngExpression,
    positions: [
      [5.38, -0.48],
      [5.92, -0.44],
      [6.02, 0.04],
      [5.67, 0.24],
      [5.36, -0.04],
    ] as LatLngExpression[],
  },
  {
    name: 'Ashanti Mixed Readiness',
    score: 58,
    hospitals: 3,
    color: '#eab308',
    center: [6.9, -1.45] as LatLngExpression,
    positions: [
      [6.42, -1.9],
      [7.34, -1.86],
      [7.48, -1.08],
      [6.86, -0.72],
      [6.34, -1.18],
    ] as LatLngExpression[],
  },
  {
    name: 'Savannah Desert Signal',
    score: 34,
    hospitals: 2,
    color: '#dc2626',
    center: [9.68, -1.08] as LatLngExpression,
    positions: [
      [8.92, -1.72],
      [10.12, -1.42],
      [10.38, -0.42],
      [9.58, 0.08],
      [8.84, -0.68],
    ] as LatLngExpression[],
  },
]

export const chatCitations = ['Gold facility readiness table', 'IDP verified claim ledger', 'Vector Search evidence chunks']
