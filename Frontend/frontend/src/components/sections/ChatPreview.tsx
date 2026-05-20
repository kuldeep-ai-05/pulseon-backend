import Section from '../ui/Section'
import { SurfaceCard } from '../ui/Cards'
import { chatSources } from '../../data/content'

export default function ChatPreview() {
  return (
    <Section
      id="ai-assistant"
      eyebrow="Insight Bricks + Genie"
      title="Ask questions, inspect evidence, then drop into native Databricks when needed"
      description="Insight Bricks is the branded, governed analysis layer. Genie mode gives admins a direct Databricks-native exploration surface without exposing raw workspace access to every user."
    >
      <div className="grid gap-6 lg:grid-cols-[1fr_0.9fr]">
        <SurfaceCard className="overflow-hidden p-0">
          <div className="grid min-h-[500px] grid-rows-[auto_1fr_auto]">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
              <div>
                <p className="text-lg font-semibold text-slate-900">Insight Bricks</p>
                <p className="mt-1 text-xs uppercase tracking-[0.24em] text-slate-400">Evidence workspace active</p>
              </div>
              <div className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-sky-700">
                RAG + SQL
              </div>
            </div>
            <div className="space-y-6 px-6 py-6">
              <div className="ml-auto max-w-md rounded-[26px] bg-sky-100 px-5 py-4 text-sm leading-7 text-sky-950 shadow-sm">
                Which hospitals have suspicious capability flags, and what evidence supports those flags?
              </div>
              <div className="max-w-xl rounded-[28px] border border-slate-100 bg-white p-5 shadow-[0_20px_60px_-40px_rgba(15,23,42,0.3)]">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-950 text-sm font-semibold text-white">
                    IB
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900">Insight Bricks</p>
                    <p className="text-sm text-slate-500">Cited and grounded answer</p>
                  </div>
                </div>
                <p className="mt-5 leading-8 text-slate-600">
                  The strongest review candidates are facilities with low readiness, active capability flags, and limited verified
                  claims. The answer links each recommendation to local evidence, synced source documents, and SQL summary output.
                </p>
                <div className="mt-6 rounded-[22px] bg-slate-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">Trace summary</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {['rag_retrieve', 'facility_summary_sql', 'local_evidence_lookup'].map((tool) => (
                      <span key={tool} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-700 shadow-sm">
                        {tool}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <div className="border-t border-slate-100 px-6 py-5">
              <div className="flex items-center gap-3 rounded-full border border-slate-200 bg-slate-50 px-4 py-3">
                <span className="text-slate-400">Ask about readiness, evidence, regions, or upload context</span>
                <span className="ml-auto flex h-10 w-10 items-center justify-center rounded-full bg-sky-600 text-white">-&gt;</span>
              </div>
            </div>
          </div>
        </SurfaceCard>
        <div className="grid gap-6">
          <SurfaceCard>
            <p className="text-sm font-semibold text-slate-900">Cited sources and data</p>
            <div className="mt-4 space-y-3">
              {chatSources.map((source, index) => (
                <div key={source} className="flex items-start gap-4 rounded-[22px] bg-slate-50 px-4 py-4">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-sm font-semibold text-sky-600 shadow-sm">
                    {index + 1}
                  </div>
                  <div>
                    <p className="font-medium text-slate-800">{source}</p>
                    <p className="mt-1 text-xs uppercase tracking-[0.22em] text-slate-400">Trusted context</p>
                  </div>
                </div>
              ))}
            </div>
          </SurfaceCard>
          <SurfaceCard className="!border-slate-800 !bg-slate-950 !text-white shadow-[0_40px_120px_-60px_rgba(15,23,42,0.95)]">
            <p className="text-sm font-semibold text-sky-100">Genie admin mode</p>
            <h3 className="mt-4 text-2xl font-semibold">Native lakehouse exploration, framed inside Pulseon</h3>
            <p className="mt-4 leading-8 text-slate-100">
              Admins can open Databricks Genie from Insight Bricks to ask warehouse-native questions, monitor the room,
              and benchmark the underlying intelligence space.
            </p>
          </SurfaceCard>
        </div>
      </div>
    </Section>
  )
}
