import Section from '../ui/Section'
import { SurfaceCard } from '../ui/Cards'
import { problems } from '../../data/content'

export default function ProblemSolution() {
  return (
    <Section
      eyebrow="Problem to Solution"
      title="From raw uploads to a governed intelligence layer"
      description="Pulseon.ai connects facility CSVs, source documents, verified claims, vector search, and regional map signals so teams can trust what the system recommends."
    >
      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="grid gap-6 md:grid-cols-3">
          {problems.map((problem) => (
            <SurfaceCard key={problem.title} className="h-full">
              <p className="text-sm font-semibold uppercase tracking-[0.24em] text-rose-500">Problem</p>
              <h3 className="mt-4 text-xl font-semibold text-slate-900">{problem.title}</h3>
              <p className="mt-3 leading-7 text-slate-600">{problem.body}</p>
            </SurfaceCard>
          ))}
        </div>
        <SurfaceCard className="relative overflow-hidden !border-slate-800 !bg-slate-950 !text-white shadow-[0_40px_120px_-60px_rgba(15,23,42,0.95)]">
          <p className="text-sm font-semibold uppercase tracking-[0.24em] text-sky-100">Pulseon.ai solution</p>
          <h3 className="mt-5 text-3xl font-semibold">A complete Databricks-backed workflow for planners, NGOs, and admins</h3>
          <p className="mt-4 max-w-xl leading-8 text-slate-100">
            Bring every source into one AI-powered workspace that validates uploads, verifies extracted claims, surfaces medical deserts,
            and explains where regional attention should go next.
          </p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {[
              'Pulsly upload readiness checks',
              'Insight Bricks cited answers',
              'Genie admin exploration',
              'Readiness and evidence scoring',
            ].map((item) => (
              <div key={item} className="rounded-[22px] border border-white/15 bg-white/10 px-4 py-4 text-sm font-medium text-white">
                {item}
              </div>
            ))}
          </div>
        </SurfaceCard>
      </div>
    </Section>
  )
}
