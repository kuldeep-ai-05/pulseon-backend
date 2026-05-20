import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  sendDashboardAgentMessage,
  type DashboardAgentAction,
  type DashboardAgentHistoryItem,
  type DashboardPipelineCompatibility,
  type DashboardAgentQualityReport,
  type InsightToolTrace,
  type PulslyWorkflowTrace,
} from '../../lib/api'

type AgentMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  action?: DashboardAgentAction
  qualityReport?: DashboardAgentQualityReport | null
  compatibility?: DashboardPipelineCompatibility | null
  toolTrace?: InsightToolTrace[]
  workflow?: PulslyWorkflowTrace | null
}

const suggestedPrompts = [
  'Review the quality of this CSV before I upload it.',
  'Summarize the biggest dashboard data quality risks today.',
  'If the attached file looks clean enough, queue it for admin approval.',
]

function PlusIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function SparkIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" fill="currentColor" />
    </svg>
  )
}

function ArrowIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="m9 5 7 7-7 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function PromptIndicators({
  activeIndex,
  className = '',
  onSelect,
}: {
  activeIndex: number
  className?: string
  onSelect: (index: number) => void
}) {
  return (
    <div className={`h-5 items-center gap-2 ${className}`}>
      {suggestedPrompts.map((prompt, index) => {
        const isActive = index === activeIndex

        return (
          <button
            key={prompt}
            aria-label={`Suggestion ${index + 1}`}
            aria-pressed={isActive}
            className="flex h-5 shrink-0 appearance-none items-center justify-center rounded-full border-0 bg-transparent p-0 leading-none transition-opacity hover:opacity-85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
            onClick={() => onSelect(index)}
            type="button"
          >
            <span
              className={`block h-2.5 rounded-full transition-all duration-300 ${isActive ? 'w-8 bg-sky-500' : 'w-2.5 bg-slate-300'}`}
            />
          </button>
        )
      })}
    </div>
  )
}

function TypingPulse() {
  return (
    <div className="inline-flex items-center gap-1">
      <span className="h-2 w-2 animate-pulse rounded-full bg-sky-500 [animation-delay:-0.2s]" />
      <span className="h-2 w-2 animate-pulse rounded-full bg-sky-500 [animation-delay:-0.1s]" />
      <span className="h-2 w-2 animate-pulse rounded-full bg-sky-500" />
    </div>
  )
}

function ToolTracePills({ toolTrace }: { toolTrace?: InsightToolTrace[] }) {
  if (!toolTrace?.length) return null

  return (
    <div className="mt-5 flex flex-wrap gap-2">
      {toolTrace.map((item) => (
        <span key={`${item.tool}-${item.count}-${item.warning ?? ''}`} className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-600 shadow-sm">
          {item.tool}
          {item.warning ? ' !' : ''}
        </span>
      ))}
    </div>
  )
}

function formatWorkflowLabel(value: string) {
  return String(value || '').replace(/_/g, ' ')
}

function WorkflowTracePanel({ workflow }: { workflow?: PulslyWorkflowTrace | null }) {
  if (!workflow) return null

  const confidence = Math.round((workflow.confidence ?? 0) * 100)
  const visibleGates = workflow.policy_gates?.slice(0, 3) ?? []

  return (
    <div className="pulsly-workflow-panel mt-5 rounded-[24px] border border-sky-100 bg-sky-50/50 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-sky-600">Pulsly workflow</p>
          <p className="mt-2 text-base font-semibold text-slate-950">{formatWorkflowLabel(workflow.route)}</p>
          {workflow.goal_summary ? <p className="mt-1 text-sm leading-6 text-slate-600">{workflow.goal_summary}</p> : null}
        </div>
        <div className="pulsly-workflow-confidence rounded-2xl bg-white/82 px-4 py-3 text-right shadow-sm">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">Confidence</p>
          <p className="mt-1 text-xl font-semibold text-slate-950">{confidence}%</p>
        </div>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {visibleGates.map((gate) => (
          <div key={gate.name} className="pulsly-workflow-gate rounded-2xl bg-white/76 px-3 py-3 shadow-sm">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">{formatWorkflowLabel(gate.name)}</p>
            <p className={`mt-1 text-xs font-semibold uppercase tracking-[0.14em] ${gate.status === 'blocked' ? 'text-rose-600' : gate.status === 'passed' ? 'text-emerald-600' : 'text-slate-500'}`}>
              {formatWorkflowLabel(gate.status)}
            </p>
          </div>
        ))}
      </div>
      <p className="pulsly-workflow-next mt-4 rounded-2xl bg-white/64 px-3 py-3 text-sm leading-6 text-slate-600">
        <span className="font-semibold text-slate-900">Next:</span> {workflow.next_action}
      </p>
    </div>
  )
}

function QualityReportPanel({ report }: { report: DashboardAgentQualityReport }) {
  if (report.profile_mode === 'document') {
    const domainScore = report.document_domain_score ?? 0
    const domainStatus = (report.document_domain_status ?? 'unknown').replace(/_/g, ' ')
    const domainTone =
      report.document_domain_status === 'strong_match'
        ? 'border-emerald-100 bg-emerald-50 text-emerald-900'
        : report.document_domain_status === 'partial_match' || report.document_domain_status === 'unverified'
          ? 'border-amber-100 bg-amber-50 text-amber-900'
          : 'border-rose-100 bg-rose-50 text-rose-900'

    return (
      <div className="mt-5 rounded-[24px] border border-slate-100 bg-sky-50/50 p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <MetricTile label="Document" value={report.document_type || 'Source'} />
          <MetricTile label="Size" value={`${Math.max(1, Math.round((report.file_size_bytes || 0) / 1024))} KB`} />
          <MetricTile label="Domain Fit" value={`${domainScore}/100`} />
        </div>

        <div className={`mt-4 rounded-[20px] border px-4 py-3 text-sm ${domainTone}`}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] opacity-80">Document relevance gate</p>
          <p className="mt-2 text-base font-semibold capitalize">{domainStatus}</p>
          <p className="mt-1 leading-6">
            {report.document_validation_summary || 'Pulsly checks whether the source contains healthcare facility evidence before recommending IDP processing.'}
          </p>
        </div>

        {report.document_domain_terms?.length ? (
          <div className="mt-4 rounded-[20px] border border-emerald-100 bg-white/80 px-4 py-3 text-sm text-slate-700">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-700">Healthcare signals found</p>
            <p className="mt-2 leading-6">{report.document_domain_terms.slice(0, 10).join(', ')}</p>
          </div>
        ) : null}

        {report.document_off_domain_terms?.length ? (
          <div className="mt-4 rounded-[20px] border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <p className="font-semibold">Off-domain signals</p>
            <p className="mt-2 leading-6">{report.document_off_domain_terms.slice(0, 10).join(', ')}</p>
          </div>
        ) : null}

        {report.text_preview ? (
          <div className="pulsly-extract-preview mt-4 rounded-[20px] border border-slate-100 bg-white/80 px-4 py-3 text-sm text-slate-700">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Readable extract preview</p>
            <p className="mt-2 line-clamp-4 leading-6">{report.text_preview}</p>
          </div>
        ) : null}

        {report.warnings.length > 0 ? (
          <div className="mt-4 rounded-[20px] border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <p className="font-semibold">Quality flags</p>
            <div className="mt-2 space-y-1">
              {report.warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <div className="mt-5 rounded-[24px] border border-slate-100 bg-sky-50/50 p-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <MetricTile label="Rows" value={report.row_count.toString()} />
        <MetricTile label="Columns" value={report.column_count.toString()} />
        <MetricTile label="Empty Cells" value={report.empty_cells.toString()} />
        <MetricTile label="Duplicates" value={report.duplicate_rows.toString()} />
      </div>

      {report.warnings.length > 0 ? (
        <div className="mt-4 rounded-[20px] border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <p className="font-semibold">Quality flags</p>
          <div className="mt-2 space-y-1">
            {report.warnings.map((warning) => (
              <p key={warning}>{warning}</p>
            ))}
          </div>
        </div>
      ) : null}

      {report.top_missing_columns.length > 0 ? (
        <div className="mt-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Columns with the most missing values</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {report.top_missing_columns.slice(0, 4).map((item) => (
              <div key={item.column} className="rounded-2xl bg-white px-4 py-3 text-sm text-slate-700 shadow-sm">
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
  )
}

function CompatibilityPanel({
  compatibility,
  onQueueForApproval,
}: {
  compatibility: DashboardPipelineCompatibility
  onQueueForApproval?: () => void
}) {
  const tone =
    compatibility.recommended_action === 'upload_now'
      ? 'border-emerald-100 bg-emerald-50 text-emerald-900'
      : compatibility.recommended_action === 'upload_with_warnings'
        ? 'border-amber-100 bg-amber-50 text-amber-900'
        : 'border-rose-100 bg-rose-50 text-rose-900'

  const recommendationLabel =
    compatibility.recommended_action === 'upload_now'
      ? 'Ready to upload'
      : compatibility.recommended_action === 'upload_with_warnings'
        ? 'Upload with caution'
        : 'Fix before upload'
  const canQueue = Boolean(onQueueForApproval && compatibility.recommended_action !== 'fix_before_upload')

  return (
    <div className="pulsly-compatibility-panel mt-5 rounded-[24px] border border-slate-100 bg-white/92 p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Databricks pipeline readiness</p>
          <p className="mt-2 text-base font-semibold text-slate-950">{compatibility.summary}</p>
        </div>
        <div className={`rounded-2xl border px-4 py-3 ${tone}`}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] opacity-80">Readiness Score</p>
          <p className="mt-1 text-2xl font-semibold">{compatibility.readiness_score}/100</p>
          <p className="mt-1 text-xs font-semibold uppercase tracking-[0.16em]">{recommendationLabel}</p>
        </div>
      </div>

      {canQueue ? (
        <div className="pulsly-queue-cta mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-sky-100 bg-sky-50 px-4 py-3">
          <p className="text-sm leading-6 text-sky-900">
            Review is complete. No processing starts until you explicitly queue this attachment.
          </p>
          <button
            className="rounded-full bg-sky-700 px-4 py-2 text-sm font-semibold text-white shadow-[0_16px_36px_-22px_rgba(3,105,161,0.78)] transition hover:bg-sky-600"
            onClick={onQueueForApproval}
            type="button"
          >
            Queue for approval
          </button>
        </div>
      ) : null}

      {compatibility.blocking_issues.length > 0 ? (
        <div className="mt-4 rounded-[20px] border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <p className="font-semibold">Blocking issues</p>
          <div className="mt-2 space-y-1">
            {compatibility.blocking_issues.map((issue) => (
              <p key={issue}>{issue}</p>
            ))}
          </div>
        </div>
      ) : null}

      {compatibility.recommended_fixes.length > 0 ? (
        <div className="mt-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Recommended fixes</p>
          <div className="mt-3 grid gap-2">
            {compatibility.recommended_fixes.slice(0, 4).map((fix) => (
              <div key={fix} className="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-700">
                {fix}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="mt-4 grid gap-4 lg:grid-cols-[0.95fr_1.05fr]">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Critical field coverage</p>
          <div className="mt-3 grid gap-2">
            {compatibility.critical_field_status
              .filter((field) => field.importance !== 'helpful')
              .slice(0, 6)
              .map((field) => (
                <div key={field.field} className="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-700">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-medium">{field.field}</span>
                    <span className={`rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${field.present ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                      {field.present ? 'Present' : 'Missing'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-slate-500">{field.description}</p>
                  {field.missing_ratio != null ? <p className="mt-1 text-xs font-medium text-slate-500">{Math.round(field.missing_ratio * 100)}% empty</p> : null}
                </div>
              ))}
          </div>
        </div>

        <div>
          <p className="pulsly-capability-heading text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">What the pipeline already handles</p>
          <div className="mt-3 grid gap-2">
            {compatibility.pipeline_cleaning_capabilities.slice(0, 5).map((capability) => (
              <div key={capability} className="pulsly-capability-tile rounded-2xl bg-sky-50 px-4 py-3 text-sm text-sky-900">
                {capability}
              </div>
            ))}
          </div>

          {compatibility.extra_columns.length > 0 ? (
            <div className="mt-4 rounded-[20px] border border-slate-100 bg-slate-50 px-4 py-3 text-sm text-slate-700">
              <p className="font-semibold">Extra columns</p>
              <p className="mt-2 leading-6">
                These columns are outside the main Pulseon contract and usually will not block ingest: {compatibility.extra_columns.join(', ')}.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[20px] bg-white px-4 py-4 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">{label}</p>
      <p className="mt-2 text-xl font-semibold text-slate-950">{value}</p>
    </div>
  )
}

function ActionPanel({ action }: { action: DashboardAgentAction }) {
  const navigate = useNavigate()

  if (!action || action.type === 'none') return null

  return (
    <div className="pulsly-action-panel mt-5 rounded-[22px] border border-sky-100 bg-sky-50 px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-sky-900">{action.type === 'queued_upload_request' ? 'Queued for admin review' : 'Processing started'}</p>
          <p className="mt-1 text-sm text-sky-700">{action.message ?? 'The requested upload action has been triggered.'}</p>
          {action.upload_id ? <p className="mt-2 text-xs font-semibold uppercase tracking-[0.16em] text-sky-700">Upload ID {action.upload_id}</p> : null}
        </div>
        {action.route ? (
          <button className="rounded-2xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-500" onClick={() => navigate(action.route as string)} type="button">
            Open Upload Queue
          </button>
        ) : null}
      </div>
    </div>
  )
}

function BrandBadge() {
  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-sky-100 bg-white/88 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-700 shadow-sm">
      <SparkIcon />
      Pulsly with Databricks
    </div>
  )
}

function SelectedFileBadge({ file, onRemove }: { file: File; onRemove: () => void }) {
  return (
    <div className="pulsly-file-badge mt-5 inline-flex max-w-full items-center gap-3 rounded-full border border-sky-100 bg-sky-50 px-4 py-2 text-sm text-sky-800 shadow-sm">
      <span className="pulsly-file-badge-name max-w-[22rem] truncate font-semibold">{file.name}</span>
      <span className="pulsly-file-badge-status text-sky-600">attached</span>
      <button className="pulsly-file-badge-remove font-semibold text-rose-600 transition hover:text-rose-700" onClick={onRemove} type="button">
        Remove
      </button>
    </div>
  )
}

function EmptyStateCopy({ selectedFile, onRemoveFile }: { selectedFile: File | null; onRemoveFile: () => void }) {
  return (
    <div className="mx-auto flex h-full max-w-xl flex-col justify-center text-center lg:mx-0 lg:text-left">
      <BrandBadge />
      <h2 className="mt-6 max-w-[12ch] text-4xl font-semibold leading-[0.95] tracking-[-0.04em] text-slate-950 sm:text-5xl">
        Pulsly command desk
      </h2>
      <p className="mx-auto mt-5 max-w-md text-base leading-8 text-slate-600 lg:mx-0">
        Review data quality, validate evidence files, and prepare upload approvals from one grounded workspace.
      </p>
      <div className="mt-7 grid gap-2 text-left text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-500 sm:grid-cols-3 lg:max-w-md">
        <span className="rounded-[18px] border border-white/70 bg-white/78 px-4 py-3 shadow-sm backdrop-blur">Ask naturally</span>
        <span className="rounded-[18px] border border-white/70 bg-white/78 px-4 py-3 shadow-sm backdrop-blur">Attach evidence</span>
        <span className="rounded-[18px] border border-white/70 bg-white/78 px-4 py-3 shadow-sm backdrop-blur">Queue review</span>
      </div>
      {selectedFile ? <SelectedFileBadge file={selectedFile} onRemove={onRemoveFile} /> : null}
    </div>
  )
}

function MessageCard({ children, tone }: { children: ReactNode; tone: 'user' | 'assistant' }) {
  if (tone === 'user') {
    return <div className="ml-auto max-w-full rounded-[28px] bg-sky-100 px-5 py-4 text-sm leading-7 text-sky-950 shadow-[0_20px_40px_-30px_rgba(14,116,144,0.45)] sm:max-w-2xl sm:text-base sm:leading-8">{children}</div>
  }

  return <div className="max-w-full rounded-[28px] border border-slate-100 bg-white p-5 shadow-[0_20px_60px_-42px_rgba(15,23,42,0.28)] sm:max-w-3xl">{children}</div>
}

function Composer({
  input,
  sending,
  menuOpen,
  menuPlacement = 'down',
  onInputChange,
  onToggleMenu,
  onSubmit,
  onAttachFile,
  onOpenUploadPage,
}: {
  input: string
  sending: boolean
  menuOpen: boolean
  menuPlacement?: 'up' | 'down'
  onInputChange: (value: string) => void
  onToggleMenu: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onAttachFile: () => void
  onOpenUploadPage: () => void
}) {
  const menuPosition = menuPlacement === 'up' ? 'bottom-[calc(100%+0.7rem)]' : 'top-[calc(100%+0.7rem)]'

  return (
    <div className="relative z-40 mx-auto w-full max-w-4xl overflow-visible">
      <form className="relative z-10 flex flex-col gap-3 rounded-[34px] border border-slate-200 bg-white/92 px-4 py-4 shadow-[0_20px_40px_-32px_rgba(15,23,42,0.24)] backdrop-blur sm:flex-row sm:items-center sm:px-5 sm:py-3" onSubmit={onSubmit}>
        <div className="relative">
          <button
            aria-label="Agent actions"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 transition hover:border-sky-200 hover:bg-sky-50 hover:text-sky-700"
            onClick={(event) => {
              event.preventDefault()
              onToggleMenu()
            }}
            type="button"
          >
            <PlusIcon />
          </button>
          {menuOpen ? (
            <div className={`absolute left-0 ${menuPosition} z-50 w-60 overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-[0_24px_70px_-46px_rgba(15,23,42,0.35)]`}>
              <button className="block w-full px-4 py-3 text-left text-sm font-semibold text-slate-700 transition hover:bg-slate-50" onClick={onAttachFile} type="button">
                Attach file
              </button>
              <button className="block w-full border-t border-slate-100 px-4 py-3 text-left text-sm font-semibold text-slate-700 transition hover:bg-slate-50" onClick={onOpenUploadPage} type="button">
                Open Upload Page
              </button>
            </div>
          ) : null}
        </div>

        <input
          className="w-full min-w-0 bg-transparent text-slate-700 outline-none placeholder:text-slate-400"
          onChange={(event) => onInputChange(event.target.value)}
          placeholder="Ask Pulsly about quality, evidence, or upload readiness..."
          type="text"
          value={input}
        />

        <button
          className="flex h-11 items-center justify-center rounded-full bg-sky-600 px-5 text-sm font-semibold text-white shadow-[0_16px_36px_-20px_rgba(2,132,199,0.75)] transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-60"
          disabled={sending || !input.trim()}
          type="submit"
        >
          Ask Pulsly
        </button>
      </form>
    </div>
  )
}

export default function DashboardAgentCard() {
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)

  const [messages, setMessages] = useState<AgentMessage[]>([])
  const [input, setInput] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [activePromptIndex, setActivePromptIndex] = useState(0)
  const [hasScrollableTranscript, setHasScrollableTranscript] = useState(false)

  const history = useMemo<DashboardAgentHistoryItem[]>(
    () => messages.map((message) => ({ role: message.role, content: message.content })),
    [messages],
  )

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node
      if (menuRef.current && !menuRef.current.contains(target)) {
        setMenuOpen(false)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [])

  useEffect(() => {
    if (suggestedPrompts.length <= 1) return

    const timer = window.setInterval(() => {
      setActivePromptIndex((current) => (current + 1) % suggestedPrompts.length)
    }, 3200)

    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const container = scrollRef.current
    if (!container) return

    const syncScrollableState = () => {
      setHasScrollableTranscript(container.scrollHeight > container.clientHeight + 8)
    }

    syncScrollableState()

    const resizeObserver = new ResizeObserver(() => {
      syncScrollableState()
    })

    resizeObserver.observe(container)
    Array.from(container.children).forEach((child) => resizeObserver.observe(child))

    return () => {
      resizeObserver.disconnect()
    }
  }, [messages, sending])

  useEffect(() => {
    const container = scrollRef.current
    if (!container || !hasScrollableTranscript) return
    window.requestAnimationFrame(() => {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' })
    })
  }, [hasScrollableTranscript, messages, sending])

  function attachFile(file: File | null) {
    if (!file) return
    setSelectedFile(file)
    setMenuOpen(false)
    setError(null)
  }

  async function submitMessage(messageText?: string) {
    const trimmed = (messageText ?? input).trim()
    if (!trimmed || sending) return

    const userMessage: AgentMessage = {
      id: window.crypto.randomUUID(),
      role: 'user',
      content: trimmed,
    }

    setMessages((current) => [...current, userMessage])
    setInput('')
    setSending(true)
    setError(null)
    setMenuOpen(false)

    try {
      const response = await sendDashboardAgentMessage(trimmed, history, selectedFile)
      const assistantMessage: AgentMessage = {
        id: window.crypto.randomUUID(),
        role: 'assistant',
        content: response.answer,
        action: response.action,
        qualityReport: response.quality_report,
        compatibility: response.pipeline_compatibility,
        toolTrace: response.tool_trace,
        workflow: response.workflow,
      }

      setMessages((current) => [...current, assistantMessage])

      if (response.action?.type !== 'none') {
        setSelectedFile(null)
      }
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'Unable to reach Pulsly Agent right now.')
    } finally {
      setSending(false)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void submitMessage()
  }

  const activePrompt = suggestedPrompts[activePromptIndex]

  return (
    <section className={`liquid-glass relative z-20 flex flex-col overflow-visible rounded-[34px] ${messages.length === 0 ? 'min-h-[360px]' : 'h-[680px]'}`}>
      <input
        ref={fileInputRef}
        accept=".csv,text/csv,.txt,text/plain,.md,text/markdown,.html,text/html,.htm,application/pdf,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="hidden"
        onChange={(event) => attachFile(event.target.files?.[0] ?? null)}
        type="file"
      />

      {messages.length === 0 ? (
        <div className="grid min-h-0 flex-1 gap-6 px-6 py-6 sm:px-8 lg:grid-cols-[0.72fr_1.28fr] lg:items-stretch">
          <EmptyStateCopy onRemoveFile={() => setSelectedFile(null)} selectedFile={selectedFile} />

          <div className="relative flex min-h-[300px] flex-col justify-between overflow-visible rounded-[34px] border border-white/70 bg-white/46 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.78),0_28px_80px_-54px_rgba(15,23,42,0.38)] backdrop-blur-xl sm:p-6">
            <div ref={menuRef} className="relative z-30 overflow-visible">
              <Composer
                input={input}
                menuOpen={menuOpen}
                menuPlacement="down"
                onAttachFile={() => fileInputRef.current?.click()}
                onInputChange={setInput}
                onOpenUploadPage={() => navigate('/data-upload')}
                onSubmit={handleSubmit}
                onToggleMenu={() => setMenuOpen((current) => !current)}
                sending={sending}
              />
            </div>

            <div className="relative z-10 mt-6 grid gap-5">
              <div>
                <div className="flex items-center justify-between gap-4">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-slate-500">Suggested prompt</p>
                  <PromptIndicators activeIndex={activePromptIndex} className="hidden sm:flex" onSelect={setActivePromptIndex} />
                </div>
                <button
                  className="mt-3 flex w-full items-center justify-between gap-5 rounded-[28px] border border-white/70 bg-white/82 px-6 py-5 text-left shadow-sm transition hover:border-sky-200 hover:bg-sky-50"
                  onClick={() => void submitMessage(activePrompt)}
                  type="button"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Try asking this</p>
                    <p className="mt-2 text-base leading-7 text-slate-600 transition duration-300">{activePrompt}</p>
                  </div>
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700">
                    <ArrowIcon />
                  </span>
                </button>
                <PromptIndicators activeIndex={activePromptIndex} className="mt-4 flex justify-center sm:hidden" onSelect={setActivePromptIndex} />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                {['Dashboard QA', 'Evidence intake', 'Approval handoff'].map((item) => (
                  <div key={item} className="rounded-[22px] border border-white/70 bg-white/64 px-5 py-4 shadow-sm backdrop-blur">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-sky-600">Ready</p>
                    <p className="mt-2 text-sm font-semibold text-slate-900">{item}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="border-b border-white/60 bg-white/30 px-6 py-5 backdrop-blur-xl sm:px-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <BrandBadge />
                <h3 className="mt-4 text-3xl font-semibold tracking-tight text-slate-950">Pulsly Agent</h3>
                <p className="mt-2 text-sm leading-7 text-slate-600">Natural-language data quality review and upload orchestration, grounded by your live workspace data.</p>
                {selectedFile ? <SelectedFileBadge file={selectedFile} onRemove={() => setSelectedFile(null)} /> : null}
              </div>
              <div className="rounded-full bg-slate-950 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-white">
                Dashboard runtime
              </div>
            </div>
          </div>

          <div
            ref={scrollRef}
            className={`min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-6 sm:px-8 ${
              hasScrollableTranscript ? 'overscroll-contain' : 'overscroll-auto'
            }`}
          >
            {messages.map((message) =>
              message.role === 'user' ? (
                <MessageCard key={message.id} tone="user">
                  {message.content}
                </MessageCard>
              ) : (
                <MessageCard key={message.id} tone="assistant">
                  <div className="flex items-start gap-4">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-600 text-sm font-semibold text-white shadow-sm">P</div>
                    <div>
                      <p className="text-2xl font-semibold tracking-tight text-slate-950">Pulsly Agent</p>
                      <p className="mt-4 whitespace-pre-wrap leading-7 text-slate-600 sm:leading-8">{message.content}</p>
                      <WorkflowTracePanel workflow={message.workflow} />
                      {message.compatibility ? (
                        <CompatibilityPanel
                          compatibility={message.compatibility}
                          onQueueForApproval={
                            selectedFile && message.qualityReport?.file_name === selectedFile.name
                              ? () => void submitMessage('queue this for approval')
                              : undefined
                          }
                        />
                      ) : null}
                      {message.qualityReport ? <QualityReportPanel report={message.qualityReport} /> : null}
                      {message.action ? <ActionPanel action={message.action} /> : null}
                      <ToolTracePills toolTrace={message.toolTrace} />
                    </div>
                  </div>
                </MessageCard>
              ),
            )}

            {sending ? (
              <div className="max-w-xl rounded-[22px] bg-slate-50 px-4 py-3 text-sm font-medium text-slate-500 shadow-sm">
                <TypingPulse />
                <span className="ml-3">Pulsly Agent is reasoning through your request...</span>
              </div>
            ) : null}
          </div>

          <div className="relative z-40 overflow-visible border-t border-white/60 bg-white/50 px-6 py-5 backdrop-blur-xl sm:px-8">
            {error ? <div className="mb-4 rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}
            <div ref={menuRef} className="relative z-50 overflow-visible">
              <Composer
                input={input}
                menuOpen={menuOpen}
                menuPlacement="up"
                onAttachFile={() => fileInputRef.current?.click()}
                onInputChange={setInput}
                onOpenUploadPage={() => navigate('/data-upload')}
                onSubmit={handleSubmit}
                onToggleMenu={() => setMenuOpen((current) => !current)}
                sending={sending}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
