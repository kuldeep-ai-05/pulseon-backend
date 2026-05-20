import type { InsightThread } from '../../lib/api'

function citationEvidenceLabel(summary: Record<string, unknown> = {}) {
  const verified = Number(summary.verified_claim_count ?? 0)
  const total = Number(summary.total_claims ?? 0)
  if (verified > 0) return `${verified} verified claims`
  if (total > 0) return `${total} evidence claims`
  return 'No synced evidence'
}

function claimStatusTone(status?: string | null) {
  const normalized = (status || '').toLowerCase()
  if (normalized === 'verified') return 'bg-emerald-50 text-emerald-700'
  if (normalized === 'weakly_supported') return 'bg-amber-50 text-amber-700'
  if (normalized === 'contradicted') return 'bg-rose-50 text-rose-700'
  return 'bg-slate-100 text-slate-600'
}

function sanitizePublicText(value?: string | null) {
  return (value || '')
    .replace(/(?:dbfs:\/|\/Volumes\/|s3:\/\/)[^\s,)]+\/([^/\s,)]+)/g, '$1')
    .replace(/structured_tool_output\.json/g, 'structured evidence table')
}

function compactText(value?: string | null, limit = 360) {
  const cleaned = sanitizePublicText(value).replace(/\s+/g, ' ').trim()
  if (!cleaned) return 'No evidence snippet provided.'
  if (cleaned.length <= limit) return cleaned
  return `${cleaned.slice(0, limit).trim()}...`
}

function sourceLabel(value?: string | null) {
  const cleaned = sanitizePublicText(value).replace(/\s+/g, ' ').trim()
  if (!cleaned) return 'No source excerpt available.'
  const sourceMatch = cleaned.match(/source page for this profile is ([^.\s]+)\.?/i)
  if (sourceMatch?.[1]) return `Source: ${sourceMatch[1]}`
  const syntheticMatch = cleaned.match(/Pulseon Synthetic Source Document/i)
  if (syntheticMatch) return 'Pulseon synthetic source document'
  return compactText(cleaned, 160)
}

function locationLabel(city?: string | null, region?: string | null) {
  return [city, region].filter(Boolean).join(' / ') || 'Similarity match'
}

function dedupeCitations<T extends { unique_id?: string | null; name?: string | null; city?: string | null; region?: string | null }>(citations: T[]) {
  const seen = new Set<string>()
  const deduped: T[] = []

  for (const citation of citations) {
    const key = citation.unique_id || `${citation.name || 'unknown'}-${citation.city || ''}-${citation.region || ''}`.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    deduped.push(citation)
  }

  return deduped
}

export default function ContextPanel({
  thread,
  isOpen,
  onClose,
  selectedMessageId,
}: {
  thread: InsightThread | null
  isOpen: boolean
  onClose: () => void
  selectedMessageId?: string | null
}) {
  const assistantMessages = thread?.messages.filter((message) => message.role === 'assistant') ?? []
  const latestAssistantMessage = assistantMessages[assistantMessages.length - 1] ?? null
  const selectedAssistantMessage = selectedMessageId ? assistantMessages.find((message) => message.id === selectedMessageId) ?? null : null
  const contextMessage = selectedAssistantMessage ?? latestAssistantMessage
  const citations = dedupeCitations(contextMessage?.citations ?? [])

  return (
    <aside
      aria-hidden={!isOpen}
      className={`absolute inset-y-0 right-0 z-20 flex h-full w-full max-w-full flex-col border-l border-white/70 bg-white/94 shadow-[-28px_0_80px_-48px_rgba(15,23,42,0.46)] backdrop-blur-xl transition-transform duration-300 ease-out sm:w-[420px] xl:w-[380px] ${
        isOpen ? 'translate-x-0' : 'pointer-events-none translate-x-full'
      }`}
    >
      <div className="border-b border-white/70 bg-[linear-gradient(180deg,rgba(255,255,255,0.75),rgba(248,252,255,0.58))] px-4 py-4 sm:px-5 sm:py-5">
        <div className="rounded-[28px] border border-white/10 bg-[radial-gradient(circle_at_12%_0%,rgba(56,189,248,0.26),transparent_34%),radial-gradient(circle_at_100%_0%,rgba(20,184,166,0.18),transparent_28%),linear-gradient(135deg,#020617,#08111f_58%,#082f49)] p-4 text-white shadow-[0_26px_70px_-46px_rgba(2,6,23,0.8)]">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-sky-200">Insight Bricks Evidence</p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-3xl">Clinical Context</h2>
              <p className="mt-2 text-sm text-slate-300">Sourced from the selected response</p>
            </div>
            <button
              className="rounded-full border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-slate-200 transition hover:border-sky-200/50 hover:text-white"
              onClick={onClose}
              type="button"
            >
              Close
            </button>
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-8 overflow-y-auto bg-[radial-gradient(circle_at_18%_0%,rgba(14,165,233,0.08),transparent_30%),linear-gradient(180deg,rgba(255,255,255,0.76),rgba(248,252,255,0.58))] px-4 pb-12 pt-4 overscroll-contain sm:px-5 sm:pb-14 sm:pt-5">
        <section>
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-600">Cited Sources & Data</p>
          <div className="mt-4 space-y-3">
            {citations.map((source, index) => (
              <div key={source.unique_id} className="flex gap-4 rounded-[26px] border border-white/80 bg-white/88 px-4 py-4 shadow-[0_24px_60px_-42px_rgba(15,23,42,0.32)]">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sm font-semibold text-sky-700 shadow-sm">
                  {index + 1}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-6 text-slate-900">{source.name}</p>
                  <p className="mt-1 text-[11px] uppercase tracking-[0.22em] text-slate-400">{locationLabel(source.city, source.region)}</p>
                  <p className="mt-3 inline-flex rounded-full bg-sky-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-700">
                    {citationEvidenceLabel(source.verification_summary)}
                  </p>
                  {source.evidence_preview?.length ? (
                    <div className="mt-3 space-y-2">
                      {source.evidence_preview.slice(0, 2).map((claim, claimIndex) => {
                        const rawEvidence = claim.evidence_snippet || claim.verification_notes || ''
                        return (
                          <div key={`${source.unique_id}-${claim.field_name}-${claimIndex}`} className="rounded-2xl border border-white/80 bg-slate-50/90 px-3 py-3 shadow-sm">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${claimStatusTone(claim.verification_status)}`}>
                                {(claim.verification_status || 'unreviewed').replace(/_/g, ' ')}
                              </span>
                              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">{claim.field_name || 'claim'}</span>
                            </div>
                            <p className="mt-2 text-xs font-semibold text-slate-800">{claim.field_value || 'No extracted value'}</p>
                            <p className="mt-1 text-xs leading-5 text-slate-500">{sourceLabel(rawEvidence)}</p>
                            {rawEvidence.length > 0 ? (
                              <details className="mt-2 text-xs text-slate-500">
                                <summary className="cursor-pointer font-semibold text-sky-700">Show evidence excerpt</summary>
                                <p className="mt-2 whitespace-pre-wrap leading-5">{compactText(rawEvidence, 900)}</p>
                              </details>
                            ) : null}
                          </div>
                        )
                      })}
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
            {citations.length === 0 ? (
              <div className="rounded-[24px] border border-dashed border-sky-200 bg-sky-50/55 px-4 py-5 text-sm leading-6 text-slate-600">
                No citations available for the selected response yet.
              </div>
            ) : null}
          </div>
        </section>

        <section>
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-600">Response Summary</p>
          <div className="mt-4 overflow-hidden rounded-[26px] border border-white/80 bg-white/90 shadow-[0_24px_60px_-42px_rgba(15,23,42,0.32)]">
            <div className="bg-[linear-gradient(135deg,rgba(240,249,255,0.92),rgba(255,255,255,0.95))] px-4 py-4">
              <p className="text-sm font-semibold text-slate-900">{thread?.title ?? 'No thread selected'}</p>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                {contextMessage
                  ? `Showing context for the assistant response from ${new Date(contextMessage.created_at).toLocaleString()}. Click another answer to inspect its evidence.`
                  : thread
                    ? `This thread currently contains ${thread.messages.length} messages. Click an assistant answer to inspect its evidence.`
                    : 'Choose a thread from the left rail or submit a new question to see its evidence and trace context here.'}
              </p>
            </div>
            <div className="border-t border-slate-100 bg-white/95 px-4 py-3 text-sm leading-6 text-slate-500">
              {contextMessage ? compactText(contextMessage.content, 220) : 'Awaiting assistant output.'}
            </div>
          </div>
        </section>

        <section>
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-600">Tool Trace</p>
          <div className="mt-4 space-y-3">
            {contextMessage?.tool_trace.map((record) => (
              <div key={record.tool} className="flex items-start gap-3 rounded-[22px] border border-white/80 bg-white/90 px-4 py-4 shadow-[0_20px_52px_-42px_rgba(15,23,42,0.3)]">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-sm font-semibold text-teal-600">T</div>
                <div>
                  <p className="font-semibold text-slate-900">{record.tool}</p>
                  <p className="mt-1 text-sm text-slate-500">{record.count} rows or matches reported</p>
                </div>
              </div>
            )) ?? <p className="text-sm text-slate-500">No tool trace included for this thread yet.</p>}
          </div>
        </section>
      </div>
    </aside>
  )
}
