import { features } from '../../data/content'
import { FeatureCard, SurfaceCard } from '../ui/Cards'
import Section from '../ui/Section'

export default function Features() {
  const primaryFeature = features.find((feature) => feature.primary)
  const secondaryFeatures = features.filter((feature) => !feature.primary)

  return (
    <Section
      id="features"
      eyebrow="Core Platform"
      title="One workspace, four intelligence layers"
      description="The public story now matches the product: lakehouse pipelines, guarded ingestion, evidence-backed chat, and Databricks-native exploration."
    >
      <div className="grid gap-5 xl:grid-cols-[1.12fr_0.88fr]">
        {primaryFeature ? (
          <SurfaceCard className="landing-feature-primary flex min-h-full flex-col overflow-hidden !border-slate-800 !bg-slate-950 !text-white">
            <div className="flex items-start justify-between gap-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.28em] text-sky-200">Primary capability</p>
                <h3 className="mt-4 text-3xl font-semibold text-white">{primaryFeature.title}</h3>
                <p className="mt-4 max-w-xl text-lg leading-8 text-slate-200">{primaryFeature.body}</p>
              </div>
              <div className="flex h-16 w-16 items-center justify-center rounded-[22px] bg-gradient-to-br from-sky-500 to-teal-400 text-lg font-semibold text-white shadow-lg">
                {primaryFeature.icon}
              </div>
            </div>
            <div className="mt-7 grid gap-3 sm:grid-cols-2">
              {[
                'High-risk district scoring',
                'Claim verification summaries',
                'Vector Search retrieval',
                'Admin-governed data promotion',
              ].map((item) => (
                <div key={item} className="rounded-[24px] border border-white/10 bg-white/7 px-4 py-4 text-sm text-slate-100">
                  {item}
                </div>
              ))}
            </div>
            <div className="mt-auto pt-8">
              <div className="grid gap-4 rounded-[30px] border border-white/10 bg-[radial-gradient(circle_at_12%_0%,rgba(56,189,248,0.2),transparent_36%),radial-gradient(circle_at_90%_100%,rgba(20,184,166,0.16),transparent_40%),rgba(255,255,255,0.055)] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur md:grid-cols-[0.85fr_1.15fr]">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.28em] text-teal-200">Lakehouse pulse</p>
                  <p className="mt-3 text-4xl font-semibold tracking-tight text-white">4 layers</p>
                  <p className="mt-2 text-sm leading-6 text-slate-300">Bronze to cited answers, without losing governance.</p>
                </div>
                <div className="grid gap-2">
                  {['Bronze ingest', 'Silver cleanup', 'Gold readiness', 'Vector evidence'].map((item, index) => (
                    <div key={item} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.07] px-3 py-2.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-gradient-to-br from-sky-300 to-teal-300 shadow-[0_0_20px_rgba(45,212,191,0.7)]" />
                      <span className="flex-1 text-sm text-slate-200">{item}</span>
                      <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">0{index + 1}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </SurfaceCard>
        ) : null}
        <div className="grid gap-5 md:grid-cols-3 xl:grid-cols-1">
          {secondaryFeatures.map((feature) => (
            <FeatureCard key={feature.title} icon={feature.icon} title={feature.title} body={feature.body} />
          ))}
        </div>
      </div>
    </Section>
  )
}
