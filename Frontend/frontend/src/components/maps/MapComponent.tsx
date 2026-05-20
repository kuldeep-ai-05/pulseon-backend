import { Circle, CircleMarker, MapContainer, Polygon, TileLayer, Tooltip, ZoomControl } from 'react-leaflet'
import type { LatLngExpression } from 'leaflet'
import type { LiveMapRegion, MapViewMode } from './types'

const fallbackCenter: LatLngExpression = [7.9465, -1.0232]

type MapComponentProps = {
  loading: boolean
  regions: LiveMapRegion[]
  selectedRegion: LiveMapRegion | null
  onSelect: (id: string) => void
  mapMode: MapViewMode
  onMapModeChange: (mode: MapViewMode) => void
  minScore: number
  onMinScoreChange: (value: number) => void
  desertsOnly: boolean
  onDesertsOnlyChange: (value: boolean) => void
}

function getRegionColor(region: LiveMapRegion) {
  if (region.isMedicalDesert || region.score < 10) return '#dc2626'
  if (region.criticalCount > 0 || region.score < 40) return '#facc15'
  return '#16a34a'
}

function FilterCard({
  desertsOnly,
  mapMode,
  minScore,
  regionsVisible,
  onDesertsOnlyChange,
  onMapModeChange,
  onMinScoreChange,
}: {
  desertsOnly: boolean
  mapMode: MapViewMode
  minScore: number
  regionsVisible: number
  onDesertsOnlyChange: (value: boolean) => void
  onMapModeChange: (mode: MapViewMode) => void
  onMinScoreChange: (value: number) => void
}) {
  const visibleLabel = mapMode === 'region' ? 'regions visible' : 'locations visible'
  const layerLabel = mapMode === 'region' ? 'Region Type' : 'Location Type'
  const allLabel = mapMode === 'region' ? 'All mapped regions' : 'All mapped locations'

  return (
    <div className="liquid-glass rounded-[26px] p-4 sm:p-5">
      <p className="relative text-base font-semibold text-slate-950">Map Filters</p>
      <div className="relative mt-3 space-y-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400">Map Layer</p>
          <div className="mt-2 grid grid-cols-2 gap-2 rounded-2xl border border-white/70 bg-white/38 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.82)] backdrop-blur-xl">
            {(['region', 'location'] as MapViewMode[]).map((mode) => (
              <button
                key={mode}
                className={`rounded-xl px-3 py-2 text-xs font-semibold uppercase tracking-[0.14em] transition ${
                  mapMode === mode ? 'bg-slate-950 text-white shadow-[0_14px_28px_-20px_rgba(15,23,42,0.7)]' : 'text-slate-500 hover:bg-white/60 hover:text-slate-900'
                }`}
                onClick={() => onMapModeChange(mode)}
                type="button"
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400">{layerLabel}</p>
          <button
            className="mt-2 flex w-full items-center justify-between rounded-2xl border border-white/70 bg-white/48 px-3.5 py-2.5 text-left text-sm text-slate-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.82),0_18px_42px_-34px_rgba(15,23,42,0.45)] backdrop-blur-xl transition hover:bg-white/62"
            onClick={() => onDesertsOnlyChange(!desertsOnly)}
            type="button"
          >
            <span>{desertsOnly ? 'Medical deserts only' : allLabel}</span>
            <span className={`h-6 w-11 rounded-full ${desertsOnly ? 'bg-sky-600 shadow-[0_12px_24px_-14px_rgba(2,132,199,0.85)]' : 'bg-slate-300/70'} p-1 transition`}>
              <span className={`block h-4 w-4 rounded-full bg-white shadow-sm transition ${desertsOnly ? 'translate-x-5' : ''}`} />
            </span>
          </button>
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400">Minimum Score</p>
          <input className="mt-2 w-full accent-sky-600 drop-shadow-sm" value={minScore} max={100} min={0} onChange={(event) => onMinScoreChange(Number(event.target.value))} type="range" />
          <div className="mt-1 flex justify-between text-xs text-slate-400">
            <span>0</span>
            <span>{minScore}</span>
            <span>100</span>
          </div>
        </div>
        <button className="w-full rounded-2xl border border-white/70 bg-white/45 px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_18px_42px_-34px_rgba(15,23,42,0.45)] backdrop-blur-xl transition hover:bg-white/62" type="button">
          {regionsVisible} {visibleLabel}
        </button>
      </div>
    </div>
  )
}

function RegionalAverageCard({ regions }: { regions: LiveMapRegion[] }) {
  const isLocationMode = regions[0]?.mode === 'location'
  const label = isLocationMode ? 'Location Average' : 'Regional Average'

  return (
    <div className="liquid-glass-blue rounded-[24px] px-4 py-4 text-white sm:px-5 sm:py-5">
      <p className="relative text-[10px] font-semibold uppercase tracking-[0.22em] text-sky-100">{label}</p>
      <p className="relative mt-2 text-4xl font-semibold tracking-tight">
        {regions.length > 0 ? (regions.reduce((sum, region) => sum + region.score, 0) / regions.length).toFixed(1) : '0.0'}
      </p>
      <p className="relative mt-1.5 text-xs leading-5 text-sky-100">
        {regions.filter((region) => region.isMedicalDesert).length} {isLocationMode ? 'desert locations' : 'medical deserts'} in current view
      </p>
    </div>
  )
}

function LegendCard({ mapMode }: { mapMode: MapViewMode }) {
  return (
    <div className="liquid-glass rounded-[22px] px-4 py-3">
      <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-400">Care Index Legend</p>
      <div className="mt-3 space-y-2 text-xs text-slate-600">
        <div className="flex items-center gap-3">
          <span className="h-2.5 w-2.5 rounded-full bg-green-600" />
          Stable {mapMode === 'region' ? 'region' : 'location'} (&gt;=40 with no desert flag)
        </div>
        <div className="flex items-center gap-3">
          <span className="h-2.5 w-2.5 rounded-full bg-yellow-400" />
          Mixed readiness (critical facilities present)
        </div>
        <div className="flex items-center gap-3">
          <span className="h-2.5 w-2.5 rounded-full bg-red-600" />
          Medical desert / severe gap
        </div>
      </div>
    </div>
  )
}

export default function MapComponent({
  loading,
  regions,
  selectedRegion,
  onSelect,
  mapMode,
  onMapModeChange,
  minScore,
  onMinScoreChange,
  desertsOnly,
  onDesertsOnlyChange,
}: MapComponentProps) {
  const mapCenter = selectedRegion?.centroid ?? fallbackCenter
  const mappedRegions = regions.filter((region) => region.centroid)

  return (
    <div className="space-y-4 xl:h-full xl:min-h-0">
      <div className="grid gap-4 lg:hidden">
          <FilterCard
            desertsOnly={desertsOnly}
            mapMode={mapMode}
            minScore={minScore}
            onDesertsOnlyChange={onDesertsOnlyChange}
            onMapModeChange={onMapModeChange}
            onMinScoreChange={onMinScoreChange}
            regionsVisible={regions.length}
          />
        <div className="grid gap-4 sm:grid-cols-2">
          <RegionalAverageCard regions={regions} />
          <LegendCard mapMode={mapMode} />
        </div>
      </div>

      <div className="relative h-[420px] overflow-hidden rounded-[30px] border border-white/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_28px_90px_-46px_rgba(15,23,42,0.5)] sm:h-[560px] lg:h-[620px] xl:h-full xl:min-h-0">
        {loading ? <div className="shimmer absolute inset-0 z-[600] rounded-[30px] bg-slate-200/70" /> : null}
        <MapContainer center={mapCenter} zoom={7} zoomControl={false} scrollWheelZoom={false} className="h-full w-full">
          <ZoomControl position="bottomright" />
          <TileLayer crossOrigin="anonymous" url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png" />
          {mapMode === 'region' && regions.map((region) => (
            <Circle
              key={`${region.id}-glow`}
              center={region.centroid ?? fallbackCenter}
              radius={region === selectedRegion ? 62000 : 42000}
              pathOptions={{ color: getRegionColor(region), opacity: 0, fillColor: getRegionColor(region), fillOpacity: 0.1 }}
              className="map-glow"
            />
          ))}
          {mapMode === 'region' && regions.map((region) => (
            <Polygon
              key={region.id}
              eventHandlers={{ click: () => onSelect(region.id) }}
              pathOptions={{
                color: selectedRegion?.id === region.id ? '#0f172a' : '#e2e8f0',
                weight: selectedRegion?.id === region.id ? 2.4 : 1.5,
                fillColor: getRegionColor(region),
                fillOpacity: selectedRegion?.id === region.id ? 0.55 : 0.36,
              }}
              positions={region.positions}
            >
              <Tooltip sticky>
                <div className="text-sm">
                  <div className="font-semibold">{region.name}</div>
                  <div>Score: {region.score.toFixed(1)}</div>
                  <div>Critical facilities: {region.criticalCount}</div>
                </div>
              </Tooltip>
            </Polygon>
          ))}
          {mapMode === 'location' && mappedRegions.map((region) => (
            <CircleMarker
              key={region.id}
              center={region.centroid as LatLngExpression}
              eventHandlers={{ click: () => onSelect(region.id) }}
              pathOptions={{
                color: selectedRegion?.id === region.id ? '#0f172a' : '#ffffff',
                weight: selectedRegion?.id === region.id ? 2.6 : 1.8,
                fillColor: getRegionColor(region),
                fillOpacity: selectedRegion?.id === region.id ? 0.68 : 0.48,
              }}
              radius={Math.min(24, Math.max(8, 6 + Math.sqrt(region.facilityCount) * 2.2))}
            >
              <Tooltip sticky>
                <div className="text-sm">
                  <div className="font-semibold">{region.name}</div>
                  <div>Average score: {region.score.toFixed(1)}</div>
                  <div>Facilities: {region.facilityCount}</div>
                  <div>Critical facilities: {region.criticalCount}</div>
                </div>
              </Tooltip>
            </CircleMarker>
          ))}
          {mapMode === 'region' && selectedRegion?.centroid ? (
            <Circle
              center={selectedRegion.centroid}
              radius={12000}
              pathOptions={{ color: '#0284c7', weight: 3, fillColor: '#38bdf8', fillOpacity: 0.2 }}
              className="selected-pulse"
            />
          ) : null}
        </MapContainer>

        <div className="absolute left-4 top-4 z-[500] hidden w-[280px] lg:block xl:left-6 xl:top-6">
          <FilterCard
            desertsOnly={desertsOnly}
            mapMode={mapMode}
            minScore={minScore}
            onDesertsOnlyChange={onDesertsOnlyChange}
            onMapModeChange={onMapModeChange}
            onMinScoreChange={onMinScoreChange}
            regionsVisible={regions.length}
          />
        </div>
        <div className="absolute bottom-4 left-4 z-[500] hidden w-[190px] lg:block xl:bottom-6 xl:left-6">
          <RegionalAverageCard regions={regions} />
        </div>
        <div className="absolute bottom-4 right-16 z-[500] hidden max-w-[310px] lg:block xl:bottom-6 xl:right-20">
          <LegendCard mapMode={mapMode} />
        </div>
      </div>
    </div>
  )
}
