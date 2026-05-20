import { LinkButton, RouteButton } from '../ui/Button'
import { DashboardChip } from '../ui/Cards'
import { metrics } from '../../data/content'

function TrendChart() {
  return (
    <div className="relative h-24 overflow-hidden rounded-[22px] border border-sky-100 bg-sky-50/70 p-4">
      <div className="absolute inset-x-4 top-8 h-px border-t border-dashed border-sky-200" />
      <div className="absolute inset-x-4 top-1/2 h-px border-t border-dashed border-sky-200" />
      <div className="absolute inset-x-4 bottom-8 h-px border-t border-dashed border-sky-200" />
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 400 160" fill="none">
        <path
          className="graph-line"
          d="M20 54C58 62 84 110 128 92C170 74 192 36 236 55C278 72 302 112 382 96"
          stroke="url(#pulse-gradient)"
          strokeLinecap="round"
          strokeWidth="5"
        />
        <circle className="graph-point" cx="382" cy="96" r="8" fill="#0ea5e9" />
        <defs>
          <linearGradient id="pulse-gradient" x1="20" x2="382" y1="54" y2="96" gradientUnits="userSpaceOnUse">
            <stop stopColor="#38bdf8" />
            <stop offset="1" stopColor="#14b8a6" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  )
}

export default function Hero() {
  const pipelineSteps = ['Upload', 'Pulsly review', 'Admin approve', 'Databricks run']

  return (
    <section className="px-6 pb-6 pt-1 sm:px-8 lg:px-10">
      <div className="landing-hero-shell mx-auto grid max-w-7xl gap-8 overflow-hidden rounded-[42px] px-5 py-7 sm:px-8 sm:py-9 lg:grid-cols-[0.95fr_1.05fr] lg:px-10 lg:py-10">
        <div className="flex flex-col justify-start lg:pt-1">
          <div className="inline-flex w-fit items-center gap-3 rounded-full border border-sky-100 bg-sky-50 px-4 py-2 text-sm font-medium text-sky-700">
            <span className="h-2 w-2 rounded-full bg-teal-400" />
            Databricks-powered intelligence for Ghana healthcare readiness
          </div>
          <h1 className="mt-7 max-w-3xl text-4xl font-semibold tracking-[-0.055em] text-slate-950 sm:text-5xl lg:text-6xl">
            Turn facility data into trusted healthcare action.
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
            Pulseon.ai brings CSV uploads, IDP document extraction, claim verification, vector search, regional maps, Pulsly,
            Insight Bricks, and Databricks Genie into one governed workspace for healthcare planning.
          </p>
          <div className="mt-8 flex flex-wrap gap-4">
            <RouteButton to="/auth" className="group gap-2">
              Enter Workspace
              <span className="transition-transform duration-200 group-hover:translate-x-1">-&gt;</span>
            </RouteButton>
            <LinkButton href="#ai-assistant" variant="secondary" className="group gap-2">
              Meet Insight Bricks
              <span className="transition-transform duration-200 group-hover:translate-x-1">-&gt;</span>
            </LinkButton>
          </div>
          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            {metrics.map((metric, index) => (
              <div key={metric.label} className="floating-card" style={{ animationDelay: `${index * 0.4}s` }}>
                <DashboardChip label={metric.label} value={metric.value} tone={metric.tone} />
              </div>
            ))}
          </div>
          <div className="mt-5 overflow-hidden rounded-[28px] border border-white/70 bg-white/55 p-4 shadow-[0_22px_60px_-42px_rgba(14,165,233,0.9)] backdrop-blur-xl">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-700">Trusted data route</p>
                <p className="mt-2 max-w-md text-sm leading-6 text-slate-600">
                  CSVs and raw documents move through approval, Databricks ETL, IDP verification, and cited intelligence.
                </p>
              </div>
              <div className="grid min-w-[220px] grid-cols-4 gap-2">
                {['Raw', 'Silver', 'Gold', 'RAG'].map((stage, index) => (
                  <div key={stage} className="rounded-2xl border border-white/80 bg-white/70 px-3 py-3 text-center shadow-sm">
                    <span className="mx-auto flex h-7 w-7 items-center justify-center rounded-full bg-slate-950 text-[10px] font-semibold text-white">
                      {index + 1}
                    </span>
                    <p className="mt-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">{stage}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="relative">
          <div className="floating-card absolute -left-8 top-10 hidden h-28 w-28 rounded-full bg-teal-200/40 blur-3xl lg:block" />
          <div className="floating-card absolute -right-4 bottom-10 hidden h-32 w-32 rounded-full bg-sky-200/50 blur-3xl lg:block" style={{ animationDelay: '0.8s' }} />
          <div className="landing-console-card relative overflow-hidden rounded-[34px] p-0">
            <div className="border-b border-white/55 bg-white/42 px-5 py-4 backdrop-blur">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Pulseon.ai Mission Control</p>
                  <p className="mt-1 text-xs uppercase tracking-[0.24em] text-slate-400">Live Databricks readiness network</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="live-badge rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.24em] text-emerald-700">
                    Live
                  </span>
                  <div className="flex gap-2">
                    <span className="h-3 w-3 rounded-full bg-sky-500" />
                    <span className="h-3 w-3 rounded-full bg-teal-400" />
                  </div>
                </div>
              </div>
            </div>
            <div className="grid gap-4 p-5">
              <div className="grid gap-4 md:grid-cols-[1.05fr_0.95fr]">
                <div className="landing-dark-tile rounded-[24px] p-5 text-white">
                  <p className="text-xs uppercase tracking-[0.28em] text-sky-200">Active intelligence</p>
                  <h2 className="mt-3 text-2xl font-semibold">Savannah Region flagged</h2>
                  <p className="mt-3 max-w-sm text-sm leading-6 text-slate-300">
                    Regional readiness is below threshold and several facilities have limited verified evidence. Prioritize source validation before intervention planning.
                  </p>
                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-sky-100">26 deserts</span>
                    <span className="rounded-full bg-teal-400/15 px-3 py-1 text-xs font-medium text-teal-200">Gold table synced</span>
                  </div>
                </div>
                <div className="grid gap-3">
                  <DashboardChip label="Avg score" value="41.33" tone="amber" />
                  <DashboardChip label="Evidence path" value="IDP" tone="sky" />
                </div>
              </div>
              <TrendChart />
              <div className="grid gap-4 md:grid-cols-[0.82fr_1.18fr]">
                <div className="rounded-[24px] border border-white/60 bg-white/58 p-4 shadow-sm backdrop-blur">
                  <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">Workspace agents</p>
                  <div className="mt-4 space-y-3">
                    <div className="rounded-2xl bg-white p-3 text-sm text-slate-600 shadow-sm">
                      Pulsly checks file quality and queues approval.
                    </div>
                    <div className="rounded-2xl bg-sky-100 p-3 text-sm text-sky-900 shadow-sm">
                      Insight Bricks answers with citations and tool traces.
                    </div>
                  </div>
                </div>
                <div className="rounded-[24px] border border-white/60 bg-white/62 p-4 shadow-sm backdrop-blur">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">Evidence stack</p>
                    <p className="text-xs font-medium text-sky-600">Genie ready</p>
                  </div>
                  <div className="mt-4 grid gap-2">
                    {['Bronze and silver ETL', 'IDP claim verification', 'Vector Search RAG'].map((item, index) => (
                      <div key={item} className="flex items-center gap-3 rounded-2xl border border-white/70 bg-slate-50/74 px-3 py-2.5 text-sm font-medium text-slate-700">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-950 text-[11px] font-semibold text-white">{index + 1}</span>
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="landing-pipeline-rail grid gap-2 rounded-[24px] border border-white/55 bg-white/46 p-3 backdrop-blur md:grid-cols-4">
                {pipelineSteps.map((step, index) => (
                  <div key={step} className="flex items-center gap-2 rounded-[18px] bg-white/64 px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-100 text-[10px] text-sky-700">{index + 1}</span>
                    {step}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
