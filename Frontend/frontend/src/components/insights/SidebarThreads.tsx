import type { InsightThread } from '../../lib/api'

function formatTimestamp(value: string) {
  return new Date(value).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function TrashIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 7h16M9.5 3.5h5M9 11v5.5M15 11v5.5M6.5 7l.7 10a2 2 0 0 0 2 1.8h5.6a2 2 0 0 0 2-1.8l.7-10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export default function SidebarThreads({
  threads,
  selectedId,
  collapsed = false,
  onSelect,
  onNewThread,
  onDelete,
  onToggleCollapsed,
}: {
  threads: InsightThread[]
  selectedId: string | null
  collapsed?: boolean
  onSelect: (threadId: string) => void
  onNewThread: () => void
  onDelete: (threadId: string) => void
  onToggleCollapsed?: () => void
}) {
  if (collapsed) {
    return (
      <aside className="hidden h-full min-h-0 flex-col items-center border-r border-white/70 bg-white/55 py-5 backdrop-blur-xl xl:flex">
        <button
          aria-label="Expand research threads"
          className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/70 bg-white/85 text-sm font-semibold text-slate-600 shadow-[0_14px_36px_-26px_rgba(15,23,42,0.45)] transition hover:-translate-y-0.5 hover:border-sky-200 hover:text-sky-700"
          onClick={onToggleCollapsed}
          title="Expand research threads"
          type="button"
        >
          -&gt;
        </button>
        <button
          aria-label="New research thread"
          className="mt-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-950 text-2xl font-semibold leading-none text-white shadow-[0_16px_40px_-26px_rgba(2,132,199,0.8)] transition hover:-translate-y-0.5 hover:bg-sky-700"
          onClick={onNewThread}
          title="New thread"
          type="button"
        >
          +
        </button>
        <div className="mt-5 h-px w-8 bg-sky-100" />
        <div className="mt-5 flex flex-1 flex-col items-center gap-3 overflow-y-auto px-2">
          {threads.slice(0, 8).map((thread) => {
            const isActive = selectedId === thread.id
            return (
              <button
                key={thread.id}
                aria-label={thread.title}
                className={`flex h-10 w-10 items-center justify-center rounded-2xl text-sm font-semibold transition ${
                  isActive
                    ? 'bg-slate-950 text-white shadow-[0_14px_32px_-22px_rgba(15,23,42,0.8)]'
                    : 'bg-white/80 text-slate-500 hover:bg-sky-50 hover:text-sky-700'
                }`}
                onClick={() => onSelect(thread.id)}
                title={thread.title}
                type="button"
              >
                {thread.title.trim().charAt(0).toUpperCase() || 'T'}
              </button>
            )
          })}
        </div>
      </aside>
    )
  }

  return (
    <aside className="flex h-full min-h-0 flex-col border-b border-white/70 bg-[linear-gradient(180deg,rgba(255,255,255,0.76),rgba(248,252,255,0.58))] backdrop-blur-xl xl:border-b-0 xl:border-r">
      <div className="px-4 py-4 sm:px-5 sm:py-5">
        <div className="rounded-[28px] border border-white/70 bg-[radial-gradient(circle_at_top_left,rgba(14,165,233,0.16),transparent_34%),linear-gradient(135deg,rgba(255,255,255,0.9),rgba(248,252,255,0.72))] p-4 shadow-[0_18px_60px_-44px_rgba(15,23,42,0.42)]">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.26em] text-sky-600">Insight Bricks Library</p>
              <h2 className="mt-2 text-2xl font-semibold leading-tight tracking-tight text-slate-950">Research Threads</h2>
              <p className="mt-2 text-sm leading-5 text-slate-500">Saved diagnostic trails with evidence state.</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                aria-label="Collapse research threads"
                className="hidden h-10 w-10 items-center justify-center rounded-2xl border border-slate-200 bg-white/90 text-sm font-semibold text-slate-500 shadow-sm transition hover:-translate-y-0.5 hover:border-sky-200 hover:text-sky-700 xl:flex"
                onClick={onToggleCollapsed}
                title="Collapse research threads"
                type="button"
              >
                &lt;-
              </button>
              <button
                aria-label="New research thread"
                className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-950 text-2xl font-semibold leading-none text-white shadow-[0_16px_40px_-26px_rgba(2,132,199,0.8)] transition hover:-translate-y-0.5 hover:bg-sky-700"
                onClick={onNewThread}
                type="button"
              >
                +
              </button>
            </div>
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-5 overscroll-contain sm:px-5">
        {threads.map((thread) => {
          const latestAssistantMessage = [...thread.messages].reverse().find((message) => message.role === 'assistant')
          const citationCount = latestAssistantMessage?.citations.length ?? 0
          const isActive = selectedId === thread.id

          return (
            <div
              key={thread.id}
              className={`group relative overflow-hidden rounded-[26px] border transition ${
                isActive
                  ? 'border-sky-200 bg-white shadow-[0_22px_60px_-36px_rgba(14,116,144,0.46)]'
                  : 'border-white/45 bg-white/38 hover:border-sky-100 hover:bg-white/82 hover:shadow-[0_18px_50px_-40px_rgba(15,23,42,0.42)]'
              }`}
            >
              {isActive ? <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-sky-500 to-teal-400" /> : null}
              <button className="w-full px-4 py-4 pr-14 text-left" onClick={() => onSelect(thread.id)} type="button">
                {isActive ? <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-600">Active now</p> : null}
                <p className="mt-1 text-lg font-semibold leading-7 text-slate-950">{thread.title}</p>
                <div className="mt-3 flex items-center gap-3 text-sm text-slate-500">
                  <span>{formatTimestamp(thread.updated_at)}</span>
                  <span className="h-1 w-1 rounded-full bg-slate-300" />
                  <span>{citationCount} citations</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className="rounded-full bg-white/80 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500 shadow-sm">
                    {thread.messages.length} messages
                  </span>
                  <span className={`rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] shadow-sm ${citationCount ? 'bg-sky-50 text-sky-700' : 'bg-white/70 text-slate-400'}`}>
                    {citationCount ? 'Evidence linked' : 'No evidence yet'}
                  </span>
                </div>
              </button>

              <button
                aria-label={`Delete ${thread.title}`}
                className={`absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border transition ${
                  isActive
                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                    : 'border-slate-200 bg-white/92 text-slate-400 opacity-0 shadow-sm group-hover:opacity-100 hover:border-rose-200 hover:text-rose-700'
                }`}
                onClick={() => onDelete(thread.id)}
                title="Delete thread"
                type="button"
              >
                <TrashIcon />
              </button>
            </div>
          )
        })}
        {threads.length === 0 ? (
          <div className="rounded-[24px] border border-dashed border-sky-200 bg-sky-50/50 px-4 py-5 text-sm leading-6 text-slate-600">
            <p className="font-semibold text-slate-900">No research threads yet.</p>
            <p className="mt-2">Start with a diagnostic question and Insight Bricks will save the investigation here.</p>
          </div>
        ) : null}
      </div>
    </aside>
  )
}
