import { useEffect, useMemo, useState } from 'react'
import type { LatLngTuple } from 'leaflet'
import AppShell from '../components/layout/AppShell'
import MapComponent from '../components/maps/MapComponent'
import SidebarPanel from '../components/maps/SidebarPanel'
import type { LiveMapRegion, MapPolygonPositions, MapViewMode } from '../components/maps/types'
import { getLocationMapSummaries, getRegionMapSummaries, getRegionPolygons, type LocationMapSummary, type RegionPolygonFeature, type RegionMapSummary } from '../lib/api'
import { generateRegionalReportPdf } from '../lib/regionReport'

function normalizeRegionName(value: string | null | undefined) {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
}

function convertPolygonFeature(feature: RegionPolygonFeature, summaries: Map<string, RegionMapSummary>) {
  const properties = feature.properties
  const normalizedName = normalizeRegionName(properties.region_normalized ?? properties.region ?? properties.shapeName)
  const summary = summaries.get(normalizedName)

  const coordinatesToLatLng = (coordinates: number[][]): LatLngTuple[] =>
    coordinates.map(([lng, lat]) => [lat, lng] as LatLngTuple)

  const positions: MapPolygonPositions =
    feature.geometry.type === 'Polygon'
      ? (feature.geometry.coordinates as number[][][]).map((ring) => coordinatesToLatLng(ring))
      : (feature.geometry.coordinates as number[][][][]).map((polygon) => polygon.map((ring) => coordinatesToLatLng(ring)))

  return {
    id: properties.shapeID ?? normalizedName,
    mode: 'region',
    name: properties.region ?? properties.shapeName ?? 'Unknown Region',
    normalizedName,
    score: summary?.avg_score ?? properties.avg_score ?? 0,
    facilityCount: summary?.facility_count ?? properties.facility_count ?? 0,
    criticalCount: summary?.critical_count ?? properties.critical_count ?? 0,
    countryCode: summary ? 'GH' : properties.shapeISO ?? null,
    shapeType: properties.shapeType ?? null,
    isMedicalDesert: summary?.is_medical_desert ?? properties.is_medical_desert ?? false,
    explanation: summary?.explanation ?? properties.explanation,
    centroid:
      summary?.lat != null && summary.lng != null
        ? ([summary.lat, summary.lng] as LatLngTuple)
        : properties.centroid_lat != null && properties.centroid_lng != null
          ? ([properties.centroid_lat, properties.centroid_lng] as LatLngTuple)
          : null,
    positions,
    hasMetrics: Boolean(summary || properties.has_metrics),
  } satisfies LiveMapRegion
}

function convertLocationSummary(summary: LocationMapSummary) {
  const normalizedName = normalizeRegionName(summary.location)

  return {
    id: `location-${normalizedName}`,
    mode: 'location',
    name: summary.location,
    normalizedName,
    score: summary.avg_score ?? 0,
    facilityCount: summary.facility_count,
    criticalCount: summary.critical_count,
    countryCode: summary.country_code ?? 'GH',
    shapeType: summary.has_coordinates ? 'Location cluster' : 'Unmapped location',
    isMedicalDesert: summary.is_medical_desert,
    explanation: summary.explanation,
    centroid: summary.lat != null && summary.lng != null ? ([summary.lat, summary.lng] as LatLngTuple) : null,
    positions: [],
    hasMetrics: true,
    coordinateSource: summary.coordinate_source,
  } satisfies LiveMapRegion
}

export default function MapsPage() {
  const [regions, setRegions] = useState<LiveMapRegion[]>([])
  const [locations, setLocations] = useState<LiveMapRegion[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mapMode, setMapMode] = useState<MapViewMode>('region')
  const [minScore, setMinScore] = useState(0)
  const [desertsOnly, setDesertsOnly] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [generatingReport, setGeneratingReport] = useState(false)
  const [reportError, setReportError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    async function load() {
      setLoading(true)
      setError(null)

      try {
        const [polygonResponse, summaryResponse, locationResponse] = await Promise.all([getRegionPolygons(), getRegionMapSummaries(), getLocationMapSummaries()])
        if (!active) return

        const summaries = new Map(summaryResponse.map((summary) => [normalizeRegionName(summary.region), summary]))
        const mappedRegions = polygonResponse.features
          .map((feature) => convertPolygonFeature(feature, summaries))
          .filter((region) => region.name && region.positions)

        setRegions(mappedRegions)
        setLocations(locationResponse.map((location) => convertLocationSummary(location)))
        setSelectedId((current) => current ?? mappedRegions[0]?.id ?? null)
      } catch (caughtError) {
        if (!active) return
        setError(caughtError instanceof Error ? caughtError.message : 'Unable to load region maps.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void load()

    return () => {
      active = false
    }
  }, [])

  const activeRegions = mapMode === 'region' ? regions : locations.filter((location) => location.centroid)

  const filteredRegions = useMemo(
    () =>
      activeRegions.filter((region) => {
        if (desertsOnly && !region.isMedicalDesert) return false
        return region.score >= minScore
      }),
    [activeRegions, desertsOnly, minScore],
  )

  const selectedRegion = useMemo(
    () => filteredRegions.find((region) => region.id === selectedId) ?? filteredRegions[0] ?? null,
    [filteredRegions, selectedId],
  )

  useEffect(() => {
    if (selectedRegion && selectedRegion.id !== selectedId) {
      setSelectedId(selectedRegion.id)
    }
  }, [selectedId, selectedRegion])

  async function handleGenerateReport() {
    if (!selectedRegion || generatingReport) return

    setGeneratingReport(true)
    setReportError(null)

    try {
      await generateRegionalReportPdf({
        region: selectedRegion,
        visibleRegions: filteredRegions,
        minScore,
        desertsOnly,
      })
    } catch (caughtError) {
      setReportError(caughtError instanceof Error ? caughtError.message : 'Unable to generate the regional report right now.')
    } finally {
      setGeneratingReport(false)
    }
  }

  return (
    <AppShell mainClassName="xl:overflow-hidden xl:pr-0" contentClassName="xl:flex xl:h-full xl:min-h-0 xl:flex-col xl:gap-4 xl:space-y-0 xl:pb-0">
      <section className="dark-card-scope liquid-glass liquid-glass-scroll-shell min-h-0 rounded-[34px] p-3 sm:p-4 xl:h-auto xl:min-h-0 xl:flex-1">
        {error ? <div className="mb-6 rounded-[24px] border border-rose-100 bg-rose-50 px-5 py-4 text-sm text-rose-700">{error}</div> : null}
        <div className="grid gap-4 xl:h-full xl:min-h-0 xl:grid-cols-[minmax(0,1.18fr)_minmax(360px,0.82fr)]">
          <MapComponent
            desertsOnly={desertsOnly}
            loading={loading}
            mapMode={mapMode}
            minScore={minScore}
            onDesertsOnlyChange={setDesertsOnly}
            onMapModeChange={setMapMode}
            onMinScoreChange={setMinScore}
            onSelect={setSelectedId}
            regions={filteredRegions}
            selectedRegion={selectedRegion}
          />
          <SidebarPanel
            generatingReport={generatingReport}
            onGenerateReport={() => void handleGenerateReport()}
            region={selectedRegion}
            reportError={reportError}
          />
        </div>
      </section>
    </AppShell>
  )
}
