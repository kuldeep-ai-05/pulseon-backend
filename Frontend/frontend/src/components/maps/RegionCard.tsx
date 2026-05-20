import type { LiveMapRegion } from './types'

function getRiskLabel(region: LiveMapRegion) {
  if (region.isMedicalDesert || region.score < 10) return 'Critical'
  if (region.criticalCount > 0 || region.score < 40) return 'Moderate'
  return 'Good'
}

export default function RegionCard({ region }: { region: LiveMapRegion }) {
  const risk = getRiskLabel(region)
  const riskTone =
    risk === 'Critical'
      ? 'bg-red-100/82 text-red-700'
      : risk === 'Moderate'
        ? 'bg-amber-100/82 text-amber-700'
        : 'bg-emerald-100/82 text-emerald-700'

  return (
    <>
      <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-600">Active Selection</p>
      <h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 sm:text-5xl">{region.name}</h2>
      <p className="mt-2 text-slate-500">
        {region.countryCode ? `${region.countryCode} ` : ''}
        {region.shapeType ?? 'Regional boundary'}
      </p>
      {region.explanation?.primary_driver ? (
        <div className="mt-5 overflow-hidden rounded-[24px] border border-white/70 bg-white/42 shadow-[inset_0_1px_0_rgba(255,255,255,0.78),0_18px_42px_-34px_rgba(15,23,42,0.42)] backdrop-blur-xl">
          <div className="h-1.5 bg-gradient-to-r from-sky-500 to-teal-400" />
          <div className="p-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-400">Classification driver</p>
            <p className="mt-2 text-sm font-semibold leading-6 text-sky-900">{region.explanation.primary_driver}</p>
          </div>
        </div>
      ) : null}
      <div className="mt-6 flex flex-wrap items-end gap-3">
        <span className="text-5xl font-semibold tracking-tight text-slate-950 sm:text-6xl">{region.score.toFixed(1)}</span>
        <span className="mb-2 text-lg text-slate-400 sm:text-xl">/100</span>
        <span className={`map-risk-pill map-risk-${risk.toLowerCase()} rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.22em] sm:mb-3 ${riskTone}`}>{risk}</span>
      </div>
      <div className="mt-6 h-2 rounded-full bg-slate-100">
        <div className="h-2 rounded-full bg-gradient-to-r from-sky-500 to-teal-400" style={{ width: `${Math.min(region.score, 100)}%` }} />
      </div>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <div className="rounded-[24px] border border-white/70 bg-white/42 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.78)] backdrop-blur-xl">
          <p className="text-sm text-slate-500">Facilities</p>
          <p className="mt-2 text-3xl font-semibold text-slate-950">{region.facilityCount}</p>
        </div>
        <div className="rounded-[24px] border border-white/70 bg-white/42 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.78)] backdrop-blur-xl">
          <p className="text-sm text-slate-500">Critical Facilities</p>
          <p className="mt-2 text-3xl font-semibold text-slate-950">{region.criticalCount}</p>
        </div>
      </div>
    </>
  )
}
