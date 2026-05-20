import { Circle, MapContainer, TileLayer } from 'react-leaflet'
import type { LatLngExpression } from 'leaflet'
import { useNavigate } from 'react-router-dom'
import type { RegionMapSummary } from '../../lib/api'
import { SurfaceCard } from '../ui/Cards'
import { useAuth } from '../../context/AuthContext'

const fallbackCenter: LatLngExpression = [7.9465, -1.0232]

export default function QuickActionsPanel({ highlightRegion }: { highlightRegion: RegionMapSummary | null }) {
  const navigate = useNavigate()
  const { hasPermission } = useAuth()

  const actions = [
    { label: 'Review Facilities', description: 'Open flagged records and evidence details', to: '/hospitals', tone: 'bg-sky-100 text-sky-600' },
    { label: 'Generate Insight', description: 'Ask Insight Bricks for a grounded analysis', to: '/insights', tone: 'bg-amber-100 text-amber-600' },
    hasPermission('upload:create')
      ? { label: 'Request Upload', description: 'Submit a new CSV or document for review', to: '/data-upload', tone: 'bg-teal-100 text-teal-600' }
      : hasPermission('upload:approve')
        ? { label: 'Review Approvals', description: 'Approve queued uploads and pipeline runs', to: '/data-upload', tone: 'bg-teal-100 text-teal-600' }
        : null,
  ].filter(Boolean) as { label: string; description: string; to: string; tone: string }[]

  const regionCenter: LatLngExpression =
    highlightRegion?.lat != null && highlightRegion?.lng != null ? [highlightRegion.lat, highlightRegion.lng] : fallbackCenter

  return (
    <SurfaceCard className="liquid-glass p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-600">Operator shortcuts</p>
          <h3 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">Mission Control</h3>
        </div>
        <span className="rounded-full bg-slate-950 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-white">Live</span>
      </div>
      <div className="mt-5 space-y-3">
        {actions.map((action) => (
          <button
            key={action.label}
            className="group flex w-full items-center justify-between gap-4 rounded-2xl border border-white/70 bg-white/48 px-4 py-4 text-left text-sm font-semibold text-slate-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.78),0_18px_42px_-34px_rgba(15,23,42,0.45)] backdrop-blur-xl transition hover:-translate-y-0.5 hover:bg-white/68"
            onClick={() => navigate(action.to)}
            type="button"
          >
            <span>
              <span className="block text-slate-950">{action.label}</span>
              <span className="mt-1 block text-xs font-medium leading-5 text-slate-500">{action.description}</span>
            </span>
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition group-hover:scale-105 ${action.tone}`}>+</span>
          </button>
        ))}
      </div>
      <button
        className="mt-5 block w-full overflow-hidden rounded-[28px] bg-slate-950 p-4 text-left text-white transition hover:-translate-y-0.5 hover:shadow-[0_28px_70px_-44px_rgba(15,23,42,0.95)] focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-2 focus-visible:ring-offset-white"
        onClick={() => navigate('/maps')}
        type="button"
      >
        <div className="overflow-hidden rounded-[18px] border border-white/10 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04)]">
          <MapContainer center={regionCenter} zoom={7} scrollWheelZoom={false} zoomControl={false} dragging={false} doubleClickZoom={false} attributionControl={false} className="pointer-events-none h-28 w-full">
            <TileLayer url="https://{s}.basemaps.cartocdn.com/light_nolabels/{z}/{x}/{y}{r}.png" />
            <Circle
              center={regionCenter}
              radius={highlightRegion?.is_medical_desert ? 52000 : 38000}
              pathOptions={{ color: '#38bdf8', opacity: 0, fillColor: '#38bdf8', fillOpacity: 0.22 }}
              className="map-glow"
            />
            <Circle
              center={regionCenter}
              radius={highlightRegion?.is_medical_desert ? 12000 : 9000}
              pathOptions={{ color: '#0284c7', weight: 2.5, fillColor: '#38bdf8', fillOpacity: 0.28 }}
            />
          </MapContainer>
        </div>
        <p className="mt-4 text-sm font-semibold text-slate-200">{highlightRegion?.region ?? 'Network overview'}</p>
        <p className="mt-1 text-xs uppercase tracking-[0.22em] text-slate-400">
          {highlightRegion ? `${highlightRegion.critical_count} critical facilities in focus` : 'Active monitoring'}
        </p>
      </button>
    </SurfaceCard>
  )
}
