import type { CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { SurfaceCard } from '../ui/Cards'

type AlertItem = {
  title: string
  facilityId?: string | null
  facilityName?: string | null
  city?: string | null
  region: string | null
  riskLevel: string
  readinessScore?: number | null
  verifiedClaimCount?: number
  totalClaimCount?: number
}

const tagStyles = {
  critical: 'text-red-600 bg-red-50',
  moderate: 'text-amber-700 bg-amber-50',
  low: 'text-emerald-700 bg-emerald-50',
}

function getTagStyle(riskLevel: string) {
  return tagStyles[riskLevel.toLowerCase() as keyof typeof tagStyles] ?? 'text-sky-700 bg-sky-50'
}

function alertLocation(card: AlertItem) {
  return [card.city, card.region].filter(Boolean).join(' / ') || 'Location needs review'
}

function evidenceLabel(card: AlertItem) {
  if ((card.verifiedClaimCount ?? 0) > 0) return `${card.verifiedClaimCount} verified claims`
  if ((card.totalClaimCount ?? 0) > 0) return `${card.totalClaimCount} evidence claims`
  return 'No synced evidence yet'
}

function recommendationCopy(card: AlertItem) {
  const score = card.readinessScore

  if (score == null) {
    return 'Validate the missing readiness score, then route the record through evidence review before operational use.'
  }

  if (score <= 5) {
    return 'Treat this as an urgent validation case: confirm facility capability, compare evidence, and prioritize manual review.'
  }

  if (score < 25) {
    return 'Keep this in active triage: readiness is low enough to require evidence-backed follow-up before planning decisions.'
  }

  return 'Review the capability flag against evidence quality before downgrading or clearing this alert.'
}

function FeaturedAlertIntelligence({ card }: { card: AlertItem }) {
  const score = card.readinessScore ?? 0
  const verifiedClaims = card.verifiedClaimCount ?? 0
  const totalClaims = card.totalClaimCount ?? verifiedClaims
  const evidenceStatus = verifiedClaims > 0 ? 'Evidence-linked' : totalClaims > 0 ? 'Evidence pending' : 'No synced evidence'
  const scoreOffset = Math.max(8, Math.min(92, score))

  return (
    <div className="mt-5 grid flex-1 gap-4">
      <div className="relative overflow-hidden rounded-[28px] bg-slate-950 p-5 text-white shadow-[0_28px_80px_-52px_rgba(15,23,42,0.78)]">
        <div className="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-sky-400/28 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 left-0 h-28 w-56 rounded-full bg-teal-300/18 blur-3xl" />
        <div className="relative">
          <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-sky-200">AI recommendation</p>
          <p className="mt-3 text-base font-semibold leading-7 text-white">{recommendationCopy(card)}</p>
          <div className="mt-4 flex flex-wrap gap-2 text-[10px] font-semibold uppercase tracking-[0.18em]">
            <span className="rounded-full bg-white/10 px-3 py-1 text-sky-100">{evidenceStatus}</span>
            <span className="rounded-full bg-white/10 px-3 py-1 text-sky-100">{alertLocation(card)}</span>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
        <div className="relative min-h-44 overflow-hidden rounded-[26px] border border-white/70 bg-white/54 p-4 shadow-sm backdrop-blur-xl">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_22%_28%,rgba(14,165,233,0.18),transparent_28%),radial-gradient(circle_at_78%_74%,rgba(20,184,166,0.18),transparent_26%),linear-gradient(135deg,rgba(255,255,255,0.88),rgba(240,249,255,0.42))]" />
          <div className="absolute left-5 right-5 top-16 h-px bg-sky-200/70" />
          <div className="absolute bottom-11 left-8 right-10 h-px rotate-[-10deg] bg-teal-200/70" />
          <div className="absolute left-[34%] top-[44%] h-12 w-12 rounded-full border border-sky-300/80 bg-sky-100/70 shadow-[0_0_0_8px_rgba(186,230,253,0.35)]" />
          <div className="absolute left-[calc(34%+1rem)] top-[calc(44%+1rem)] h-4 w-4 rounded-full bg-sky-600 shadow-[0_0_24px_rgba(2,132,199,0.65)]" />
          <div className="relative">
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-500">Network position</p>
            <p className="mt-2 text-sm font-semibold text-slate-950">{card.city || card.region || 'Location review'}</p>
          </div>
          <div className="absolute bottom-4 left-4 right-4 rounded-2xl border border-white/70 bg-white/72 px-3 py-2 text-xs font-semibold text-slate-700 backdrop-blur">
            Readiness marker at {card.readinessScore != null ? card.readinessScore.toFixed(1) : 'unknown'}
          </div>
        </div>

        <div className="rounded-[26px] border border-white/70 bg-white/58 p-4 shadow-sm backdrop-blur-xl">
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-500">Triage brief</p>
          <div className="mt-4 space-y-3">
            <div>
              <div className="flex items-center justify-between gap-3 text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
                <span>Readiness</span>
                <span>{score.toFixed(1)}</span>
              </div>
              <div className="mt-2 h-2 rounded-full bg-white">
                <div className="h-full rounded-full bg-gradient-to-r from-red-400 via-amber-300 to-sky-400" style={{ width: `${scoreOffset}%` }} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-white/72 px-3 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">Verified</p>
                <p className="mt-1 text-lg font-semibold text-slate-950">{verifiedClaims}</p>
              </div>
              <div className="rounded-2xl bg-white/72 px-3 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">Claims</p>
                <p className="mt-1 text-lg font-semibold text-slate-950">{totalClaims}</p>
              </div>
            </div>
            <p className="rounded-2xl bg-sky-50/80 px-3 py-3 text-sm leading-6 text-sky-900">
              Best next move: inspect the full facility profile and verify whether the capability flag is caused by missing evidence or a true readiness gap.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

function AlertCard({
  card,
  featured = false,
  index,
  onOpen,
}: {
  card: AlertItem
  featured?: boolean
  index: number
  onOpen: (card: AlertItem) => void
}) {
  return (
    <SurfaceCard
      className={`liquid-glass group cursor-pointer floating-card ${featured ? 'flex flex-col p-6 xl:min-h-full' : 'p-5'}`}
      onClick={() => onOpen(card)}
      style={{ animationDelay: `${index * 0.18}s` } as CSSProperties}
    >
      <div className="flex items-center justify-between gap-3">
        <span className={`rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] ${getTagStyle(card.riskLevel)}`}>{card.riskLevel}</span>
        <span className="max-w-[52%] truncate text-xs font-medium text-slate-400">{alertLocation(card)}</span>
      </div>
      <h3 className={`mt-5 font-semibold tracking-tight text-slate-950 ${featured ? 'text-3xl leading-tight' : 'text-2xl'}`}>
        {card.facilityName ? `Capability risk: ${card.facilityName}` : card.title}
      </h3>
      <p className={`mt-3 text-slate-600 ${featured ? 'text-base leading-8' : 'leading-7'}`}>
        Open this facility record to inspect why its capability-risk flag is active, including readiness score, evidence state, and synced claim review.
      </p>
      <div className={`mt-5 grid gap-3 ${featured ? 'sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2' : 'grid-cols-2'}`}>
        <div className="rounded-2xl border border-white/70 bg-white/48 px-4 py-3 backdrop-blur-xl">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">Readiness</p>
          <p className="mt-1 text-xl font-semibold text-slate-950">{card.readinessScore != null ? card.readinessScore.toFixed(1) : '--'}</p>
        </div>
        <div className="rounded-2xl border border-white/70 bg-sky-50/70 px-4 py-3 backdrop-blur-xl">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-sky-600">Evidence</p>
          <p className="mt-1 text-sm font-semibold leading-5 text-sky-900">{evidenceLabel(card)}</p>
        </div>
      </div>
      {featured ? <FeaturedAlertIntelligence card={card} /> : null}
      <div className={`${featured ? 'mt-auto pt-5' : 'mt-6'} flex items-center justify-between`}>
        <span className="text-sm font-medium text-slate-500">{featured ? 'Priority facility route' : 'Facility detail route'}</span>
        <button
          className="rounded-full border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-sky-200 hover:text-sky-700 group-hover:border-sky-200 group-hover:text-sky-700"
          onClick={(event) => {
            event.stopPropagation()
            onOpen(card)
          }}
          type="button"
        >
          Open facility
        </button>
      </div>
    </SurfaceCard>
  )
}

export default function AlertsSection({ alerts, criticalGapCount = 0 }: { alerts: AlertItem[]; criticalGapCount?: number }) {
  const navigate = useNavigate()

  function openAlert(card: AlertItem) {
    if (card.facilityId) {
      navigate(`/hospitals?facility=${encodeURIComponent(card.facilityId)}`)
      return
    }
    navigate('/hospitals')
  }

  if (alerts.length === 0) {
    return (
      <section className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-600">Triage queue</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Recent AI-Flagged Alerts</h2>
            <p className="mt-2 text-sm text-slate-500">Actionable facility anomalies from the dashboard summary feed.</p>
          </div>
          <button className="text-sm font-semibold uppercase tracking-[0.22em] text-sky-600" onClick={() => navigate('/hospitals')} type="button">
            View archive
          </button>
        </div>
        <SurfaceCard className="liquid-glass p-6">
          <div className="max-w-3xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400">Summary Feed Status</p>
            <h3 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">No recent alert cards are available right now.</h3>
            <p className="mt-3 text-sm leading-7 text-slate-600">
              This section is powered by the <span className="font-semibold text-slate-900">recent_alerts</span> list from the dashboard summary API. If that list is empty, the panel has nothing concrete to render even though the KPI row above may still show broader counts like critical gaps.
            </p>
            <p className="mt-3 text-sm leading-7 text-slate-600">
              Current dashboard snapshot: <span className="font-semibold text-slate-900">{criticalGapCount}</span> critical gap{criticalGapCount === 1 ? '' : 's'} in the summary layer, but no recent alert records to display yet.
            </p>
            <div className="mt-5 inline-flex rounded-full border border-sky-100 bg-sky-50 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-sky-700">
              Waiting for recent alert records
            </div>
          </div>
        </SurfaceCard>
      </section>
    )
  }

  const [priorityAlert, ...secondaryAlerts] = alerts

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-600">Triage queue</p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Recent AI-Flagged Alerts</h2>
          <p className="mt-2 text-sm text-slate-500">Actionable facility anomalies from the dashboard summary feed.</p>
        </div>
        <button className="text-sm font-semibold uppercase tracking-[0.22em] text-sky-600" onClick={() => navigate('/hospitals')} type="button">
          View archive
        </button>
      </div>
      <div className="grid gap-4 xl:grid-cols-[0.92fr_1.58fr]">
        <AlertCard card={priorityAlert} featured index={0} onOpen={openAlert} />
        {secondaryAlerts.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2">
            {secondaryAlerts.map((card, index) => (
              <AlertCard card={card} index={index + 1} key={`${card.title}-${card.facilityId || index}`} onOpen={openAlert} />
            ))}
          </div>
        ) : null}
      </div>
    </section>
  )
}
