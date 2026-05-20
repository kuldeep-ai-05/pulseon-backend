import RegionCard from './RegionCard'
import type { LiveMapRegion } from './types'

function buildRecommendation(region: LiveMapRegion) {
  const areaLabel = region.mode === 'location' ? 'location' : 'region'

  if (region.explanation?.reasons?.length) {
    return region.explanation.reasons[0]
  }

  if (region.isMedicalDesert) {
    return `${region.name} is currently flagged as a medical desert. Prioritize readiness review, evidence validation, and targeted facility support for the ${region.criticalCount} critical facilities identified in this ${areaLabel}.`
  }

  if (region.criticalCount > 0) {
    return `${region.name} still has ${region.criticalCount} critical facilities despite a measurable ${areaLabel} footprint. Focus on readiness upgrades and evidence review before the area slips into desert status.`
  }

  return `${region.name} is one of the stronger mapped ${areaLabel}s in the current payload. Use it as an operating benchmark for readiness, evidence coverage, and service availability.`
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

export default function SidebarPanel({
  region,
  onGenerateReport,
  reportError,
  generatingReport,
}: {
  region: LiveMapRegion | null
  onGenerateReport: () => void
  reportError?: string | null
  generatingReport?: boolean
}) {
  if (!region) {
    return (
      <div className="xl:h-full xl:min-h-0">
        <div className="liquid-glass rounded-[30px] p-6">
          <h3 className="text-2xl font-semibold tracking-tight text-slate-950">Region Details</h3>
          <p className="mt-4 leading-8 text-slate-600">Select a mapped region to inspect its readiness score and critical facility profile.</p>
        </div>
      </div>
    )
  }

  const areaNoun = region.mode === 'location' ? 'Location' : 'Regional'

  return (
    <div className="flex min-h-0 flex-col gap-4 xl:h-full">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 overscroll-contain xl:pb-1">
        <div className="liquid-glass rounded-[30px] p-5 sm:p-6">
          <RegionCard region={region} />
        </div>

        <div className="liquid-glass rounded-[30px] p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-600">{areaNoun} Rationale</p>
              <h3 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">AI Recommendation</h3>
            </div>
            <span className={`rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] ${trustTone(region.explanation?.trust_level)}`}>
              {trustLabel(region.explanation?.trust_level)}
            </span>
          </div>
          <div className="mt-5 rounded-[24px] border border-white/70 bg-white/42 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.78),0_18px_42px_-34px_rgba(15,23,42,0.42)] backdrop-blur-xl">
            <p className="text-sm font-semibold leading-7 text-slate-800">{buildRecommendation(region)}</p>
          </div>
          {region.explanation?.reasons?.length ? (
            <div className="mt-4 space-y-3">
              {region.explanation.reasons.slice(1, 5).map((reason, index) => (
                <div key={reason} className="grid grid-cols-[auto,1fr] gap-3 rounded-2xl border border-white/70 bg-white/42 px-4 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.72),0_14px_35px_-30px_rgba(15,23,42,0.55)] backdrop-blur-xl">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-950 text-[11px] font-semibold text-white">{index + 2}</span>
                  <p className="text-sm leading-6 text-slate-600">
                    {reason}
                  </p>
                </div>
              ))}
            </div>
          ) : null}
          <div className="mt-4 rounded-2xl border border-white/70 bg-white/42 px-4 py-3 text-sm font-medium text-slate-500 backdrop-blur-xl">
            Metrics coverage: <span className="font-semibold text-slate-800">{region.hasMetrics ? 'Available in region payload' : 'Geometry only'}</span>
          </div>
        </div>
      </div>

      <div className="shrink-0 space-y-3">
        <button
          className="w-full rounded-2xl bg-sky-700 px-5 py-4 text-sm font-semibold text-white shadow-[0_20px_40px_-22px_rgba(3,105,161,0.7)] transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-70"
          disabled={Boolean(generatingReport)}
          onClick={onGenerateReport}
          type="button"
        >
          {generatingReport ? `Generating ${areaNoun} PDF...` : `Generate Full ${areaNoun} Report`}
        </button>
        {reportError ? <div className="rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">{reportError}</div> : null}
      </div>
    </div>
  )
}
