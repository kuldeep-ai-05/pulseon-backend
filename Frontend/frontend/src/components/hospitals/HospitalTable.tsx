import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { SurfaceCard } from '../ui/Cards'
import type { FacilityDetail, FacilitySummary, VerificationSummary, VerifiedClaim } from '../../lib/api'

function riskBadge(riskLevel: string) {
  const normalized = riskLevel.toLowerCase()
  if (normalized === 'critical') return 'bg-rose-50 text-rose-700 ring-1 ring-rose-100'
  if (normalized === 'moderate') return 'bg-amber-50 text-amber-700 ring-1 ring-amber-100'
  return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100'
}

function riskDot(riskLevel: string) {
  const normalized = riskLevel.toLowerCase()
  if (normalized === 'critical') return 'bg-rose-500'
  if (normalized === 'moderate') return 'bg-amber-400'
  return 'bg-emerald-500'
}

function riskBar(riskLevel: string) {
  const normalized = riskLevel.toLowerCase()
  if (normalized === 'critical') return 'bg-gradient-to-r from-rose-500 to-orange-400'
  if (normalized === 'moderate') return 'bg-gradient-to-r from-amber-400 to-sky-400'
  return 'bg-gradient-to-r from-emerald-500 to-teal-400'
}

function rowTint(riskLevel: string, expanded: boolean) {
  if (expanded) return 'bg-sky-50/45'
  if (riskLevel.toLowerCase() === 'critical') return 'bg-rose-50/20 hover:bg-rose-50/35'
  return 'bg-white hover:bg-sky-50/28'
}

function labelize(value?: string | null) {
  return (value || 'facility').replace(/_/g, ' ')
}

function verifiedCount(summary?: VerificationSummary | null) {
  return summary?.verified_claim_count ?? 0
}

function totalEvidenceCount(summary?: VerificationSummary | null) {
  return summary?.total_claims ?? 0
}

function evidenceBadge(summary?: VerificationSummary | null) {
  const verified = verifiedCount(summary)
  const total = totalEvidenceCount(summary)
  if (verified > 0) return { label: `${verified} verified`, status: 'Evidence linked', className: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100' }
  if (total > 0) return { label: `${total} claims`, status: 'Needs review', className: 'bg-amber-50 text-amber-700 ring-1 ring-amber-100' }
  return { label: 'no evidence', status: 'Pending sync', className: 'bg-slate-100 text-slate-500 ring-1 ring-slate-200' }
}

function SignalPill({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex min-w-0 items-center justify-center whitespace-nowrap rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${className}`}>
      {children}
    </span>
  )
}

function FacilitySignals({ row, showStatus = false }: { row: FacilitySummary; showStatus?: boolean }) {
  const evidence = evidenceBadge(row.verification_summary)
  return (
    <div className="w-full max-w-[330px]">
      <div className="grid grid-cols-2 gap-2">
        <SignalPill className="bg-sky-50 text-sky-700 ring-1 ring-sky-100">{labelize(row.facilityTypeId)}</SignalPill>
        <SignalPill className={riskBadge(row.risk_level)}>
          <span className={`mr-2 h-1.5 w-1.5 rounded-full ${riskDot(row.risk_level)}`} />
          {labelize(row.risk_level)}
        </SignalPill>
        <SignalPill className={row.suspicious_capability_flag ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-100' : 'bg-slate-100 text-slate-500 ring-1 ring-slate-200'}>
          {row.suspicious_capability_flag ? 'capability flag' : 'no flag'}
        </SignalPill>
        <SignalPill className={evidence.className}>{evidence.label}</SignalPill>
      </div>
      {showStatus ? <p className="mt-3 h-5 text-xs leading-5 text-slate-500">{evidence.status}</p> : null}
    </div>
  )
}

function ReadinessMeter({ row }: { row: FacilitySummary }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">Readiness</p>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${riskBadge(row.risk_level)}`}>{row.readiness_score.toFixed(1)}</span>
      </div>
      <div className="mt-3 h-2 rounded-full bg-slate-100">
        <div className={`h-2 rounded-full ${riskBar(row.risk_level)}`} style={{ width: `${Math.min(row.readiness_score, 100)}%` }} />
      </div>
      <p className="mt-2 text-xs font-semibold capitalize text-slate-600">{labelize(row.risk_level)} band</p>
    </div>
  )
}

function claimTone(claim?: VerifiedClaim | null) {
  const status = (claim?.verification_status || '').toLowerCase()
  if (status === 'verified') return 'bg-emerald-50 text-emerald-700'
  if (status === 'weakly_supported') return 'bg-amber-50 text-amber-700'
  if (status === 'contradicted') return 'bg-rose-50 text-rose-700'
  return 'bg-slate-100 text-slate-600'
}

function formatClaimStatus(status?: string | null) {
  return (status || 'unreviewed').replace(/_/g, ' ')
}

function trustTone(trustLevel?: string | null) {
  const normalized = (trustLevel || '').toLowerCase()
  if (normalized.includes('high')) return 'border-emerald-200 bg-emerald-50 text-emerald-700'
  if (normalized.includes('low') || normalized.includes('limited')) return 'border-amber-200 bg-amber-50 text-amber-700'
  return 'border-sky-200 bg-sky-50 text-sky-700'
}

function trustLabel(trustLevel?: string | null) {
  const normalized = (trustLevel || '').toLowerCase()
  if (normalized.includes('high')) return 'Higher confidence'
  if (normalized.includes('low') || normalized.includes('limited')) return 'Limited evidence'
  if (normalized.includes('mixed')) return 'Mixed evidence'
  return trustLevel || 'Evidence weighted'
}

function scoreBandTone(scoreBand?: string | null) {
  const normalized = (scoreBand || '').toLowerCase()
  if (normalized.includes('critical') || normalized.includes('low')) return 'from-rose-500 to-orange-400'
  if (normalized.includes('moderate') || normalized.includes('watch')) return 'from-amber-400 to-sky-500'
  return 'from-sky-500 to-teal-400'
}

function InlineDetail({
  detail,
  loading,
  networkAverageScore,
  trackedFacilities,
}: {
  detail: FacilityDetail | null
  loading: boolean
  networkAverageScore: number | null
  trackedFacilities: number | null
}) {
  const summary = detail?.verification_summary ?? {}
  const verifiedClaims = (detail?.verified_claims ?? []).slice(0, 4)
  const topFields = summary.top_verified_fields ?? []
  const explanation = detail?.explanation
  const intelligenceCardRef = useRef<HTMLDivElement | null>(null)
  const [intelligenceHeight, setIntelligenceHeight] = useState<number | null>(null)

  useEffect(() => {
    const node = intelligenceCardRef.current
    if (!node || loading) return

    const updateHeight = () => setIntelligenceHeight(Math.ceil(node.getBoundingClientRect().height))
    updateHeight()

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateHeight)
      return () => window.removeEventListener('resize', updateHeight)
    }

    const observer = new ResizeObserver(updateHeight)
    observer.observe(node)
    window.addEventListener('resize', updateHeight)

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', updateHeight)
    }
  }, [detail, explanation, loading, verifiedClaims.length])

  const detailLayoutStyle = {
    '--facility-intelligence-height': intelligenceHeight ? `${intelligenceHeight}px` : 'none',
  } as CSSProperties

  if (loading) {
    return (
      <div className="grid gap-4 xl:items-start xl:grid-cols-[0.78fr_1.22fr]">
        <div className="grid gap-4">
          <div className="shimmer h-48 rounded-[28px]" />
          <div className="shimmer h-48 rounded-[28px]" />
        </div>
        <div className="shimmer h-[260px] rounded-[30px] xl:self-start" />
      </div>
    )
  }

  return (
    <div className="grid gap-4 xl:items-start xl:grid-cols-[0.78fr_1.22fr]" style={detailLayoutStyle}>
      <div className="grid gap-4 xl:max-h-[var(--facility-intelligence-height)] xl:overflow-y-auto xl:pr-1">
        <SurfaceCard className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400">Network Average Score</p>
          <p className="mt-4 text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">{networkAverageScore?.toFixed(2) ?? '--'}</p>
          <p className="mt-2 text-sm font-semibold text-emerald-600">
            {trackedFacilities ? `${trackedFacilities.toLocaleString()} tracked facilities` : 'Loading live network stats'}
          </p>
        </SurfaceCard>
        <SurfaceCard className="p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400">Selected Facility</p>
          <p className="mt-4 text-4xl font-semibold tracking-tight text-slate-950">{detail ? detail.readiness_score.toFixed(1) : '--'}</p>
          <p className="mt-2 text-sm font-semibold text-slate-600">
            {detail ? `${detail.risk_level} readiness | updated ${new Date(detail.updated_at).toLocaleDateString()}` : 'Choose a row to inspect live details'}
          </p>
        </SurfaceCard>
        <SurfaceCard className="p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-600">Decision Rationale</p>
              <p className="mt-3 text-xl font-semibold tracking-tight text-slate-950">{explanation?.label ?? 'Awaiting facility selection'}</p>
            </div>
            <span className={`rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] ${trustTone(explanation?.trust_level)}`}>
              {trustLabel(explanation?.trust_level)}
            </span>
          </div>
          <div className="mt-5 overflow-hidden rounded-[24px] border border-sky-100 bg-gradient-to-br from-sky-50 via-white to-teal-50">
            <div className={`h-1.5 bg-gradient-to-r ${scoreBandTone(explanation?.score_band)}`} />
            <div className="p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">Primary driver</p>
              <p className="mt-2 text-sm font-semibold leading-6 text-slate-800">{explanation?.primary_driver ?? 'Classification driver appears here.'}</p>
            </div>
          </div>
          {explanation?.reasons?.length ? (
            <div className="mt-5 space-y-3">
              {explanation.reasons.slice(0, 4).map((reason, index) => (
                <div key={reason} className="grid grid-cols-[auto,1fr] gap-3 rounded-2xl border border-slate-100 bg-white px-4 py-3 shadow-[0_14px_35px_-30px_rgba(15,23,42,0.55)]">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-950 text-[11px] font-semibold text-white">{index + 1}</span>
                  <p className="text-sm leading-6 text-slate-600">
                  {reason}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm leading-6 text-slate-500">Select a facility to see the reason behind its readiness score, risk level, and evidence state.</p>
          )}
        </SurfaceCard>
        <SurfaceCard className="p-6">
          <div className="flex items-center justify-between gap-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400">Evidence Verification</p>
            <span className={`rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] ${evidenceBadge(summary).className}`}>
              {evidenceBadge(summary).label}
            </span>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-[22px] bg-emerald-50 p-4">
              <p className="text-3xl font-semibold text-emerald-700">{summary.verified_claim_count ?? 0}</p>
              <p className="mt-1 text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">verified</p>
            </div>
            <div className="rounded-[22px] bg-slate-50 p-4">
              <p className="text-3xl font-semibold text-slate-950">{summary.total_claims ?? 0}</p>
              <p className="mt-1 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">total claims</p>
            </div>
          </div>
          <p className="mt-4 text-sm leading-6 text-slate-500">
            {detail
              ? `${summary.document_count ?? 0} source document${(summary.document_count ?? 0) === 1 ? '' : 's'} linked to this facility.`
              : 'Evidence status appears after selecting a facility.'}
          </p>
          {topFields.length ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {topFields.slice(0, 5).map((field) => (
                <span key={field} className="rounded-full bg-sky-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-700">
                  {field}
                </span>
              ))}
            </div>
          ) : null}
        </SurfaceCard>
      </div>

      <div ref={intelligenceCardRef} className="relative self-start overflow-hidden rounded-[30px] bg-slate-950 p-6 text-white shadow-[0_24px_70px_-38px_rgba(3,105,161,0.75)]">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-[radial-gradient(circle_at_top_left,rgba(14,165,233,0.45),transparent_34%),radial-gradient(circle_at_top_right,rgba(45,212,191,0.34),transparent_30%)]" />
        <div className="relative">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-200">Facility Intelligence</p>
              <h2 className="mt-3 text-2xl font-semibold tracking-tight">{detail?.name ?? 'Facility Insights'}</h2>
            </div>
            {detail ? <span className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] ${riskBadge(detail.risk_level)}`}>{detail.risk_level}</span> : null}
          </div>
          <p className="mt-4 max-w-3xl leading-7 text-sky-100">
            {detail?.description ||
              detail?.organizationDescription ||
              detail?.missionStatement ||
              'Select a facility to load its full API detail, including specialties, websites, and capability notes.'}
          </p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-white/10 px-4 py-3 text-sm text-sky-50 backdrop-blur">
              {detail?.officialWebsite || detail?.websites[0] || 'No official website included in the detail payload.'}
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/10 px-4 py-3 text-sm text-sky-50 backdrop-blur">
              {detail?.email || detail?.phone_numbers[0] || 'No direct contact included in the detail payload.'}
            </div>
          </div>
        </div>
        <div className="relative mt-6 rounded-[24px] border border-white/10 bg-white/10 p-4 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-100">Evidence Ledger</p>
            <span className="rounded-full bg-white/12 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-sky-50">
              {verifiedClaims.length ? `${verifiedClaims.length} shown` : 'pending sync'}
            </span>
          </div>
          {verifiedClaims.length ? (
            <div className="mt-4 space-y-3">
              {verifiedClaims.map((claim, index) => (
                <div key={`${claim.field_name}-${claim.field_value}-${index}`} className="rounded-2xl border border-slate-100 bg-white px-4 py-3 text-slate-700 shadow-[0_20px_50px_-35px_rgba(15,23,42,0.65)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${claimTone(claim)}`}>
                      {formatClaimStatus(claim.verification_status)}
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">{claim.field_name || 'claim'}</span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-slate-950">{claim.field_value || 'No extracted value'}</p>
                  <p className="mt-2 line-clamp-2 text-xs leading-5 text-slate-500">{claim.evidence_snippet || claim.verification_notes || 'No snippet provided.'}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-sm leading-6 text-sky-100">No verified claim snippets are synced for this facility yet.</p>
          )}
        </div>
      </div>
    </div>
  )
}

export default function HospitalTable({
  rows,
  count,
  currentPage,
  pageCount,
  hasNext,
  hasPrevious,
  loading,
  networkAverageScore,
  selectedId,
  selectedDetail,
  selectedLoading,
  trackedFacilities,
  onNext,
  onPrevious,
  onSelect,
  onSearchChange,
  searchQuery,
}: {
  rows: FacilitySummary[]
  count: number
  currentPage: number
  pageCount: number
  hasNext: boolean
  hasPrevious: boolean
  loading: boolean
  networkAverageScore: number | null
  selectedId: string | null
  selectedDetail: FacilityDetail | null
  selectedLoading: boolean
  trackedFacilities: number | null
  onNext: () => void
  onPrevious: () => void
  onSelect: (uniqueId: string) => void
  onSearchChange: (value: string) => void
  searchQuery: string
}) {
  return (
    <div className="overflow-hidden rounded-[34px] border border-slate-900/10 bg-slate-950 p-3 shadow-[0_28px_90px_-58px_rgba(15,23,42,0.55)]">
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 text-white">
        <div className="min-w-[220px] flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-200">Facility signal board</p>
          <p className="mt-1 text-sm text-slate-300">Risk, evidence, and readiness status are normalized across every row.</p>
        </div>
        <label className="flex min-h-11 w-full items-center gap-3 rounded-full border border-white/10 bg-white/10 px-4 text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur transition focus-within:border-sky-300/60 focus-within:bg-white/14 sm:max-w-md">
          <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-sky-200">Search</span>
          <input
            className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-white placeholder:text-slate-400 focus:outline-none"
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Hospital, city, ID, flag..."
            type="search"
            value={searchQuery}
          />
          {searchQuery ? (
            <button
              aria-label="Clear hospital search"
              className="rounded-full bg-white/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-200 transition hover:bg-white/18 hover:text-white"
              onClick={() => onSearchChange('')}
              type="button"
            >
              Clear
            </button>
          ) : null}
        </label>
        <span className="rounded-full border border-white/10 bg-white/10 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-sky-100">
          {count.toLocaleString()} records
        </span>
      </div>
      <div className="lg:hidden">
        {loading ? (
          <div className="max-h-[calc(100vh-260px)] space-y-3 overflow-y-auto overscroll-contain rounded-[24px] bg-white px-4 py-4 [scrollbar-color:#7dd3fc_transparent] [scrollbar-width:thin] sm:px-5 sm:py-5">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="shimmer h-36 rounded-[22px]" />
            ))}
          </div>
        ) : (
          <div className="max-h-[calc(100vh-260px)] space-y-3 overflow-y-auto overscroll-contain rounded-[24px] bg-white px-4 py-4 [scrollbar-color:#7dd3fc_transparent] [scrollbar-width:thin] sm:px-5 sm:py-5">
            {rows.map((row) => {
              const expanded = selectedId === row.unique_id

              return (
                <div key={row.unique_id} className={`rounded-[26px] border border-slate-100 p-4 transition-all duration-300 ${rowTint(row.risk_level, expanded)}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-base font-semibold text-slate-950">{row.name}</p>
                      <p className="mt-1 text-xs uppercase tracking-[0.18em] text-slate-400">ID: {row.unique_id.slice(0, 8)}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${riskBadge(row.risk_level)}`}>{row.readiness_score.toFixed(1)}</span>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Location</p>
                      <p className="mt-1 text-sm text-slate-600">{row.address_city || row.address_country || 'Unknown'}</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Region</p>
                      <p className="mt-1 text-sm text-slate-600">{row.address_stateOrRegion || 'Region not specified'}</p>
                    </div>
                  </div>
                  <div className="mt-4">
                    <FacilitySignals row={row} showStatus />
                  </div>
                  <div className="mt-5 rounded-[22px] bg-white/70 p-4 shadow-sm">
                    <ReadinessMeter row={row} />
                  </div>
                  <button
                    className={`mt-4 rounded-full border px-4 py-2 text-sm font-semibold transition ${
                      expanded ? 'border-sky-200 bg-sky-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-sky-200 hover:text-sky-700'
                    }`}
                    onClick={() => onSelect(row.unique_id)}
                    type="button"
                  >
                    {expanded ? 'Hide Details' : 'View Details'}
                  </button>
                  <div
                    className={`grid overflow-hidden transition-[grid-template-rows,opacity,margin] duration-300 ease-out ${
                      expanded ? 'mt-4 grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="min-h-0 overflow-hidden">
                      <InlineDetail
                        detail={selectedDetail}
                        loading={selectedLoading}
                        networkAverageScore={networkAverageScore}
                        trackedFacilities={trackedFacilities}
                      />
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div className="hidden max-h-[calc(100vh-280px)] overflow-auto overscroll-contain rounded-[24px] bg-white [scrollbar-color:#7dd3fc_transparent] [scrollbar-width:thin] lg:block xl:max-h-[680px]">
        <div className="min-w-[1120px]">
          <div className="sticky top-0 z-20 grid grid-cols-[1.9fr_1.05fr_1.75fr_1.25fr_0.75fr] gap-5 rounded-t-[24px] border-b border-slate-100 bg-slate-50/95 px-6 py-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400 shadow-[0_12px_34px_-30px_rgba(15,23,42,0.7)] backdrop-blur">
            <span>Facility</span>
            <span>Location</span>
            <span>Signals</span>
            <span>Readiness</span>
            <span>Action</span>
          </div>
          {loading ? (
            <div className="space-y-3 px-5 py-5">
              {[0, 1, 2, 3].map((item) => (
                <div key={item} className="shimmer h-20 rounded-[22px]" />
              ))}
            </div>
          ) : (
            rows.map((row) => {
              const expanded = selectedId === row.unique_id

              return (
                <Fragment key={row.unique_id}>
                  <div
                    className={`grid grid-cols-[1.9fr_1.05fr_1.75fr_1.25fr_0.75fr] gap-5 border-b border-slate-100 px-6 py-5 text-sm transition-colors ${rowTint(row.risk_level, expanded)}`}
                  >
                    <div>
                      <p className="text-lg font-semibold leading-7 text-slate-950">{row.name}</p>
                      <p className="mt-1 text-xs uppercase tracking-[0.18em] text-slate-400">ID: {row.unique_id.slice(0, 8)}</p>
                      {row.explanation?.primary_driver ? <p className="mt-2 text-xs leading-5 text-slate-500">{row.explanation.primary_driver}</p> : null}
                    </div>
                    <div>
                      <p className="font-semibold text-slate-700">{row.address_city || row.address_country || 'Unknown'}</p>
                      <p className="mt-1 text-sm leading-6 text-slate-500">{row.address_stateOrRegion || 'Region not specified'}</p>
                    </div>
                    <div>
                      <FacilitySignals row={row} showStatus />
                    </div>
                    <div className="self-center">
                      <ReadinessMeter row={row} />
                    </div>
                    <div className="flex items-center justify-end gap-3 text-slate-400">
                      <button
                        className={`rounded-full border px-4 py-2 text-xs font-semibold transition ${
                          expanded ? 'border-sky-300 bg-sky-600 text-white shadow-sm' : 'border-slate-200 bg-white text-slate-700 hover:border-sky-200 hover:text-sky-700'
                        }`}
                        onClick={() => onSelect(row.unique_id)}
                        type="button"
                      >
                        {expanded ? 'Hide' : 'View'}
                      </button>
                    </div>
                  </div>
                  <div
                    className={`grid overflow-hidden transition-[grid-template-rows,opacity] duration-300 ease-out ${
                      expanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="min-h-0 overflow-hidden">
                      <div className={`${expanded ? 'border-b border-slate-100 px-5 py-5' : 'px-5 py-0'}`}>
                        <InlineDetail
                          detail={selectedDetail}
                          loading={selectedLoading}
                          networkAverageScore={networkAverageScore}
                          trackedFacilities={trackedFacilities}
                        />
                      </div>
                    </div>
                  </div>
                </Fragment>
              )
            })
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3 px-4 py-4 text-sm text-slate-300 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <p>
          Showing {rows.length} of {count.toLocaleString()} medical facilities
        </p>
        <div className="flex items-center gap-3 self-start sm:self-auto">
          <button className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-slate-100 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40" disabled={!hasPrevious} onClick={onPrevious} type="button">
            Prev
          </button>
          <span className="rounded-full bg-sky-500 px-3 py-1 font-semibold text-white">
            {currentPage} / {Math.max(pageCount, 1)}
          </span>
          <button className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-slate-100 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40" disabled={!hasNext} onClick={onNext} type="button">
            Next
          </button>
        </div>
      </div>
    </div>
  )
}
