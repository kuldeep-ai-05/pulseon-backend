import { Circle, MapContainer, Polygon, TileLayer } from 'react-leaflet'
import type { LatLngExpression } from 'leaflet'
import Section from '../ui/Section'
import { SurfaceCard } from '../ui/Cards'

const center: LatLngExpression = [7.9465, -1.0232]

const regions = [
  {
    name: 'Stable Region',
    score: 78,
    color: '#15803d',
    glowClass: 'map-glow-green',
    center: [5.75, -0.2] as LatLngExpression,
    positions: [
      [5.35, -0.55],
      [6.05, -0.48],
      [6.18, 0.05],
      [5.78, 0.3],
      [5.42, 0.08],
    ] as LatLngExpression[],
  },
  {
    name: 'Mixed Readiness',
    score: 56,
    color: '#eab308',
    glowClass: 'map-glow-yellow',
    center: [7.35, -1.35] as LatLngExpression,
    positions: [
      [6.85, -1.92],
      [7.7, -1.82],
      [7.96, -1.18],
      [7.38, -0.72],
      [6.88, -0.98],
    ] as LatLngExpression[],
  },
  {
    name: 'Medical Desert Signal',
    score: 32,
    color: '#dc2626',
    glowClass: 'map-glow-red',
    center: [9.55, -0.85] as LatLngExpression,
    positions: [
      [8.9, -1.42],
      [10.1, -1.2],
      [10.35, -0.36],
      [9.62, 0.08],
      [8.92, -0.42],
    ] as LatLngExpression[],
  },
]

export default function MapPreview() {
  return (
    <Section
      id="coverage-map"
      eyebrow="Readiness Map"
      title="See medical deserts, evidence gaps, and regional readiness"
      description="Pulseon turns gold facility outputs into a spatial view so planners can inspect where readiness is fragile and why a region is flagged."
    >
      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <SurfaceCard className="overflow-hidden p-0">
          <div className="relative overflow-hidden rounded-[28px]">
            <div className="grid gap-4 p-4 md:hidden">
              <SurfaceCard className="max-w-none">
                <p className="text-sm font-semibold text-slate-900">Coverage Filters</p>
                <div className="mt-4 space-y-3">
                  <div className="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-600">Region and location layers</div>
                  <div className="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-600">Medical desert overlay enabled</div>
                </div>
              </SurfaceCard>
              <div className="rounded-[22px] border border-slate-200 bg-white/94 px-5 py-4 shadow-lg backdrop-blur">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">Care index legend</p>
                <div className="mt-4 space-y-3 text-sm text-slate-600">
                  <div className="flex items-center gap-3">
                    <span className="h-3 w-3 rounded-full bg-green-700 shadow-[0_0_18px_rgba(22,163,74,0.45)]" />
                    Stable
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="h-3 w-3 rounded-full bg-yellow-500 shadow-[0_0_18px_rgba(234,179,8,0.45)]" />
                    Mixed
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="h-3 w-3 rounded-full bg-red-600 shadow-[0_0_18px_rgba(220,38,38,0.45)]" />
                    Desert
                  </div>
                </div>
              </div>
            </div>
            <MapContainer center={center} zoom={7} scrollWheelZoom={false} zoomControl={false} className="h-[420px] w-full sm:h-[540px]">
              <TileLayer
                attribution='&copy; OpenStreetMap contributors &copy; CARTO'
                url="https://{s}.basemaps.cartocdn.com/light_nolabels/{z}/{x}/{y}{r}.png"
              />
              {regions.map((region) => (
                <Circle
                  key={`${region.name}-glow`}
                  center={region.center}
                  radius={2600}
                  pathOptions={{
                    color: region.color,
                    opacity: 0,
                    fillColor: region.color,
                    fillOpacity: 0.12,
                  }}
                  className={`map-glow ${region.glowClass}`}
                />
              ))}
              {regions.map((region) => (
                <Polygon
                  key={region.name}
                  positions={region.positions}
                  pathOptions={{
                    color: '#f8fafc',
                    weight: 2,
                    fillColor: region.color,
                    fillOpacity: 0.62,
                  }}
                />
              ))}
            </MapContainer>

            <SurfaceCard className="absolute left-6 top-6 z-[500] hidden max-w-xs md:block">
              <p className="text-sm font-semibold text-slate-900">Coverage Filters</p>
              <div className="mt-4 space-y-3">
                <div className="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-600">Region and location layers</div>
                <div className="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-600">Medical desert overlay enabled</div>
              </div>
              <button className="mt-4 w-full rounded-2xl bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-200">
                Refresh View
              </button>
            </SurfaceCard>

            <div className="absolute bottom-6 right-6 z-[500] hidden rounded-[22px] border border-slate-200 bg-white/94 px-5 py-4 shadow-lg backdrop-blur md:block">
              <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">Care index legend</p>
              <div className="mt-4 space-y-3 text-sm text-slate-600">
                <div className="flex items-center gap-3">
                  <span className="h-3 w-3 rounded-full bg-green-700 shadow-[0_0_18px_rgba(22,163,74,0.45)]" />
                  Stable
                </div>
                <div className="flex items-center gap-3">
                  <span className="h-3 w-3 rounded-full bg-yellow-500 shadow-[0_0_18px_rgba(234,179,8,0.45)]" />
                  Mixed
                </div>
                <div className="flex items-center gap-3">
                  <span className="h-3 w-3 rounded-full bg-red-600 shadow-[0_0_18px_rgba(220,38,38,0.45)]" />
                  Desert
                </div>
              </div>
            </div>
          </div>
        </SurfaceCard>

        <div className="grid gap-6">
          <SurfaceCard>
            <p className="text-xs font-semibold uppercase tracking-[0.26em] text-sky-600">Active selection</p>
            <h3 className="mt-3 text-3xl font-semibold text-slate-900 sm:text-4xl">Savannah Region</h3>
            <p className="mt-2 text-slate-500">Ghana readiness layer</p>
            <div className="mt-6 flex flex-wrap items-end gap-3">
              <span className="text-5xl font-semibold tracking-tight text-slate-900 sm:text-6xl">28</span>
              <span className="mb-2 text-lg font-medium text-slate-400">/100</span>
              <span className="mb-3 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-amber-700">
                Desert
              </span>
            </div>
            <div className="mt-6 h-2 rounded-full bg-slate-100">
              <div className="h-2 w-[28%] rounded-full bg-gradient-to-r from-sky-500 to-teal-400" />
            </div>
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              <div className="rounded-[24px] bg-slate-50 p-5">
                <p className="text-sm text-slate-500">Facilities</p>
                <p className="mt-2 text-3xl font-semibold text-slate-900">4</p>
              </div>
              <div className="rounded-[24px] bg-slate-50 p-5">
                <p className="text-sm text-slate-500">Critical</p>
                <p className="mt-2 text-3xl font-semibold text-slate-900">1</p>
              </div>
            </div>
          </SurfaceCard>
          <SurfaceCard>
            <p className="text-sm font-semibold text-slate-900">AI Recommendation</p>
            <p className="mt-4 leading-8 text-slate-600">
              The medical desert flag is active under current thresholds. Review low-score facilities, evidence state,
              and source coverage before committing intervention resources.
            </p>
            <div className="mt-6 flex items-center justify-between">
              <span className="text-sm font-medium text-slate-500">Evidence-aware</span>
              <span className="text-sm font-semibold text-sky-600">Open map</span>
            </div>
          </SurfaceCard>
        </div>
      </div>
    </Section>
  )
}
