import type { UploadResponse, UploadStatusResponse } from '../../lib/api'

function FieldRow({ label, value, dark = false }: { label: string; value: string; dark?: boolean }) {
  return (
    <div className={`rounded-[20px] border px-4 py-4 shadow-sm ${dark ? 'border-white/10 bg-white/8 text-white' : 'border-white/70 bg-white/90 text-slate-700'}`}>
      <p className={`text-[11px] font-semibold uppercase tracking-[0.24em] ${dark ? 'text-sky-200/75' : 'text-slate-400'}`}>{label}</p>
      <p className={`mt-2 break-words text-sm font-medium ${dark ? 'text-slate-100' : 'text-slate-700'}`}>{value}</p>
    </div>
  )
}

export default function ExtractionPanel({
  upload,
  status,
  loading,
  onRefresh,
  onReset,
}: {
  upload: UploadResponse | null
  status: UploadStatusResponse | null
  loading: boolean
  onRefresh: () => void
  onReset: () => void
}) {
  const pipelineResults = status ? Object.entries(status.pipeline_results) : []
  const statusText = status?.status ?? upload?.status ?? 'Idle'
  const hasActiveUpload = Boolean(upload || status)

  return (
    <aside className="relative self-start overflow-hidden rounded-[34px] border border-white/10 bg-[radial-gradient(circle_at_12%_0%,rgba(56,189,248,0.24),transparent_34%),radial-gradient(circle_at_100%_10%,rgba(20,184,166,0.2),transparent_30%),linear-gradient(135deg,#020617,#08111f_58%,#082f49)] p-5 text-white shadow-[0_30px_90px_-48px_rgba(2,6,23,0.82)]">
      <div className="pointer-events-none absolute inset-x-8 top-0 h-24 rounded-b-full bg-sky-300/20 blur-2xl" />
      <div className="relative flex items-center justify-between gap-4 rounded-[26px] border border-white/10 bg-white/8 px-4 py-4 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-400 text-sm font-semibold text-slate-950 shadow-[0_16px_38px_-24px_rgba(125,211,252,0.8)]">ETL</div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-sky-200/80">Live runtime</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-white">Pipeline Status</h2>
          </div>
        </div>
        <span className="rounded-full border border-white/10 bg-white/12 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-100">
          {statusText}
        </span>
      </div>

      <div className="relative mt-4 space-y-4">
        {hasActiveUpload ? (
          <>
            <FieldRow dark label="Upload ID" value={status?.upload_id ?? upload?.upload_id ?? 'Pending'} />
            <FieldRow dark label="File Name" value={status?.file_name ?? upload?.file_name ?? 'Pending'} />
            <FieldRow dark label="Updated At" value={status?.updated_at ? new Date(status.updated_at).toLocaleString() : 'Awaiting status response'} />
            <FieldRow dark label="Databricks Run" value={status?.databricks_run_id ?? 'Not assigned yet'} />
            <FieldRow dark label="Volume Path" value={status?.databricks_volume_path ?? 'Not assigned yet'} />
            {pipelineResults.length > 0 ? (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-200/75">Pipeline Results</p>
                <div className="mt-2 space-y-2">
                  {pipelineResults.map(([key, value]) => (
                    <FieldRow key={key} dark label={key} value={value} />
                  ))}
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <div className="rounded-[24px] border border-white/10 bg-white/8 p-4 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-200/75">No active upload</p>
            <p className="mt-2 text-xl font-semibold tracking-tight text-white">Runtime is standing by</p>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              Select a CSV or evidence document to create an approval request. Status details will appear here only after a file is queued or processed.
            </p>
            <div className="mt-4 grid gap-2">
              {['Upload request created', 'Admin approval gate', 'Databricks pipeline run'].map((step, index) => (
                <div key={step} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/8 px-3 py-2.5 text-sm text-slate-200">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-sky-100">{index + 1}</span>
                  {step}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="relative mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
        <button
          className="w-full rounded-2xl bg-sky-400 px-5 py-3.5 text-sm font-semibold text-slate-950 shadow-[0_20px_42px_-24px_rgba(125,211,252,0.75)] transition hover:-translate-y-0.5 hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-60"
          disabled={!upload || loading}
          onClick={onRefresh}
          type="button"
        >
          {loading ? 'Refreshing...' : 'Refresh Status'}
        </button>
        <button className="w-full rounded-2xl border border-white/10 bg-white/10 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-white/16" onClick={onReset} type="button">
          Clear Upload
        </button>
      </div>

      <div className="relative mt-4 flex items-center justify-center">
        <span className="rounded-full border border-sky-300/30 bg-sky-300/10 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-100">
          Approval gated workflow
        </span>
      </div>
    </aside>
  )
}
