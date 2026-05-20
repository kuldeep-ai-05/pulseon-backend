import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import AppShell from '../components/layout/AppShell'
import HospitalTable from '../components/hospitals/HospitalTable'
import {
  getDashboardSummary,
  getFacilities,
  getFacilityDetail,
  type DashboardSummary,
  type FacilityDetail,
  type FacilitySummary,
  type PaginatedResponse,
} from '../lib/api'

function normalizeSelectValue(value: string) {
  return value === 'all' ? '' : value
}

function facilityLocation(facility: FacilitySummary) {
  return [facility.address_city, facility.address_stateOrRegion, facility.address_country].filter(Boolean).join(', ')
}

function facilitySearchText(facility: FacilitySummary) {
  return [
    facility.name,
    facility.unique_id,
    facility.facilityTypeId,
    facility.risk_level,
    facility.address_city,
    facility.address_stateOrRegion,
    facility.address_country,
    facility.suspicious_capability_flag ? 'capability flag suspicious flagged' : 'no flag',
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

export default function HospitalsPage() {
  const [searchParams] = useSearchParams()
  const [facilityRows, setFacilityRows] = useState<FacilitySummary[]>([])
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedDetail, setSelectedDetail] = useState<FacilityDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [locationFilter, setLocationFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [riskFilter, setRiskFilter] = useState('')
  const [currentPage, setCurrentPage] = useState(1)

  const pageSize = 20

  useEffect(() => {
    let active = true

    async function load() {
      setLoading(true)
      setError(null)

      try {
        const [firstFacilitiesPage, summaryResponse] = await Promise.all([getFacilities('/facilities/'), getDashboardSummary()])
        if (!active) return

        const allFacilities = [...firstFacilitiesPage.results]
        let nextPage = firstFacilitiesPage.next

        while (nextPage) {
          const nextResponse: PaginatedResponse<FacilitySummary> = await getFacilities(nextPage)
          if (!active) return
          allFacilities.push(...nextResponse.results)
          nextPage = nextResponse.next
        }

        setFacilityRows(allFacilities)
        setSummary(summaryResponse)
      } catch (caughtError) {
        if (!active) return
        setError(caughtError instanceof Error ? caughtError.message : 'Unable to load facilities.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void load()

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!selectedId) {
      setDetailLoading(false)
      return
    }

    const currentSelectedId = selectedId
    let active = true

    async function loadDetail() {
      setDetailLoading(true)
      setSelectedDetail(null)

      try {
        const detail = await getFacilityDetail(currentSelectedId)
        if (!active) return
        setSelectedDetail(detail)
      } catch {
        if (!active) return
        setSelectedDetail(null)
      } finally {
        if (active) setDetailLoading(false)
      }
    }

    void loadDetail()

    return () => {
      active = false
    }
  }, [selectedId])

  useEffect(() => {
    const selectedFacility = searchParams.get('facility')
    if (!selectedFacility) return
    if (!facilityRows.some((row) => row.unique_id === selectedFacility)) return
    setSelectedId(selectedFacility)
  }, [facilityRows, searchParams])

  const locationOptions = useMemo(
    () => Array.from(new Set(facilityRows.map((row) => row.address_city || row.address_country).filter(Boolean) as string[])).sort(),
    [facilityRows],
  )
  const typeOptions = useMemo(
    () => Array.from(new Set(facilityRows.map((row) => row.facilityTypeId).filter(Boolean) as string[])).sort(),
    [facilityRows],
  )
  const riskOptions = useMemo(
    () => Array.from(new Set(facilityRows.map((row) => row.risk_level).filter(Boolean) as string[])).sort(),
    [facilityRows],
  )

  const filteredRows = useMemo(
    () => {
      const searchTerms = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)

      return facilityRows.filter((row) => {
        if (searchTerms.length) {
          const searchText = facilitySearchText(row)
          if (!searchTerms.every((term) => searchText.includes(term))) return false
        }
        if (locationFilter && !facilityLocation(row).toLowerCase().includes(locationFilter.toLowerCase())) return false
        if (typeFilter && row.facilityTypeId !== typeFilter) return false
        if (riskFilter && row.risk_level !== riskFilter) return false
        return true
      })
    },
    [facilityRows, locationFilter, riskFilter, searchQuery, typeFilter],
  )

  useEffect(() => {
    setCurrentPage(1)
  }, [locationFilter, searchQuery, typeFilter, riskFilter])

  useEffect(() => {
    const nextPageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize))
    setCurrentPage((page) => Math.min(page, nextPageCount))
  }, [filteredRows.length])

  useEffect(() => {
    if (!selectedId) return
    if (!filteredRows.some((row) => row.unique_id === selectedId)) {
      setSelectedId(null)
      setSelectedDetail(null)
    }
  }, [filteredRows, selectedId])

  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize))
  const pagedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filteredRows.slice(start, start + pageSize)
  }, [currentPage, filteredRows])
  const activeFilterCount = [searchQuery, locationFilter, typeFilter, riskFilter].filter(Boolean).length

  function handleSelect(uniqueId: string) {
    setSelectedId((current) => (current === uniqueId ? null : uniqueId))
  }

  return (
    <AppShell>
      <section className="dark-card-scope overflow-hidden rounded-[38px] border border-white/70 bg-white/76 shadow-[0_34px_100px_-64px_rgba(15,23,42,0.45)] backdrop-blur">
        <div className="relative overflow-hidden rounded-b-[34px] bg-slate-950 px-6 py-6 text-white sm:px-8 sm:py-7">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(14,165,233,0.36),transparent_34%),radial-gradient(circle_at_top_right,rgba(20,184,166,0.24),transparent_30%),linear-gradient(135deg,rgba(15,23,42,0.96),rgba(2,6,23,1))]" />
          <div className="relative grid gap-6 lg:grid-cols-[1fr_360px] lg:items-start">
            <div>
              <div className="inline-flex rounded-full border border-white/10 bg-white/8 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-100 backdrop-blur">
                Live facility registry
              </div>
              <h1 className="mt-5 max-w-3xl text-4xl font-semibold leading-[0.95] tracking-[-0.045em] text-white sm:text-6xl">Clinical Archive</h1>
              <p className="mt-5 max-w-3xl text-base leading-8 text-sky-100/82 sm:text-lg">
                Search, filter, and inspect Ghana facility readiness with evidence status, risk flags, and detail drill-downs in one governed workspace.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1 lg:justify-self-end">
              <div className="rounded-[22px] border border-white/10 bg-white/10 px-5 py-3.5 backdrop-blur lg:w-[360px]">
                <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-sky-100/70">Tracked</p>
                <p className="mt-1.5 text-2xl font-semibold tracking-tight">{summary?.total_hospitals?.toLocaleString() ?? '--'}</p>
              </div>
              <div className="rounded-[22px] border border-white/10 bg-white/10 px-5 py-3.5 backdrop-blur lg:w-[360px]">
                <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-sky-100/70">Visible</p>
                <p className="mt-1.5 text-2xl font-semibold tracking-tight">{filteredRows.length.toLocaleString()}</p>
              </div>
              <div className="rounded-[22px] border border-white/10 bg-white/10 px-5 py-3.5 backdrop-blur lg:w-[360px]">
                <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-sky-100/70">Avg score</p>
                <p className="mt-1.5 text-2xl font-semibold tracking-tight">{summary?.avg_healthcare_score?.toFixed(1) ?? '--'}</p>
              </div>
            </div>
          </div>
        </div>

        {error ? <div className="mt-8 rounded-[24px] border border-rose-100 bg-rose-50 px-5 py-4 text-sm text-rose-700">{error}</div> : null}

        <div className="px-6 pt-6 sm:px-8">
          <div className="rounded-[30px] border border-white/70 bg-sky-50/70 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.82)] backdrop-blur">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 px-1">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-700">Archive filters</p>
                <p className="mt-1 text-sm text-slate-500">{activeFilterCount ? `${activeFilterCount} active filter${activeFilterCount === 1 ? '' : 's'}` : 'Showing the full live registry'}</p>
              </div>
              <button
                className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-sky-200 hover:text-sky-700"
                onClick={() => {
                  setSearchQuery('')
                  setLocationFilter('')
                  setTypeFilter('')
                  setRiskFilter('')
                }}
                type="button"
              >
                Reset Filters
              </button>
            </div>
            <div className="grid gap-3 lg:grid-cols-3">
              <label className="rounded-[22px] border border-white/70 bg-white/90 px-4 py-3 shadow-sm">
                <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">Location</span>
                <select
                  className="mt-2 w-full bg-transparent text-sm font-semibold text-slate-700 outline-none"
                  value={locationFilter || 'all'}
                  onChange={(event) => setLocationFilter(normalizeSelectValue(event.target.value))}
                >
                  <option value="all">All locations</option>
                  {locationOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>
              <label className="rounded-[22px] border border-white/70 bg-white/90 px-4 py-3 shadow-sm">
                <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">Facility type</span>
                <select
                  className="mt-2 w-full bg-transparent text-sm font-semibold text-slate-700 outline-none"
                  value={typeFilter || 'all'}
                  onChange={(event) => setTypeFilter(normalizeSelectValue(event.target.value))}
                >
                  <option value="all">All facility types</option>
                  {typeOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>
              <label className="rounded-[22px] border border-white/70 bg-white/90 px-4 py-3 shadow-sm">
                <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">Risk level</span>
                <select
                  className="mt-2 w-full bg-transparent text-sm font-semibold text-slate-700 outline-none"
                  value={riskFilter || 'all'}
                  onChange={(event) => setRiskFilter(normalizeSelectValue(event.target.value))}
                >
                  <option value="all">All risk levels</option>
                  {riskOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </div>

        <div className="px-6 py-6 sm:px-8">
          <HospitalTable
            count={filteredRows.length}
            currentPage={currentPage}
            hasNext={currentPage < pageCount}
            hasPrevious={currentPage > 1}
            loading={loading}
            networkAverageScore={summary?.avg_healthcare_score ?? null}
            onNext={() => setCurrentPage((page) => Math.min(page + 1, pageCount))}
            onPrevious={() => setCurrentPage((page) => Math.max(page - 1, 1))}
            onSelect={handleSelect}
            onSearchChange={setSearchQuery}
            pageCount={pageCount}
            rows={pagedRows}
            searchQuery={searchQuery}
            selectedDetail={selectedDetail}
            selectedId={selectedId}
            selectedLoading={detailLoading}
            trackedFacilities={summary?.total_hospitals ?? null}
          />
        </div>
      </section>
    </AppShell>
  )
}
