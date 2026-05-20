import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import AppShell from '../components/layout/AppShell'
import AlertsSection from '../components/dashboard/AlertsSection'
import DashboardAgentCard from '../components/dashboard/DashboardAgentCard'
import KpiCards from '../components/dashboard/KpiCards'
import PerformanceChart from '../components/dashboard/PerformanceChart'
import QuickActionsPanel from '../components/dashboard/QuickActionsPanel'
import { SurfaceCard } from '../components/ui/Cards'
import { useWorkspaceSettings } from '../context/WorkspaceSettingsContext'
import { getDashboardSummary, getRegionMapSummaries, type DashboardSummary, type RegionMapSummary } from '../lib/api'

function formatScore(value: number) {
  return value.toFixed(2)
}

function formatNow(timezone: string) {
  return new Date().toLocaleTimeString([], { timeZone: timezone, hour: '2-digit', minute: '2-digit' })
}

export default function DashboardPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { settings, refreshIntervalMs } = useWorkspaceSettings()
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [regions, setRegions] = useState<RegionMapSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const agentSectionRef = useRef<HTMLDivElement | null>(null)

  const load = useCallback(async (showLoading = true) => {
    let active = true
    if (showLoading) setLoading(true)
    setError(null)

    try {
      const [summaryResponse, regionsResponse] = await Promise.all([getDashboardSummary(), getRegionMapSummaries()])
      if (!active) return
      setSummary(summaryResponse)
      setRegions(regionsResponse)
    } catch (caughtError) {
      if (!active) return
      setError(caughtError instanceof Error ? caughtError.message : 'Unable to load dashboard data.')
    } finally {
      if (active && showLoading) setLoading(false)
    }

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let cleanup: void | (() => void)

    void load().then((loadedCleanup) => {
      cleanup = loadedCleanup
    })

    const timer = window.setInterval(() => {
      void load(false)
    }, refreshIntervalMs)

    return () => {
      window.clearInterval(timer)
      cleanup?.()
    }
  }, [load, refreshIntervalMs])

  useEffect(() => {
    if (location.hash !== '#pulsly-agent') return

    const frame = window.requestAnimationFrame(() => {
      agentSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      navigate('/dashboard', { replace: true })
    })

    return () => window.cancelAnimationFrame(frame)
  }, [location.hash, navigate])

  const kpiCards = useMemo(
    () =>
      summary
        ? [
            { label: 'Total Hospitals', value: summary.total_hospitals.toLocaleString(), trend: 'Facility index', icon: 'H', tone: 'sky' as const },
            { label: 'Regions at Risk', value: summary.regions_at_risk.toLocaleString(), trend: 'Desert watch', icon: 'R', tone: 'amber' as const },
            { label: 'Critical Gaps', value: summary.critical_gaps.toLocaleString(), trend: 'Urgent review', icon: 'C', tone: 'slate' as const },
            { label: 'Avg Healthcare Score', value: formatScore(summary.avg_healthcare_score), trend: 'Network avg', icon: 'A', tone: 'teal' as const },
          ]
        : [],
    [summary],
  )

  const highlightRegion = useMemo(
    () =>
      [...regions]
        .filter((region) => region.lat != null && region.lng != null)
        .sort((left, right) => {
        if (Number(right.is_medical_desert) !== Number(left.is_medical_desert)) {
          return Number(right.is_medical_desert) - Number(left.is_medical_desert)
        }

        return right.critical_count - left.critical_count
        })[0] ?? null,
    [regions],
  )

  return (
    <AppShell>
      <section className="space-y-6">
        <div className="relative overflow-hidden rounded-[38px] border border-white/70 bg-slate-950 px-6 py-7 text-white shadow-[0_34px_100px_-62px_rgba(15,23,42,0.72)] sm:px-8 sm:py-8">
          <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-sky-400/28 blur-3xl" />
          <div className="pointer-events-none absolute right-0 top-0 h-72 w-96 rounded-full bg-teal-300/18 blur-3xl" />
          <div className="pointer-events-none absolute bottom-0 left-1/3 h-32 w-96 rounded-full bg-white/8 blur-3xl" />

          <div className="relative grid gap-6 xl:grid-cols-[1fr_380px] xl:items-end">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-100 backdrop-blur">
                <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_18px_rgba(52,211,153,0.9)]" />
                {settings.archiveRegion}
              </div>
              <h1 className="mt-5 max-w-4xl text-4xl font-semibold tracking-tight sm:text-6xl">Clinical Intelligence</h1>
              <p className="mt-4 max-w-3xl text-base leading-7 text-sky-100/86 sm:text-lg sm:leading-8">
                Nationwide readiness, anomaly triage, and Databricks-grounded evidence review in one operational workspace.
              </p>
              <div className="mt-6 flex flex-wrap gap-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-50">
                <span className="rounded-full border border-white/12 bg-white/10 px-3 py-1 backdrop-blur">Facility graph live</span>
                <span className="rounded-full border border-white/12 bg-white/10 px-3 py-1 backdrop-blur">IDP evidence synced</span>
                <span className="rounded-full border border-white/12 bg-white/10 px-3 py-1 backdrop-blur">Agent ready</span>
              </div>
            </div>

            <div className="rounded-[30px] border border-white/12 bg-white/10 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] backdrop-blur-2xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-100">Network Pulse</p>
                  <p className="mt-2 text-4xl font-semibold tracking-tight">{summary ? formatScore(summary.avg_healthcare_score) : '--'}</p>
                </div>
                <span className="rounded-full bg-emerald-400/12 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-200">
                  Updated {formatNow(settings.timezone)}
                </span>
              </div>
              <div className="mt-5 grid grid-cols-3 gap-2">
                <div className="rounded-2xl bg-white/10 px-3 py-3">
                  <p className="text-[10px] uppercase tracking-[0.16em] text-sky-100/70">Hospitals</p>
                  <p className="mt-1 text-lg font-semibold">{summary?.total_hospitals.toLocaleString() ?? '--'}</p>
                </div>
                <div className="rounded-2xl bg-white/10 px-3 py-3">
                  <p className="text-[10px] uppercase tracking-[0.16em] text-sky-100/70">Risk</p>
                  <p className="mt-1 text-lg font-semibold">{summary?.regions_at_risk.toLocaleString() ?? '--'}</p>
                </div>
                <div className="rounded-2xl bg-white/10 px-3 py-3">
                  <p className="text-[10px] uppercase tracking-[0.16em] text-sky-100/70">Gaps</p>
                  <p className="mt-1 text-lg font-semibold">{summary?.critical_gaps.toLocaleString() ?? '--'}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {error ? <div className="mt-8 rounded-[24px] border border-rose-100 bg-rose-50 px-5 py-4 text-sm text-rose-700">{error}</div> : null}

        {loading ? (
          <div className="mt-8 space-y-6">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {[0, 1, 2, 3].map((item) => (
                <div key={item} className="shimmer h-40 rounded-[28px]" />
              ))}
            </div>
            <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
              <div className="shimmer h-[420px] rounded-[28px]" />
              <div className="shimmer h-[420px] rounded-[28px]" />
            </div>
          </div>
        ) : (
          <>
            <div>
              <KpiCards cards={kpiCards} />
            </div>

            <div className="grid items-stretch gap-6 xl:grid-cols-[1.15fr_0.85fr]">
              <PerformanceChart regions={regions} />
              <QuickActionsPanel highlightRegion={highlightRegion} />
            </div>

            <div ref={agentSectionRef} id="pulsly-agent">
              <DashboardAgentCard />
            </div>

            <div>
              {settings.criticalAlerts ? (
                <AlertsSection
                  alerts={
                    summary?.recent_alerts.map((alert) => ({
                      title: alert.title,
                      facilityId: alert.facility_id,
                      facilityName: alert.facility_name,
                      city: alert.city,
                      region: alert.region,
                      riskLevel: alert.risk_level,
                      readinessScore: alert.readiness_score,
                      verifiedClaimCount: alert.verified_claim_count,
                      totalClaimCount: alert.total_claim_count,
                    })) ?? []
                  }
                  criticalGapCount={summary?.critical_gaps ?? 0}
                />
              ) : (
                <SurfaceCard className="liquid-glass p-6">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-600">Triage queue muted</p>
                  <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">Critical readiness alerts are off</h2>
                  <p className="mt-2 max-w-2xl leading-7 text-slate-600">
                    Settings are actively hiding dashboard alert cards. Turn “Critical readiness alerts” back on in Settings to restore this feed.
                  </p>
                </SurfaceCard>
              )}
            </div>
          </>
        )}
      </section>
    </AppShell>
  )
}
