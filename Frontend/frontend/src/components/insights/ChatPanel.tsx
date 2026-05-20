import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../context/ThemeContext'
import type { InsightRenderPayload, InsightThread } from '../../lib/api'

const GENIE_EMBED_URL =
  import.meta.env.VITE_DATABRICKS_GENIE_EMBED_URL ??
  'https://dbc-c6903143-6db9.cloud.databricks.com/embed/genie/rooms/01f140efd2fb13ffbb96c7534e19c18e?o=7474657297724806'

function SparkIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3l1.9 5.2L19 10l-5.1 1.8L12 17l-1.9-5.2L5 10l5.1-1.8L12 3Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}

function GenieIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="m12 3 7 4-7 4-7-4 7-4Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="m5 12 7 4 7-4M5 17l7 4 7-4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function ContextIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="4" y="5" width="6.5" height="14" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M13.5 7.5H20M13.5 12H20M13.5 16.5H18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function MenuIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="5.5" r="1.7" fill="currentColor" />
      <circle cx="12" cy="12" r="1.7" fill="currentColor" />
      <circle cx="12" cy="18.5" r="1.7" fill="currentColor" />
    </svg>
  )
}

function ShareIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="m14 4 6 6-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 20c0-6.1 4.5-10 11-10h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 7h16M9.5 3.5h5M9 11v5.5M15 11v5.5M6.5 7l.7 10a2 2 0 0 0 2 1.8h5.6a2 2 0 0 0 2-1.8l.7-10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function IconButton({
  label,
  onClick,
  children,
  active = false,
}: {
  label: string
  onClick: () => void
  children: ReactNode
  active?: boolean
}) {
  return (
    <button
      aria-label={label}
      className={`flex h-11 w-11 items-center justify-center rounded-2xl border transition ${
        active
          ? 'border-sky-200 bg-sky-50 text-sky-700 shadow-[0_16px_36px_-26px_rgba(2,132,199,0.7)]'
          : 'border-white/70 bg-white/92 text-slate-500 shadow-sm hover:-translate-y-0.5 hover:border-sky-200 hover:text-sky-700'
      }`}
      onClick={onClick}
      title={label}
      type="button"
    >
      {children}
    </button>
  )
}

function GenieEmbedModal({ onClose }: { onClose: () => void }) {
  const { theme } = useTheme()

  useEffect(() => {
    document.documentElement.style.colorScheme = 'light'

    return () => {
      document.documentElement.style.colorScheme = theme
    }
  }, [theme])

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/72 px-3 py-4 backdrop-blur-xl sm:px-5 sm:py-6" role="dialog" aria-modal="true" aria-label="Databricks Genie Mode">
      <div className="genie-embed-shell my-auto flex h-[calc(100vh-2rem)] max-h-[900px] min-h-[560px] w-full max-w-7xl flex-col overflow-hidden rounded-[30px] border border-white/15 bg-[radial-gradient(circle_at_0%_0%,rgba(14,165,233,0.25),transparent_34%),radial-gradient(circle_at_100%_0%,rgba(20,184,166,0.16),transparent_32%),linear-gradient(135deg,#020617,#08111f_58%,#082f49)] text-white shadow-[0_36px_110px_-45px_rgba(2,6,23,0.92)] sm:h-[calc(100vh-3rem)]">
        <div className="shrink-0 border-b border-white/10 px-4 py-3 sm:px-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[18px] border border-sky-200/20 bg-sky-300/10 text-sky-200 shadow-[0_18px_44px_-30px_rgba(125,211,252,0.8)]">
              <GenieIcon />
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.26em] text-sky-200">Databricks Native Mode</p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-white sm:text-2xl">Genie inside Insight Bricks</h2>
              <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-300 sm:text-sm">
                Use this for direct warehouse exploration. Pulseon cannot restyle the Genie canvas itself, so this shell keeps the handoff branded and clear.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              className="rounded-full border border-white/10 bg-white/10 px-4 py-2 text-sm font-semibold text-sky-100 transition hover:border-sky-200/40 hover:bg-white/15"
              href={GENIE_EMBED_URL}
              rel="noreferrer"
              target="_blank"
            >
              Open in Databricks
            </a>
            <button
              className="rounded-full border border-white/10 bg-white px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-100"
              onClick={onClose}
              type="button"
            >
              Close
            </button>
          </div>
          </div>
        </div>
        <div className="min-h-0 flex-1 bg-slate-950/30 p-2 sm:p-3">
          <iframe
            allow="clipboard-write"
            className="h-full min-h-0 w-full rounded-[22px] border border-white/10 bg-white shadow-[0_24px_70px_-48px_rgba(0,0,0,0.85)]"
            frameBorder="0"
            src={GENIE_EMBED_URL}
            style={{ colorScheme: 'light' }}
            title="Pulseon Databricks Genie"
          />
        </div>
      </div>
    </div>
  )
}

function formatCellValue(value: string | number | boolean | null | undefined, format?: string) {
  if (value === null || value === undefined || value === '') return 'n/a'
  if (format === 'boolean') return value ? 'Yes' : 'No'
  if (format === 'integer' && typeof value === 'number') return Math.round(value).toString()
  if (format === 'number' && typeof value === 'number') return value.toFixed(1)
  return String(value)
}

function sanitizePublicText(value: string) {
  return value
    .replace(/(?:dbfs:\/|\/Volumes\/|s3:\/\/)[^\s,)]+\/([^/\s,)]+)/g, '$1')
    .replace(/structured_tool_output\.json/g, 'structured evidence table')
}

function renderInlineMarkdown(text: string) {
  const nodes: ReactNode[] = []
  const pattern = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)|https?:\/\/[^\s)]+)/g
  let cursor = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > cursor) {
      nodes.push(text.slice(cursor, match.index))
    }

    const token = match[0]
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`${token}-${match.index}`} className="font-semibold text-slate-950">
          {token.slice(2, -2)}
        </strong>,
      )
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
      nodes.push(
        <a key={`${token}-${match.index}`} className="font-semibold text-sky-700 underline decoration-sky-200 underline-offset-4" href={linkMatch?.[2]} rel="noreferrer" target="_blank">
          {linkMatch?.[1] ?? token}
        </a>,
      )
    } else {
      nodes.push(
        <a key={`${token}-${match.index}`} className="font-semibold text-sky-700 underline decoration-sky-200 underline-offset-4" href={token} rel="noreferrer" target="_blank">
          {token}
        </a>,
      )
    }

    cursor = pattern.lastIndex
  }

  if (cursor < text.length) {
    nodes.push(text.slice(cursor))
  }

  return nodes
}

function MarkdownContent({ content }: { content: string }) {
  const blocks: ReactNode[] = []
  const lines = sanitizePublicText(content).split(/\r?\n/)
  let index = 0

  while (index < lines.length) {
    const line = lines[index]
    if (!line.trim()) {
      index += 1
      continue
    }

    const numberedItems: ReactNode[] = []
    while (index < lines.length) {
      const match = lines[index].match(/^\s*\d+\.\s+(.+)$/)
      if (!match) break
      numberedItems.push(<li key={`ol-${index}`}>{renderInlineMarkdown(match[1])}</li>)
      index += 1
    }
    if (numberedItems.length) {
      blocks.push(
        <ol key={`ol-block-${index}`} className="my-4 list-decimal space-y-3 pl-6 marker:font-semibold marker:text-sky-700">
          {numberedItems}
        </ol>,
      )
      continue
    }

    const bulletItems: ReactNode[] = []
    while (index < lines.length) {
      const match = lines[index].match(/^\s*[*-]\s+(.+)$/)
      if (!match) break
      bulletItems.push(<li key={`ul-${index}`}>{renderInlineMarkdown(match[1])}</li>)
      index += 1
    }
    if (bulletItems.length) {
      blocks.push(
        <ul key={`ul-block-${index}`} className="my-4 list-disc space-y-2 pl-6 marker:text-sky-600">
          {bulletItems}
        </ul>,
      )
      continue
    }

    const headingMatch = line.match(/^\*\*(.+?)\*\*:?\s*$/)
    if (headingMatch) {
      blocks.push(
        <h4 key={`heading-${index}`} className="mt-5 text-base font-semibold tracking-tight text-slate-950 first:mt-0">
          {headingMatch[1]}
        </h4>,
      )
      index += 1
      continue
    }

    blocks.push(
      <p key={`p-${index}`} className="my-3 leading-7 text-slate-600 first:mt-0 last:mb-0 sm:leading-8">
        {renderInlineMarkdown(line)}
      </p>,
    )
    index += 1
  }

  return <div className="mt-4 text-slate-600">{blocks}</div>
}

function RenderDataTable({ payload }: { payload: NonNullable<InsightRenderPayload['table']> }) {
  return (
    <div className="mt-5 overflow-hidden rounded-[24px] border border-sky-100/80 bg-white shadow-[0_22px_55px_-42px_rgba(14,116,144,0.42)]">
      {payload.title ? <div className="border-b border-sky-50 bg-sky-50/70 px-4 py-3 text-sm font-semibold text-slate-900">{payload.title}</div> : null}
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-100 text-sm">
          <thead className="bg-slate-50/90">
            <tr>
              {payload.columns.map((column) => (
                <th key={column.key} className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {payload.rows.map((row, rowIndex) => (
              <tr key={`row-${rowIndex}`}>
                {payload.columns.map((column) => (
                  <td key={`${rowIndex}-${column.key}`} className="px-4 py-3 text-slate-600">
                    {formatCellValue(row[column.key], column.format)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function RenderBarChart({ payload }: { payload: NonNullable<InsightRenderPayload['chart']> }) {
  const maxValue = Math.max(...payload.values, 1)

  return (
    <div className="mt-5 rounded-[24px] border border-white/80 bg-[radial-gradient(circle_at_top_left,rgba(14,165,233,0.14),transparent_34%),linear-gradient(135deg,rgba(248,252,255,0.92),rgba(255,255,255,0.84))] p-4 shadow-[0_22px_55px_-44px_rgba(15,23,42,0.34)]">
      {payload.title ? <p className="text-sm font-semibold text-slate-900">{payload.title}</p> : null}
      {payload.metric_label ? <p className="mt-1 text-xs uppercase tracking-[0.18em] text-slate-500">{payload.metric_label}</p> : null}
      <div className="mt-4 space-y-3">
        {payload.labels.map((label, index) => {
          const value = payload.values[index] ?? 0
          const width = `${Math.max((value / maxValue) * 100, 4)}%`

          return (
            <div key={`${label}-${index}`} className="grid gap-2 sm:grid-cols-[minmax(0,180px)_1fr_auto] sm:items-center">
              <div className="truncate text-sm font-medium text-slate-700">{label}</div>
              <div className="h-3 overflow-hidden rounded-full bg-slate-200">
                <div className="h-full rounded-full bg-gradient-to-r from-sky-500 to-teal-400" style={{ width }} />
              </div>
              <div className="text-sm font-semibold text-slate-600">{value.toFixed(1)}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function RenderPayloadBlock({ renderPayload }: { renderPayload?: InsightRenderPayload }) {
  if (!renderPayload) return null
  const hasTable = Boolean(renderPayload.table?.rows?.length)
  const hasChart = Boolean(renderPayload.chart?.labels?.length && renderPayload.chart?.values?.length)

  if (!hasTable && !hasChart && !renderPayload.title && !renderPayload.subtitle) return null

  return (
    <div className="mt-6 rounded-[26px] border border-sky-100/80 bg-[radial-gradient(circle_at_top_left,rgba(14,165,233,0.12),transparent_34%),linear-gradient(135deg,rgba(240,249,255,0.9),rgba(255,255,255,0.78))] p-4 shadow-[0_22px_55px_-44px_rgba(15,23,42,0.34)]">
      {renderPayload.title ? <p className="text-sm font-semibold text-slate-900">{renderPayload.title}</p> : null}
      {renderPayload.subtitle ? <p className="mt-1 text-sm text-slate-500">{renderPayload.subtitle}</p> : null}
      {hasTable && renderPayload.table ? <RenderDataTable payload={renderPayload.table} /> : null}
      {hasChart && renderPayload.chart ? <RenderBarChart payload={renderPayload.chart} /> : null}
    </div>
  )
}

function RenderPayloadSkeleton() {
  return (
    <div className="mt-6 rounded-[24px] border border-sky-100 bg-sky-50/50 p-4">
      <div className="h-4 w-40 rounded-full bg-sky-100" />
      <div className="mt-4 space-y-3">
        {[0, 1, 2].map((item) => (
          <div key={item} className="grid gap-2 sm:grid-cols-[140px_1fr_48px] sm:items-center">
            <div className="h-3 rounded-full bg-white" />
            <div className="h-3 overflow-hidden rounded-full bg-white">
              <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-sky-300 to-teal-300" />
            </div>
            <div className="h-3 rounded-full bg-white" />
          </div>
        ))}
      </div>
    </div>
  )
}

const suggestedPrompts = [
  'Show facilities in Tamale with low readiness scores.',
  'Which regions look like medical deserts and why?',
  'Summarize flagged hospitals with supporting evidence.',
]

export default function ChatPanel({
  thread,
  pendingQuestion,
  sending,
  input,
  error,
  contextOpen,
  onDelete,
  onInputChange,
  onSelectContextMessage,
  onSubmit,
  onToggleContext,
  selectedContextMessageId,
  streamingAnswer,
  streamingRenderPayload,
  streamingStatus,
}: {
  thread: InsightThread | null
  pendingQuestion: string | null
  sending: boolean
  input: string
  error: string | null
  contextOpen: boolean
  onDelete: () => void
  onInputChange: (value: string) => void
  onSelectContextMessage: (messageId: string) => void
  onSubmit: () => void
  onToggleContext: () => void
  selectedContextMessageId: string | null
  streamingAnswer?: string
  streamingRenderPayload?: InsightRenderPayload
  streamingStatus?: string | null
}) {
  const { role } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const [genieOpen, setGenieOpen] = useState(false)
  const [shareFeedback, setShareFeedback] = useState<string | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)
  const endOfMessagesRef = useRef<HTMLDivElement | null>(null)
  const latestAssistantMessage = thread ? [...thread.messages].reverse().find((message) => message.role === 'assistant') ?? null : null
  const citationCount = latestAssistantMessage?.citations.length ?? 0
  const canUseGenie = role === 'admin'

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
    setMenuOpen(false)
    setShareFeedback(null)
  }, [thread?.id])

  useEffect(() => {
    if (!genieOpen) return undefined

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setGenieOpen(false)
      }
    }

    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [genieOpen])

  useEffect(() => {
    const container = scrollContainerRef.current
    const bottom = endOfMessagesRef.current
    if (!container || !bottom) return

    const shouldUseSmoothScroll = Boolean(pendingQuestion) || sending

    window.requestAnimationFrame(() => {
      bottom.scrollIntoView({
        behavior: shouldUseSmoothScroll ? 'smooth' : 'auto',
        block: 'end',
      })
    })
  }, [thread?.id, thread?.messages.length, pendingQuestion, sending, streamingAnswer, streamingStatus])

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit()
  }

  async function handleShare() {
    if (!thread) return

    const shareUrl = `${window.location.origin}/insights?thread=${thread.id}`

    try {
      await navigator.clipboard.writeText(shareUrl)
      setShareFeedback('Thread link copied')
    } catch {
      setShareFeedback('Unable to copy thread link')
    } finally {
      setMenuOpen(false)
      window.setTimeout(() => setShareFeedback(null), 1800)
    }
  }

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden bg-[radial-gradient(circle_at_50%_0%,rgba(14,165,233,0.08),transparent_32%),linear-gradient(180deg,rgba(248,252,255,0.88),rgba(255,255,255,0.7))]">
      <div className="border-b border-white/70 bg-white/40 px-4 py-4 backdrop-blur sm:px-5 sm:py-5">
        <div className="flex flex-col gap-4 rounded-[30px] border border-white/10 bg-[radial-gradient(circle_at_10%_0%,rgba(56,189,248,0.28),transparent_34%),radial-gradient(circle_at_95%_20%,rgba(20,184,166,0.18),transparent_30%),linear-gradient(135deg,#020617,#08111f_58%,#082f49)] p-4 text-white shadow-[0_28px_70px_-44px_rgba(2,6,23,0.85)] lg:flex-row lg:items-start lg:justify-between sm:p-5">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-[20px] border border-white/15 bg-white/10 text-sky-200 shadow-[0_18px_45px_-30px_rgba(125,211,252,0.75)]">
              <SparkIcon />
            </div>
            <div>
              <h1 className="text-3xl font-semibold leading-tight tracking-tight text-white sm:text-4xl">Insight Bricks</h1>
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-100/80">
                {thread ? 'Thread history active' : 'Ready for a new diagnostic query'}
              </p>
              {shareFeedback ? <p className="mt-2 text-sm font-medium text-sky-100">{shareFeedback}</p> : null}
              {thread ? <p className="mt-2 text-sm text-slate-300">{citationCount} cited source{citationCount === 1 ? '' : 's'} in the latest answer</p> : null}
            </div>
          </div>

          <div className="flex items-center gap-3 self-start">
            {canUseGenie ? (
              <button
                className="genie-mode-button inline-flex h-11 items-center gap-2 rounded-2xl border border-cyan-200/20 bg-cyan-200/10 px-3 text-sm font-semibold text-cyan-100 shadow-[0_16px_36px_-28px_rgba(125,211,252,0.85)] transition hover:-translate-y-0.5 hover:border-cyan-200/40 hover:bg-cyan-200/15"
                onClick={() => setGenieOpen(true)}
                title="Open Databricks Genie"
                type="button"
              >
                <GenieIcon />
                <span className="hidden xl:inline">Genie</span>
              </button>
            ) : null}
            <IconButton label={contextOpen ? 'Hide context' : 'Show context'} onClick={onToggleContext} active={contextOpen}>
              <ContextIcon />
            </IconButton>

            <div ref={menuRef} className="relative">
              <IconButton label="Thread options" onClick={() => setMenuOpen((current) => !current)} active={menuOpen}>
                <MenuIcon />
              </IconButton>

              {menuOpen ? (
                <div className="absolute right-0 top-[calc(100%+0.6rem)] z-20 w-52 overflow-hidden rounded-[22px] border border-slate-200 bg-white shadow-[0_24px_70px_-46px_rgba(15,23,42,0.35)]">
                  <button
                    className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={!thread}
                    onClick={() => void handleShare()}
                    type="button"
                  >
                    <ShareIcon />
                    Share Thread
                  </button>
                  <button
                    className="flex w-full items-center gap-3 border-t border-slate-100 px-4 py-3 text-left text-sm font-semibold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={!thread}
                    onClick={() => {
                      setMenuOpen(false)
                      onDelete()
                    }}
                    type="button"
                  >
                    <TrashIcon />
                    Delete Thread
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <div ref={scrollContainerRef} className="min-h-0 flex-1 space-y-6 overflow-y-auto bg-[linear-gradient(180deg,rgba(255,255,255,0.32),rgba(240,249,255,0.26))] px-4 pb-10 pt-4 overscroll-contain sm:px-6 sm:pb-12 sm:pt-6">
        {thread?.messages.map((message) =>
          message.role === 'user' ? (
            <div key={message.id} className="ml-auto max-w-full rounded-[28px] border border-sky-100 bg-gradient-to-br from-sky-100 via-cyan-50 to-teal-50 px-4 py-4 text-sm leading-7 text-sky-950 shadow-[0_20px_45px_-30px_rgba(14,116,144,0.5)] sm:max-w-md sm:px-5 sm:text-base sm:leading-8">
              {message.content}
            </div>
          ) : (
            <div
              key={message.id}
              className={`max-w-full cursor-pointer overflow-hidden rounded-[32px] border bg-white/95 shadow-[0_28px_80px_-50px_rgba(15,23,42,0.4)] transition hover:-translate-y-0.5 hover:border-sky-200 sm:max-w-2xl ${
                selectedContextMessageId === message.id ? 'border-sky-300 ring-4 ring-sky-100/80' : 'border-slate-100'
              }`}
              onClick={() => onSelectContextMessage(message.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onSelectContextMessage(message.id)
                }
              }}
              role="button"
              tabIndex={0}
              title="Show this response context"
            >
              <div className="h-1.5 bg-gradient-to-r from-sky-500 via-cyan-400 to-teal-400" />
              <div className="p-4 sm:p-5">
              <div className="flex items-start gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-xs font-semibold tracking-[0.08em] text-white shadow-sm">IB</div>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <h3 className="text-2xl font-semibold leading-8 tracking-tight text-slate-950 sm:text-[28px]">Insight Bricks</h3>
                    <span className="rounded-full bg-sky-50 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-sky-700">Answer</span>
                    <span
                      className={`max-w-full rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] ${
                        selectedContextMessageId === message.id ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-500'
                      }`}
                    >
                      {selectedContextMessageId === message.id ? 'Context shown' : 'Click for context'}
                    </span>
                  </div>
                  <MarkdownContent content={message.content} />
                  <RenderPayloadBlock renderPayload={message.render_payload} />
                </div>
              </div>
              <div className="mt-6 rounded-[24px] border border-slate-100 bg-slate-50/80 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-600">Trace Summary</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {message.tool_trace.length > 0 ? (
                    message.tool_trace.map((item) => (
                      <span key={`${message.id}-${item.tool}`} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-700 shadow-sm">
                        {item.tool} ({item.count}){item.warning ? ' !' : ''}
                      </span>
                    ))
                  ) : (
                    <span className="text-sm text-slate-500">No tool trace included for this reply.</span>
                  )}
                </div>
              </div>
              </div>
            </div>
          ),
        )}

        {pendingQuestion ? (
            <div className="ml-auto max-w-full rounded-[28px] border border-sky-100 bg-gradient-to-br from-sky-100 via-cyan-50 to-teal-50 px-4 py-4 text-sm leading-7 text-sky-950 shadow-[0_20px_45px_-30px_rgba(14,116,144,0.5)] sm:max-w-md sm:px-5 sm:text-base sm:leading-8">
            {pendingQuestion}
          </div>
        ) : null}

        {sending ? (
          <div className="max-w-full overflow-hidden rounded-[32px] border border-sky-100 bg-white/95 shadow-[0_28px_80px_-50px_rgba(2,132,199,0.42)] sm:max-w-2xl">
            <div className="h-1.5 bg-gradient-to-r from-sky-500 via-cyan-400 to-teal-400" />
            <div className="p-4 sm:p-5">
              <div className="flex items-center gap-3 text-sm font-semibold text-slate-500">
                <span className="typing-loader inline-flex items-center gap-1">
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                </span>
                <span>{streamingStatus || 'Thinking...'}</span>
              </div>
              {streamingAnswer ? <MarkdownContent content={streamingAnswer} /> : null}
              {streamingAnswer && !streamingRenderPayload ? <RenderPayloadSkeleton /> : null}
              <RenderPayloadBlock renderPayload={streamingRenderPayload} />
            </div>
          </div>
        ) : null}

        {!thread && !pendingQuestion && !sending ? (
          <div className="max-w-full overflow-hidden rounded-[32px] border border-slate-100 bg-white shadow-[0_24px_70px_-48px_rgba(15,23,42,0.35)] sm:max-w-2xl">
            <div className="bg-[radial-gradient(circle_at_top_left,rgba(14,165,233,0.18),transparent_36%),linear-gradient(135deg,rgba(240,249,255,0.95),rgba(255,255,255,0.95))] p-5 sm:p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-600">Start here</p>
              <h3 className="mt-3 text-2xl font-semibold leading-8 tracking-tight text-slate-950 sm:text-[30px]">Ask Insight Bricks</h3>
              <p className="mt-4 leading-7 text-slate-600 sm:leading-8">
              Start with a question about underserved regions, readiness trends, or diagnostic gaps and Insight Bricks will open a new evidence-backed thread.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {suggestedPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    className="rounded-full border border-sky-100 bg-white px-4 py-2 text-sm font-semibold text-sky-800 shadow-sm transition hover:-translate-y-0.5 hover:border-sky-200 hover:shadow-md"
                    onClick={() => onInputChange(prompt)}
                    type="button"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : null}
        <div ref={endOfMessagesRef} />
      </div>

      <div className="shrink-0 border-t border-white/70 bg-white/86 px-4 py-4 backdrop-blur-xl sm:px-6">
        {error ? <div className="mb-3 rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}
        <form className="flex flex-col gap-3 rounded-[28px] border border-sky-100 bg-white/95 px-4 py-4 shadow-[0_22px_55px_-38px_rgba(15,23,42,0.34)] transition focus-within:border-sky-200 focus-within:shadow-[0_24px_60px_-38px_rgba(2,132,199,0.62)] sm:flex-row sm:items-center sm:rounded-full sm:px-5 sm:py-3" onSubmit={handleSubmit}>
          <input
            className="w-full min-w-0 bg-transparent text-slate-700 outline-none placeholder:text-slate-400"
            placeholder="Ask about clinical data, trends, or diagnostic context"
            type="text"
            value={input}
            onChange={(event) => onInputChange(event.target.value)}
          />
          <button className="flex h-11 w-full items-center justify-center rounded-full bg-slate-950 px-5 text-sm font-semibold text-white shadow-[0_16px_36px_-20px_rgba(2,132,199,0.75)] transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto" disabled={sending || !input.trim()} type="submit">
            Ask Insight
          </button>
        </form>
      </div>
      {genieOpen ? <GenieEmbedModal onClose={() => setGenieOpen(false)} /> : null}
    </section>
  )
}
