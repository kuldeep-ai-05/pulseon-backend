import { useEffect, useMemo, useState, type DragEvent } from 'react'
import AppShell from '../components/layout/AppShell'
import ExtractionPanel from '../components/upload/ExtractionPanel'
import FileProgressCard from '../components/upload/FileProgressCard'
import UploadBox from '../components/upload/UploadBox'
import { supportedFormats } from '../data/upload'
import { useAuth } from '../context/AuthContext'
import {
  ApiError,
  approveUploadRequest,
  createUploadRequest,
  getUploadApprovalQueue,
  getUploadHistory,
  getUploadStatus,
  rejectUploadRequest,
  sendUploadApprovalAssistantMessage,
  uploadFile,
  type DashboardAgentHistoryItem,
  type DashboardEmbeddedReview,
  type DashboardEvidenceSnapshot,
  type DashboardPipelineCompatibility,
  type UploadApprovalAssistantResponse,
  type UploadApprovalItem,
  type UploadHistoryItem,
  type UploadResponse,
  type UploadStatusResponse,
} from '../lib/api'

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function progressForStatus(status: string | undefined) {
  if (!status) return 0
  const normalized = status.toLowerCase()
  if (normalized.includes('success') || normalized.includes('complete') || normalized === 'uploaded') return 100
  if (normalized === 'processing') return 72
  if (normalized === 'queued') return 38
  if (normalized === 'waiting_for_approval' || normalized === 'pending_approval') return 16
  if (normalized === 'uploaded') return 28
  if (normalized === 'failed' || normalized === 'rejected') return 0
  return 12
}

function statusTone(status: string) {
  const normalized = status.toLowerCase()
  if (normalized === 'uploaded' || normalized === 'completed' || normalized === 'success') return 'bg-emerald-50 text-emerald-700'
  if (normalized === 'waiting_for_approval' || normalized === 'pending_approval' || normalized === 'queued') return 'bg-amber-50 text-amber-700'
  if (normalized === 'failed' || normalized === 'rejected') return 'bg-rose-50 text-rose-700'
  return 'bg-sky-50 text-sky-700'
}

function pipelineModeLabel(mode: string | null | undefined) {
  return mode === 'idp_documents' ? 'IDP documents' : 'Structured CSV'
}

function recommendationTone(compatibility: DashboardPipelineCompatibility | null | undefined) {
  if (!compatibility) return 'border-slate-200 bg-slate-50 text-slate-700'
  if (compatibility.recommended_action === 'upload_now') return 'border-emerald-100 bg-emerald-50 text-emerald-800'
  if (compatibility.recommended_action === 'upload_with_warnings') return 'border-amber-100 bg-amber-50 text-amber-800'
  return 'border-rose-100 bg-rose-50 text-rose-800'
}

function recommendationLabel(compatibility: DashboardPipelineCompatibility | null | undefined) {
  if (!compatibility) return 'Manual review'
  if (compatibility.recommended_action === 'upload_now') return 'Approve safely'
  if (compatibility.recommended_action === 'upload_with_warnings') return 'Approve with caution'
  return 'Fix before approval'
}

function evidenceTone(value: number) {
  if (value > 0) return 'bg-emerald-50 text-emerald-700'
  return 'bg-slate-100 text-slate-500'
}

function ReviewMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[20px] border border-white/70 bg-white/92 px-4 py-4 shadow-[0_16px_36px_-30px_rgba(15,23,42,0.22)]">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">{label}</p>
      <p className="mt-2 text-xl font-semibold tracking-tight text-slate-950">{value}</p>
    </div>
  )
}

function EvidenceMetric({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className={`rounded-[20px] border border-white/70 px-4 py-4 shadow-[0_16px_36px_-30px_rgba(15,23,42,0.22)] ${tone ?? 'bg-white/92 text-slate-700'}`}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">{label}</p>
      <p className="mt-2 text-xl font-semibold tracking-tight text-slate-950">{value}</p>
    </div>
  )
}

function ExistingEvidencePanel({ snapshot }: { snapshot: DashboardEvidenceSnapshot | null | undefined }) {
  if (!snapshot) return null

  return (
    <div className="mt-5 rounded-[22px] border border-teal-100 bg-[radial-gradient(circle_at_top,rgba(209,250,229,0.72),rgba(255,255,255,0.95)_60%)] p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-teal-700">Existing facility evidence snapshot</p>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">
            Pulsly matched facilities in this file against the already-synced Databricks evidence store. This helps the admin see whether the upload overlaps with facilities that already have verified, weak, or contradicted claims.
          </p>
        </div>
        <div className="rounded-[18px] border border-white/80 bg-white/90 px-4 py-3 text-right shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Matched facilities</p>
          <p className="mt-1 text-2xl font-semibold text-slate-950">{snapshot.matched_facility_count}</p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <EvidenceMetric label="Facilities with verified claims" value={snapshot.facilities_with_verified_claims.toString()} tone={evidenceTone(snapshot.facilities_with_verified_claims)} />
        <EvidenceMetric label="Facilities with weak claims" value={snapshot.facilities_with_weak_claims.toString()} tone={snapshot.facilities_with_weak_claims > 0 ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500'} />
        <EvidenceMetric label="Facilities with contradictions" value={snapshot.facilities_with_contradicted_claims.toString()} tone={snapshot.facilities_with_contradicted_claims > 0 ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-500'} />
        <EvidenceMetric label="Total verified claims" value={snapshot.total_verified_claims.toString()} tone={evidenceTone(snapshot.total_verified_claims)} />
      </div>

      {snapshot.sample_matches.length ? (
        <div className="mt-4 grid gap-3 xl:grid-cols-2">
          {snapshot.sample_matches.map((match) => (
            <div key={match.unique_id} className="rounded-[20px] border border-white/80 bg-white/92 px-4 py-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900">{match.name}</p>
                  <p className="mt-1 text-[11px] uppercase tracking-[0.18em] text-slate-400">
                    {[match.address_city, match.address_stateOrRegion].filter(Boolean).join(' | ') || match.unique_id.slice(0, 8)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {match.verified_claim_count > 0 ? (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-700">
                      {match.verified_claim_count} verified
                    </span>
                  ) : null}
                  {match.contradicted_claim_count > 0 ? (
                    <span className="rounded-full bg-rose-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-rose-700">
                      {match.contradicted_claim_count} contradicted
                    </span>
                  ) : null}
                  {match.weakly_supported_claim_count > 0 ? (
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-700">
                      {match.weakly_supported_claim_count} weak
                    </span>
                  ) : null}
                </div>
              </div>
              {match.top_verified_fields.length ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {match.top_verified_fields.slice(0, 5).map((field) => (
                    <span key={field} className="rounded-full bg-sky-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-sky-700">
                      {field}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-4 rounded-[20px] bg-white/92 px-4 py-3 text-sm text-slate-600 shadow-sm">
          No facilities in this upload matched already-synced Databricks evidence yet.
        </div>
      )}
    </div>
  )
}

function PulslyReviewPanel({ review }: { review: DashboardEmbeddedReview | null | undefined }) {
  if (!review) return null

  const quality = review.quality_report
  const compatibility = review.pipeline_compatibility
  const evidenceSnapshot = review.existing_evidence_snapshot
  const isDocumentProfile = quality?.profile_mode === 'document'
  const primaryIssues =
    compatibility?.blocking_issues?.length
      ? compatibility.blocking_issues
      : compatibility?.recommended_fixes?.length
        ? compatibility.recommended_fixes
        : quality?.warnings ?? []

  return (
    <div className="mt-5 rounded-[26px] border border-sky-100 bg-[radial-gradient(circle_at_top,rgba(224,242,254,0.92),rgba(255,255,255,0.95)_55%)] p-5 shadow-[0_28px_80px_-58px_rgba(14,116,144,0.4)]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-100 bg-white/92 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-700 shadow-sm">
            Pulsly review
          </div>
          <p className="mt-3 text-sm leading-7 text-slate-700 sm:text-[15px]">{review.answer}</p>
          {review.warning ? <p className="mt-2 text-xs font-medium text-amber-700">Automatic review warning: {review.warning}</p> : null}
        </div>

        <div className={`rounded-[22px] border px-4 py-3 shadow-sm ${recommendationTone(compatibility)}`}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] opacity-80">Databricks readiness</p>
          <p className="mt-1 text-2xl font-semibold">{compatibility?.readiness_score ?? '-'}/100</p>
          <p className="mt-1 text-xs font-semibold uppercase tracking-[0.16em]">{recommendationLabel(compatibility)}</p>
        </div>
      </div>

      {quality ? (
        <div className="mt-5 grid gap-3 sm:grid-cols-4">
          {isDocumentProfile ? (
            <>
              <ReviewMetric label="Document Type" value={quality.document_type || 'Document'} />
              <ReviewMetric label="File Size" value={formatFileSize(quality.file_size_bytes)} />
              <ReviewMetric label="Pipeline" value={pipelineModeLabel(quality.pipeline_mode)} />
              <ReviewMetric label="Text Preview" value={quality.text_preview ? 'Available' : 'Limited'} />
            </>
          ) : (
            <>
              <ReviewMetric label="Rows" value={quality.row_count.toString()} />
              <ReviewMetric label="Columns" value={quality.column_count.toString()} />
              <ReviewMetric label="Empty Cells" value={quality.empty_cells.toString()} />
              <ReviewMetric label="Duplicates" value={quality.duplicate_rows.toString()} />
            </>
          )}
        </div>
      ) : null}

      <div className="mt-5 grid gap-4 xl:grid-cols-[1.05fr_0.95fr]">
        <div className="rounded-[22px] border border-white/80 bg-white/92 p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Most important review notes</p>
          {primaryIssues.length > 0 ? (
            <div className="mt-3 space-y-2">
              {primaryIssues.slice(0, 3).map((issue) => (
                <div key={issue} className="rounded-2xl bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-700">
                  {issue}
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              No blocking or warning-level issues were found in this automatic Pulsly review.
            </div>
          )}

          {isDocumentProfile && quality?.text_preview ? (
            <div className="mt-4 rounded-[20px] border border-sky-100 bg-sky-50 px-4 py-3 text-sm text-sky-900">
              <p className="font-semibold">Readable preview</p>
              <p className="mt-2 leading-6">{quality.text_preview}</p>
            </div>
          ) : null}

          {quality?.top_missing_columns?.length ? (
            <div className="mt-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Top missing columns</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {quality.top_missing_columns.slice(0, 4).map((item) => (
                  <div key={item.column} className="rounded-2xl bg-sky-50 px-4 py-3 text-sm text-slate-700">
                    <div className="flex items-center justify-between gap-3">
                      <span className="truncate font-medium">{item.column}</span>
                      <span className="font-semibold">{Math.round(item.missing_ratio * 100)}%</span>
                    </div>
                    <p className="mt-1 text-xs uppercase tracking-[0.16em] text-slate-400">{item.missing_count} missing cells</p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className="rounded-[22px] border border-white/80 bg-white/92 p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Pipeline fit</p>
          {compatibility ? (
            <>
              {compatibility.critical_field_status.length ? (
                <div className="mt-3 grid gap-2">
                  {compatibility.critical_field_status
                    .filter((field) => field.importance !== 'helpful')
                    .slice(0, 5)
                    .map((field) => (
                      <div key={field.field} className="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-700">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-medium">{field.field}</span>
                          <span className={`rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${field.present ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                            {field.present ? 'Present' : 'Missing'}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-5 text-slate-500">{field.description}</p>
                      </div>
                    ))}
                </div>
              ) : (
                <div className="mt-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-700">
                  {compatibility.summary}
                </div>
              )}

              {compatibility.pipeline_cleaning_capabilities?.length ? (
                <div className="mt-4 rounded-[20px] border border-sky-100 bg-sky-50 px-4 py-3 text-sm text-sky-900">
                  <p className="font-semibold">What Databricks already handles</p>
                  <div className="mt-2 space-y-1.5">
                    {compatibility.pipeline_cleaning_capabilities.slice(0, 3).map((capability) => (
                      <p key={capability}>{capability}</p>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <div className="mt-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
              Pulsly could not determine pipeline compatibility automatically for this upload.
            </div>
          )}
        </div>
      </div>

      <ExistingEvidencePanel snapshot={evidenceSnapshot} />
    </div>
  )
}

type ApprovalAssistantMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
}

const approvalPromptIdeas = [
  'Can the current Databricks pipeline handle this file as-is?',
  'Approve this request if the file is safe to process.',
  'Reject this request and tell me what the NGO should fix first.',
]

function ApprovalAssistantPanel({
  requestId,
  disabled,
  onResolvedAction,
}: {
  requestId: string
  disabled: boolean
  onResolvedAction: (result: UploadApprovalAssistantResponse) => Promise<void>
}) {
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<ApprovalAssistantMessage[]>([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submitMessage(message: string) {
    const trimmed = message.trim()
    if (!trimmed) return

    const userMessage: ApprovalAssistantMessage = {
      id: `${Date.now()}-user`,
      role: 'user',
      content: trimmed,
    }

    const history: DashboardAgentHistoryItem[] = [
      ...messages.map((item) => ({
        role: item.role,
        content: item.content,
      })),
      { role: 'user', content: trimmed },
    ]

    setMessages((current) => [...current, userMessage])
    setInput('')
    setSending(true)
    setError(null)

    try {
      const response = await sendUploadApprovalAssistantMessage(requestId, trimmed, history)
      setMessages((current) => [
        ...current,
        {
          id: `${Date.now()}-assistant`,
          role: 'assistant',
          content: response.answer,
        },
      ])

      if (response.action.type === 'approved' || response.action.type === 'rejected') {
        await onResolvedAction(response)
      }
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'Pulsly could not review this request just now.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="pulsly-approval-panel mt-5 overflow-hidden rounded-[28px] border border-white/75 bg-[radial-gradient(circle_at_top_left,rgba(14,165,233,0.12),transparent_34%),linear-gradient(135deg,rgba(255,255,255,0.94),rgba(248,252,255,0.76))] p-4 shadow-[0_24px_70px_-52px_rgba(15,23,42,0.38)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-600">Pulsly approval co-pilot</p>
          <p className="mt-1 text-sm text-slate-600">Ask for approval guidance, risk explanation, or a guarded approve/reject action.</p>
        </div>
        <span className="rounded-full bg-slate-950 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-white shadow-sm">Databricks-guided</span>
      </div>

      {messages.length > 0 ? (
        <div className="mt-4 space-y-3">
          {messages.map((message) => (
            <div
              key={message.id}
              className={
                message.role === 'user'
                  ? 'pulsly-approval-message-user ml-auto max-w-3xl rounded-[22px] bg-gradient-to-br from-sky-100 to-cyan-50 px-4 py-3 text-sm leading-6 text-sky-950'
                  : 'pulsly-approval-message-assistant max-w-3xl rounded-[22px] border border-white/80 bg-white/92 px-4 py-3 text-sm leading-6 text-slate-700 shadow-sm'
              }
            >
              {message.content}
            </div>
          ))}
        </div>
      ) : null}

      {error ? <div className="mt-4 rounded-[18px] border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {approvalPromptIdeas.map((prompt) => (
          <button
            key={prompt}
            className="pulsly-approval-prompt rounded-full border border-white/75 bg-white/86 px-3 py-2 text-xs font-semibold text-slate-600 shadow-sm transition hover:-translate-y-0.5 hover:border-sky-200 hover:text-sky-700"
            disabled={sending || disabled}
            onClick={() => void submitMessage(prompt)}
            type="button"
          >
            {prompt}
          </button>
        ))}
      </div>

      <form
        className="pulsly-approval-composer mt-4 flex flex-col gap-3 rounded-[26px] border border-white/75 bg-white/84 p-2 shadow-sm sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault()
          void submitMessage(input)
        }}
      >
        <input
          className="min-w-0 flex-1 rounded-[22px] border border-transparent bg-transparent px-4 py-3 text-sm text-slate-700 outline-none transition focus:border-sky-200 focus:bg-white"
          disabled={sending || disabled}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Ask Pulsly to approve, reject, or explain the risk..."
          type="text"
          value={input}
        />
        <button
          className="rounded-[22px] bg-slate-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
          disabled={sending || disabled || !input.trim()}
          type="submit"
        >
          {sending ? 'Pulsly thinking...' : 'Ask Pulsly'}
        </button>
      </form>
    </div>
  )
}

function ApprovalCard({
  item,
  loading,
  onApprove,
  onReject,
  onAssistantResolved,
}: {
  item: UploadApprovalItem
  loading: boolean
  onApprove: (requestId: string) => void
  onReject: (requestId: string) => void
  onAssistantResolved: (result: UploadApprovalAssistantResponse) => Promise<void>
}) {
  return (
    <div className="relative overflow-hidden rounded-[30px] border border-white/75 bg-[radial-gradient(circle_at_0%_0%,rgba(14,165,233,0.13),transparent_34%),linear-gradient(135deg,rgba(255,255,255,0.94),rgba(248,252,255,0.74))] p-5 shadow-[0_26px_80px_-54px_rgba(15,23,42,0.42)]">
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-sky-500 via-cyan-400 to-teal-400" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xl font-semibold tracking-tight text-slate-950">{item.file_name}</p>
          <p className="mt-1 text-sm text-slate-500">
            Requested by {item.requested_by}
            {item.organization_name ? ` / ${item.organization_name}` : ''}
          </p>
          <p className="mt-3 inline-flex rounded-full bg-sky-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-700">{pipelineModeLabel(item.pipeline_mode)}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] ${statusTone(item.status)}`}>{item.status}</span>
      </div>
      <div className="mt-5 grid gap-3 text-sm text-slate-600 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/75 bg-white/82 px-4 py-3 shadow-sm">Submitted {new Date(item.submitted_at).toLocaleString()}</div>
        <div className="rounded-2xl border border-white/75 bg-white/82 px-4 py-3 shadow-sm">{item.notes || 'Waiting for admin review and approval.'}</div>
      </div>
      <PulslyReviewPanel review={item.pulsly_review} />
      <ApprovalAssistantPanel disabled={loading} onResolvedAction={onAssistantResolved} requestId={item.request_id} />
      <div className="mt-4 flex flex-wrap gap-3">
        <button
          className="rounded-2xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white shadow-[0_18px_42px_-24px_rgba(2,132,199,0.72)] transition hover:-translate-y-0.5 hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
          disabled={loading}
          onClick={() => onApprove(item.request_id)}
          type="button"
        >
          Approve
        </button>
        <button
          className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3 text-sm font-semibold text-rose-700 transition hover:-translate-y-0.5 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60"
          disabled={loading}
          onClick={() => onReject(item.request_id)}
          type="button"
        >
          Reject
        </button>
      </div>
    </div>
  )
}

function HistoryCard({ item }: { item: UploadHistoryItem }) {
  return (
    <div className="relative overflow-hidden rounded-[28px] border border-white/75 bg-[radial-gradient(circle_at_0%_0%,rgba(14,165,233,0.1),transparent_32%),linear-gradient(135deg,rgba(255,255,255,0.94),rgba(248,252,255,0.72))] p-5 shadow-[0_24px_70px_-54px_rgba(15,23,42,0.38)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-base font-semibold leading-6 text-slate-950">{item.file_name}</p>
          <p className="mt-1 text-sm text-slate-500">{item.requested_by ? `Submitted by ${item.requested_by}` : 'Workspace upload record'}</p>
          <p className="mt-3 inline-flex rounded-full bg-sky-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-700">{pipelineModeLabel(item.pipeline_mode)}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] ${statusTone(item.approval_status || item.status)}`}>
          {item.approval_status || item.status}
        </span>
      </div>
      <div className="mt-4 grid gap-3 text-sm text-slate-600 md:grid-cols-2">
        <div className="rounded-2xl border border-white/75 bg-white/82 px-4 py-3 shadow-sm">Created {new Date(item.submitted_at).toLocaleString()}</div>
        <div className="rounded-2xl border border-white/75 bg-white/82 px-4 py-3 shadow-sm">Updated {new Date(item.updated_at).toLocaleString()}</div>
      </div>
      {item.notes ? <p className="mt-4 rounded-2xl border border-white/75 bg-white/82 px-4 py-3 text-sm leading-6 text-slate-600 shadow-sm">{item.notes}</p> : null}
    </div>
  )
}

export default function DataUploadPage() {
  const { role, username, hasPermission } = useAuth()
  const canUpload = hasPermission('upload:create')
  const canApprove = hasPermission('upload:approve')
  const canViewHistory = hasPermission('upload:history:view')

  const [dragging, setDragging] = useState(false)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [upload, setUpload] = useState<UploadResponse | null>(null)
  const [status, setStatus] = useState<UploadStatusResponse | null>(null)
  const [history, setHistory] = useState<UploadHistoryItem[]>([])
  const [approvals, setApprovals] = useState<UploadApprovalItem[]>([])
  const [loading, setLoading] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [queueLoading, setQueueLoading] = useState(false)
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [historyQuery, setHistoryQuery] = useState('')
  const [historyPage, setHistoryPage] = useState(0)

  async function loadHistory() {
    if (!canViewHistory) return
    setHistoryLoading(true)

    try {
      const response = await getUploadHistory()
      setHistory(response)
    } catch {
      setHistory([])
    } finally {
      setHistoryLoading(false)
    }
  }

  async function loadApprovalQueue() {
    if (!canApprove) return
    setQueueLoading(true)

    try {
      const response = await getUploadApprovalQueue()
      setApprovals(response)
    } catch {
      setApprovals([])
    } finally {
      setQueueLoading(false)
    }
  }

  useEffect(() => {
    void loadHistory()
    void loadApprovalQueue()
  }, [canApprove, canViewHistory])

  useEffect(() => {
    if (!upload?.upload_id) return

    const currentStatus = (status?.approval_status || status?.status || upload.status).toLowerCase()
    if (!['waiting_for_approval', 'pending_approval', 'queued', 'uploaded', 'processing'].includes(currentStatus)) {
      return
    }

    const timer = window.setInterval(() => {
      void refreshStatus()
    }, 4000)

    return () => window.clearInterval(timer)
  }, [status?.approval_status, status?.status, upload?.upload_id, upload?.status])

  async function beginUpload(file: File) {
    if (!canUpload) {
      setError('Your current role does not have permission to submit upload requests.')
      return
    }

    setSelectedFile(file)
    setLoading(true)
    setError(null)
    setInfo(null)

      try {
        let uploadResponse: UploadResponse

        try {
          uploadResponse = await createUploadRequest(file)
          setInfo(
            uploadResponse.requires_approval
              ? `Your ${uploadResponse.pipeline_mode === 'idp_documents' ? 'source document' : 'data file'} has been queued and admin approval is needed before processing starts.`
              : 'Upload request submitted successfully.',
          )
        } catch (caughtError) {
          if (caughtError instanceof ApiError && [404, 405].includes(caughtError.status)) {
            uploadResponse = await uploadFile(file)
          setInfo('The approval workflow endpoint is not live yet, so this upload used the direct ingestion endpoint.')
        } else {
          throw caughtError
        }
      }

      setUpload(uploadResponse)

      if (uploadResponse.upload_id) {
        try {
          const statusResponse = await getUploadStatus(uploadResponse.upload_id)
          setStatus(statusResponse)
        } catch {
          setStatus(null)
        }
      }

      await loadHistory()
      await loadApprovalQueue()
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'Unable to upload the selected file.')
      setUpload(null)
      setStatus(null)
    } finally {
      setLoading(false)
    }
  }

  async function refreshStatus() {
    if (!upload?.upload_id) return

    setLoading(true)

    try {
      const statusResponse = await getUploadStatus(upload.upload_id)
      setStatus(statusResponse)
      await loadHistory()
      await loadApprovalQueue()
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'Unable to refresh upload status.')
    } finally {
      setLoading(false)
    }
  }

  async function handleApproval(requestId: string, action: 'approve' | 'reject') {
    setActionLoadingId(requestId)
    setError(null)

    try {
      if (action === 'approve') {
        await approveUploadRequest(requestId)
      } else {
        await rejectUploadRequest(requestId)
      }
      setInfo(action === 'approve' ? 'Upload approved and queued for processing.' : 'Upload request rejected.')
      await loadApprovalQueue()
      await loadHistory()
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : `Unable to ${action} the request.`)
    } finally {
      setActionLoadingId(null)
    }
  }

  async function handleAssistantResolution(result: UploadApprovalAssistantResponse) {
    if (result.action.type === 'approved') {
      setInfo(result.action.message ?? 'Upload approved and queued for processing.')
    } else if (result.action.type === 'rejected') {
      setInfo(result.action.message ?? 'Upload request rejected.')
    } else {
      return
    }

    setError(null)
    await loadApprovalQueue()
    await loadHistory()
  }

  function handleFiles(files: FileList | null) {
    const file = files?.[0]
    if (!file) return
    void beginUpload(file)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    handleFiles(event.dataTransfer.files)
  }

  const progress = progressForStatus(status?.approval_status ?? status?.status ?? upload?.status)
  const pendingApprovalCount = approvals.filter((item) => ['queued', 'waiting_for_approval', 'pending_approval'].includes(item.status.toLowerCase())).length
  const filteredHistory = useMemo(() => {
    const normalizedQuery = historyQuery.trim().toLowerCase()
    if (!normalizedQuery) return history

    return history.filter((item) =>
      [
        item.file_name,
        item.requested_by,
        item.pipeline_mode,
        item.status,
        item.approval_status,
        item.notes,
        item.upload_id,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery),
    )
  }, [history, historyQuery])
  const historyPageSize = 2
  const historyPageCount = Math.max(Math.ceil(filteredHistory.length / historyPageSize), 1)
  const visibleHistory = filteredHistory.slice(historyPage * historyPageSize, historyPage * historyPageSize + historyPageSize)

  const statusSummary = useMemo(
    () =>
      [
        { label: 'Role', value: role.toUpperCase() },
        { label: 'Pending Approvals', value: pendingApprovalCount.toString() },
        { label: 'History Records', value: history.length.toString() },
      ],
    [history.length, pendingApprovalCount, role],
  )

  useEffect(() => {
    setHistoryPage(0)
  }, [historyQuery, history.length])

  return (
    <AppShell>
      <section className="dark-card-scope relative overflow-hidden rounded-[38px] border border-white/75 bg-[radial-gradient(circle_at_14%_0%,rgba(14,165,233,0.16),transparent_30%),radial-gradient(circle_at_88%_8%,rgba(20,184,166,0.14),transparent_28%),linear-gradient(135deg,rgba(255,255,255,0.92),rgba(248,252,255,0.76))] p-4 shadow-[0_34px_110px_-62px_rgba(15,23,42,0.5)] backdrop-blur sm:p-6">
        <div className="pointer-events-none absolute inset-x-8 top-0 h-28 rounded-b-full bg-gradient-to-r from-sky-300/20 via-cyan-100/20 to-teal-300/20 blur-2xl" />

        <div className="relative overflow-hidden rounded-[34px] border border-white/10 bg-[radial-gradient(circle_at_12%_0%,rgba(56,189,248,0.26),transparent_34%),radial-gradient(circle_at_100%_12%,rgba(20,184,166,0.2),transparent_30%),linear-gradient(135deg,#020617,#08111f_58%,#082f49)] px-5 py-6 text-white shadow-[0_30px_90px_-52px_rgba(2,6,23,0.82)] sm:px-7 sm:py-8">
          <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-sky-300/18 blur-3xl" />
          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-4xl">
              <div className="flex flex-wrap items-center gap-3">
                <span className="rounded-full bg-emerald-300/12 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-100">{role === 'admin' ? 'Admin Review Queue' : 'NGO Upload Queue'}</span>
                <span className="rounded-full bg-sky-300/12 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-100">{username ?? 'Workspace user'}</span>
                <span className="rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-200">Approval workflow ready</span>
              </div>
              <h1 className="mt-5 text-4xl font-semibold tracking-tight text-white sm:text-5xl">
                {canApprove && !canUpload ? 'Data Approval Center' : 'Secure Data Intake'}
              </h1>
              <p className="mt-4 max-w-3xl text-base leading-7 text-slate-300 sm:text-lg sm:leading-8">
                Submit structured CSVs or raw evidence documents, gate them through admin review, and route each file into the correct Databricks ETL or IDP pipeline with full status visibility.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3 lg:w-[520px]">
              {statusSummary.map((item) => (
                <div key={item.label} className="rounded-[24px] border border-white/10 bg-white/10 px-4 py-4 shadow-sm backdrop-blur-xl">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-sky-100/75">{item.label}</p>
                  <p className="mt-3 text-2xl font-semibold tracking-tight text-white">{item.value}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {error ? <div className="mt-8 rounded-[24px] border border-rose-100 bg-rose-50 px-5 py-4 text-sm text-rose-700">{error}</div> : null}
        {info ? <div className="mt-4 rounded-[24px] border border-sky-100 bg-sky-50 px-5 py-4 text-sm text-sky-700">{info}</div> : null}

        {canApprove ? (
          <div className="relative mt-6 overflow-hidden rounded-[34px] border border-white/75 bg-white/72 p-5 shadow-[0_28px_90px_-62px_rgba(15,23,42,0.42)] backdrop-blur-xl">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[28px] bg-slate-950 px-5 py-5 text-white shadow-[0_24px_70px_-50px_rgba(2,6,23,0.76)]">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-200">Admin cockpit</p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight text-white">Approval Queue</h2>
                <p className="mt-2 text-sm text-slate-300">Approve queued CSV and source-document uploads before Databricks ingestion begins.</p>
              </div>
              <button className="rounded-2xl border border-white/10 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/16" onClick={() => void loadApprovalQueue()} type="button">
                {queueLoading ? 'Refreshing...' : 'Refresh Queue'}
              </button>
            </div>
            <div className="mt-5 grid gap-4">
              {queueLoading ? <div className="shimmer h-36 rounded-[24px]" /> : null}
              {!queueLoading && approvals.length === 0 ? <div className="rounded-[24px] bg-white px-5 py-6 text-sm text-slate-500">No pending approvals right now.</div> : null}
              {approvals.map((item) => (
                <ApprovalCard
                  key={item.request_id}
                  item={item}
                  loading={actionLoadingId === item.request_id}
                  onApprove={(requestId) => void handleApproval(requestId, 'approve')}
                  onReject={(requestId) => void handleApproval(requestId, 'reject')}
                  onAssistantResolved={handleAssistantResolution}
                />
              ))}
            </div>
          </div>
        ) : null}

        {canUpload ? (
          <div className="mt-6 grid gap-6 xl:grid-cols-[1.18fr_0.82fr]">
            <div className="space-y-6">
              <UploadBox
                dragging={dragging}
                onDragEnter={(event) => {
                  event.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={(event) => {
                  event.preventDefault()
                  setDragging(false)
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={handleDrop}
                onSelect={handleFiles}
              />

              {selectedFile && upload ? (
                <FileProgressCard
                  fileName={upload.file_name}
                  fileSizeLabel={formatFileSize(selectedFile.size)}
                  notes={status?.approval_note ?? status?.notes ?? upload.message}
                  progress={progress}
                  status={status?.approval_status ?? status?.status ?? upload.status}
                />
              ) : null}

              <div className="grid items-stretch gap-4 md:grid-cols-2">
                <div className="flex min-h-[218px] flex-col overflow-hidden rounded-[28px] border border-white/75 bg-white/72 px-5 py-4 shadow-[0_22px_70px_-54px_rgba(15,23,42,0.36)] backdrop-blur-xl">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-600">Supported Formats</p>
                    <span className="rounded-full bg-sky-50 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-sky-700">{supportedFormats.length} types</span>
                  </div>
                  <div className="relative mt-5 flex min-h-0 flex-1 items-center overflow-hidden rounded-[24px] border border-white/80 bg-[radial-gradient(circle_at_10%_0%,rgba(14,165,233,0.14),transparent_32%),linear-gradient(135deg,rgba(255,255,255,0.88),rgba(248,252,255,0.62))] shadow-sm">
                    <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-white/95 to-transparent" />
                    <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-white/95 to-transparent" />
                    <div className="upload-format-track flex w-max items-center gap-4 px-4 py-5">
                      {[...supportedFormats, ...supportedFormats].map((format, index) => (
                        <span
                          key={`${format}-${index}`}
                          className="rounded-[22px] border border-white/80 bg-white/90 px-6 py-4 text-2xl font-semibold tracking-tight text-slate-950 shadow-[0_18px_44px_-34px_rgba(15,23,42,0.45)]"
                        >
                          {format}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex min-h-[218px] flex-col rounded-[28px] border border-white/75 bg-white/72 px-5 py-4 shadow-[0_22px_70px_-54px_rgba(15,23,42,0.36)] backdrop-blur-xl">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-600">Approval Workflow</p>
                  <div className="mt-3 grid flex-1 content-between gap-2">
                    {['Submit file', 'Admin review', 'Databricks run'].map((step, index) => (
                      <div key={step} className="flex items-center gap-3 rounded-2xl bg-white/78 px-3 py-2.5 text-sm text-slate-600 shadow-sm">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-950 text-[10px] font-semibold text-white">{index + 1}</span>
                        {step}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <ExtractionPanel
              loading={loading}
              onRefresh={() => void refreshStatus()}
              onReset={() => {
                setSelectedFile(null)
                setUpload(null)
                setStatus(null)
                setError(null)
                setInfo(null)
              }}
              status={status}
              upload={upload}
            />
          </div>
        ) : null}

        {canViewHistory ? (
          <div className="relative mt-6 overflow-hidden rounded-[34px] border border-white/75 bg-white/72 p-5 shadow-[0_28px_90px_-62px_rgba(15,23,42,0.42)] backdrop-blur-xl">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-600">Audit trail</p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">Upload History</h2>
                <p className="mt-2 text-sm text-slate-500">Track failed, queued, waiting-for-approval, and uploaded records in one place.</p>
              </div>
              <div className="flex w-full flex-col gap-3 sm:w-auto sm:min-w-[420px]">
                <div className="flex rounded-[24px] border border-white/75 bg-white/86 p-2 shadow-sm">
                  <input
                    className="min-w-0 flex-1 bg-transparent px-4 py-2.5 text-sm text-slate-700 outline-none placeholder:text-slate-400"
                    onChange={(event) => setHistoryQuery(event.target.value)}
                    placeholder="Search uploads by filename, status, user, run note..."
                    type="search"
                    value={historyQuery}
                  />
                  <button className="rounded-2xl bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-700" onClick={() => void loadHistory()} type="button">
                    {historyLoading ? 'Refreshing...' : 'Refresh'}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
                  <span>
                    Showing {visibleHistory.length} of {filteredHistory.length} matching uploads
                  </span>
                  <span>
                    Page {Math.min(historyPage + 1, historyPageCount)} / {historyPageCount}
                  </span>
                </div>
              </div>
            </div>
            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              {historyLoading ? <div className="shimmer h-36 rounded-[24px]" /> : null}
              {!historyLoading && history.length === 0 ? <div className="rounded-[24px] bg-white px-5 py-6 text-sm text-slate-500">No upload history available yet.</div> : null}
              {!historyLoading && history.length > 0 && filteredHistory.length === 0 ? (
                <div className="rounded-[24px] bg-white px-5 py-6 text-sm text-slate-500">No uploads match your search.</div>
              ) : null}
              {visibleHistory.map((item) => (
                <HistoryCard key={`${item.upload_id}-${item.updated_at}`} item={item} />
              ))}
            </div>
            {filteredHistory.length > historyPageSize ? (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <button
                  className="rounded-2xl border border-white/75 bg-white/86 px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:-translate-y-0.5 hover:border-sky-200 hover:text-sky-700 disabled:cursor-not-allowed disabled:opacity-45"
                  disabled={historyPage === 0}
                  onClick={() => setHistoryPage((current) => Math.max(current - 1, 0))}
                  type="button"
                >
                  Previous uploads
                </button>
                <div className="flex items-center gap-2">
                  {Array.from({ length: historyPageCount }).map((_, index) => (
                    <button
                      key={index}
                      aria-label={`Show upload history page ${index + 1}`}
                      className={`h-2.5 rounded-full transition ${index === historyPage ? 'w-8 bg-sky-500' : 'w-2.5 bg-slate-300 hover:bg-sky-200'}`}
                      onClick={() => setHistoryPage(index)}
                      type="button"
                    />
                  ))}
                </div>
                <button
                  className="rounded-2xl border border-white/75 bg-white/86 px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:-translate-y-0.5 hover:border-sky-200 hover:text-sky-700 disabled:cursor-not-allowed disabled:opacity-45"
                  disabled={historyPage >= historyPageCount - 1}
                  onClick={() => setHistoryPage((current) => Math.min(current + 1, historyPageCount - 1))}
                  type="button"
                >
                  Next uploads
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>
    </AppShell>
  )
}
