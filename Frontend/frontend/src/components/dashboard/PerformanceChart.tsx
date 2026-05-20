import { Component, type ReactNode, useMemo, useState } from 'react'
import type { RegionMapSummary } from '../../lib/api'
import { SurfaceCard } from '../ui/Cards'

type Mode = 'score' | 'critical'
type ChartRow = { region: RegionMapSummary; metric: number; name: string; shortLabel: string }

class ChartErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  constructor(props: { children: ReactNode }) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  override componentDidUpdate(prevProps: { children: ReactNode }) {
    if (this.state.hasError && prevProps.children !== this.props.children) {
      this.setState({ hasError: false })
    }
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-[220px] items-center justify-center rounded-[24px] border border-dashed border-white/70 bg-white/58 px-6 text-center text-sm text-slate-500 backdrop-blur-xl sm:h-[280px]">
          This regional chart hit an unexpected data edge. Refreshing the dashboard or switching the metric back should recover it.
        </div>
      )
    }

    return this.props.children
  }
}

function metricValue(region: RegionMapSummary, mode: Mode) {
  const raw = mode === 'score' ? region.avg_score : region.critical_count
  const value = Number(raw)
  return Number.isFinite(value) ? value : null
}

function regionLabel(region: RegionMapSummary) {
  const value = typeof region.region === 'string' ? region.region.trim() : ''
  return value || 'Unknown Region'
}

function buildSmoothPath(points: number[], max: number) {
  const width = 442
  const height = 180
  const left = 28
  const top = 40
  const step = points.length > 1 ? width / (points.length - 1) : width

  const coords = points.map((point, index) => ({
    x: left + index * step,
    y: top + height - (point / max) * height,
  }))

  if (coords.length === 0) {
    return { path: '', areaPath: '', coords: [], lastPoint: { x: left, y: top } }
  }

  if (coords.length === 1) {
    return { path: `M ${coords[0].x} ${coords[0].y}`, areaPath: '', coords, lastPoint: coords[0] }
  }

  let path = `M ${coords[0].x} ${coords[0].y}`

  for (let index = 0; index < coords.length - 1; index += 1) {
    const current = coords[index]
    const next = coords[index + 1]
    const controlX = (current.x + next.x) / 2
    path += ` C ${controlX} ${current.y}, ${controlX} ${next.y}, ${next.x} ${next.y}`
  }

  const baseline = top + height
  const areaPath = `${path} L ${coords.at(-1)?.x ?? left} ${baseline} L ${coords[0].x} ${baseline} Z`

  return { path, areaPath, coords, lastPoint: coords.at(-1) ?? { x: left, y: top } }
}

function shorten(label: string | null | undefined) {
  const safeLabel = (label ?? '').trim()
  if (!safeLabel) return 'UNK'

  return safeLabel
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 4)
}

function ChartViewport({ areaPath, chartRows, coords, labels, lastPoint, maxValue, mode, path }: {
  areaPath: string
  chartRows: ChartRow[]
  coords: { x: number; y: number }[]
  labels: string[]
  lastPoint: { x: number; y: number }
  maxValue: number
  mode: Mode
  path: string
}) {
  const allCriticalCountsZero = mode === 'critical' && chartRows.length > 0 && chartRows.every((entry) => entry.metric <= 0)

  return (
    <>
      {mode === 'critical' ? (
        <div className="h-[220px] w-full sm:h-[280px]">
          {chartRows.length > 0 ? (
            <div className="flex h-full items-end gap-3 overflow-hidden rounded-[24px] border border-white/70 bg-white/48 px-4 pb-5 pt-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] backdrop-blur-xl">
              {chartRows.map((entry) => {
                const barHeight = maxValue > 0 ? Math.max((entry.metric / maxValue) * 160, entry.metric > 0 ? 16 : 10) : 10

                return (
                  <div key={`${entry.name}-${entry.metric}`} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-3">
                    <span className="text-xs font-semibold text-slate-500">{entry.metric}</span>
                    <div
                      className={`w-full rounded-t-[16px] transition-all duration-300 ${
                        entry.metric > 0 ? 'bg-gradient-to-t from-sky-500 to-teal-400' : 'bg-slate-200'
                      }`}
                      style={{ height: `${barHeight}px` }}
                    />
                    <span className="text-center text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">{entry.shortLabel}</span>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="flex h-full items-center justify-center rounded-[24px] border border-dashed border-white/70 bg-white/58 px-6 text-center text-sm text-slate-500 backdrop-blur-xl">
              No critical-count metrics are available from the regional summary feed yet.
            </div>
          )}
        </div>
      ) : (
        <svg viewBox="0 0 500 260" className="h-[220px] w-full sm:h-[280px]">
          {[0, 1, 2, 3].map((line) => (
            <line key={line} x1="28" x2="470" y1={40 + line * 50} y2={40 + line * 50} stroke="#cbd5e1" strokeDasharray="4 8" />
          ))}
          {[0, 1, 2, 3].map((line) => (
            <text key={`label-${line}`} x="0" y={44 + line * 50} className="fill-slate-400 text-[11px] font-medium">
              {Math.round(maxValue - (maxValue / 3) * line)}
            </text>
          ))}
          {areaPath ? <path d={areaPath} fill="url(#dashboard-area)" opacity="0.24" /> : null}
          <path key={mode} d={path} fill="none" stroke="url(#dashboard-line)" strokeWidth="4" strokeLinecap="round" className="graph-line" />
          {coords.map((point, index) => (
            <circle
              key={`${mode}-marker-${chartRows[index]?.name ?? 'Unknown'}-${index}`}
              cx={point.x}
              cy={point.y}
              r="4.5"
              fill="#f8fafc"
              stroke="#0ea5e9"
              strokeWidth="3"
            />
          ))}
          <circle key={`${mode}-point`} cx={lastPoint.x} cy={lastPoint.y} r="8" fill="#0ea5e9" className="graph-point" />
          <rect x="300" y="130" width="132" height="24" rx="12" fill="#334155" opacity="0.94" />
          <text x="366" y="146" textAnchor="middle" className="fill-white text-[8px] font-semibold uppercase tracking-[0.1em]">
            Live Region Snapshot
          </text>
          <defs>
            <linearGradient id="dashboard-line" x1="28" y1="220" x2="470" y2="138" gradientUnits="userSpaceOnUse">
              <stop stopColor="#2563eb" />
              <stop offset="1" stopColor="#14b8a6" />
            </linearGradient>
            <linearGradient id="dashboard-area" x1="28" y1="40" x2="28" y2="220" gradientUnits="userSpaceOnUse">
              <stop stopColor="#38bdf8" />
              <stop offset="1" stopColor="#f0f9ff" stopOpacity="0.08" />
            </linearGradient>
          </defs>
        </svg>
      )}

      {labels.length === 0 ? (
        <div className="mt-3 rounded-2xl border border-dashed border-white/70 bg-white/58 px-4 py-3 text-sm text-slate-500 backdrop-blur-xl">
          {mode === 'score'
            ? 'No average-score metrics are available from the regional summary feed yet.'
            : 'No critical-count metrics are available from the regional summary feed yet.'}
        </div>
      ) : null}

      {allCriticalCountsZero ? (
        <div className="mt-3 rounded-2xl border border-sky-100 bg-white/70 px-4 py-3 text-sm text-slate-600 backdrop-blur-xl">
          The live summary feed is reporting zero critical facilities across the displayed regions right now.
        </div>
      ) : null}
    </>
  )
}

export default function PerformanceChart({ regions }: { regions: RegionMapSummary[] }) {
  const [mode, setMode] = useState<Mode>('score')

  const chartRows = useMemo(
    () =>
      [...regions]
        .map((region) => {
          const metric = metricValue(region, mode)
          const name = regionLabel(region)

          return metric == null ? null : { region, metric, name, shortLabel: shorten(name) }
        })
        .filter((entry): entry is ChartRow => entry != null)
        .sort((left, right) => right.metric - left.metric)
        .slice(0, 8),
    [mode, regions],
  )

  const chartData = chartRows.map((entry) => entry.metric)
  const labels = chartRows.map((entry) => entry.shortLabel)
  const maxValue = Math.max(...chartData, 1)
  const { path, areaPath, coords, lastPoint } = useMemo(() => buildSmoothPath(chartData, maxValue), [chartData, maxValue])

  return (
    <SurfaceCard className="liquid-glass p-5 sm:p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-600">Regional telemetry</p>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Regional Readiness Profile</h2>
          <p className="mt-2 text-sm text-slate-500">Live region data from the map summary endpoint.</p>
        </div>
        <div className="relative grid w-full grid-cols-2 rounded-full border border-white/70 bg-white/46 p-1 text-sm font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-xl sm:w-auto sm:min-w-[280px]">
          <span
            aria-hidden="true"
            className={`absolute bottom-1 top-1 w-[calc(50%-0.25rem)] rounded-full bg-white shadow-sm transition-transform duration-300 ease-out ${
              mode === 'score' ? 'translate-x-0' : 'translate-x-[calc(100%+0.25rem)]'
            }`}
          />
          <button
            className={`relative z-10 min-w-0 whitespace-nowrap rounded-full px-4 py-2 transition-colors duration-300 ${
              mode === 'score' ? 'text-sky-700' : 'text-slate-500 hover:text-slate-800'
            }`}
            onClick={() => setMode('score')}
            type="button"
          >
            Avg Score
          </button>
          <button
            className={`relative z-10 min-w-0 whitespace-nowrap rounded-full px-4 py-2 transition-colors duration-300 ${
              mode === 'critical' ? 'text-sky-700' : 'text-slate-500 hover:text-slate-800'
            }`}
            onClick={() => setMode('critical')}
            type="button"
          >
            Critical Count
          </button>
        </div>
      </div>

      <div className="mt-6 rounded-[28px] border border-white/70 bg-white/42 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.78)] backdrop-blur-xl sm:p-5">
        <ChartErrorBoundary>
          <ChartViewport areaPath={areaPath} chartRows={chartRows} coords={coords} labels={labels} lastPoint={lastPoint} maxValue={maxValue} mode={mode} path={path} />
        </ChartErrorBoundary>

        <div className="mt-4 grid grid-cols-4 gap-2 text-center text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400 sm:flex sm:justify-between sm:text-xs sm:tracking-[0.22em]">
          {labels.length > 0 ? labels.map((label) => <span key={label}>{label}</span>) : <span>No regional metrics yet</span>}
        </div>
      </div>
    </SurfaceCard>
  )
}
