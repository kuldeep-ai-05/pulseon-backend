export default function FileProgressCard({
  fileName,
  fileSizeLabel,
  progress,
  status,
  notes,
}: {
  fileName: string
  fileSizeLabel: string
  progress: number
  status: string
  notes?: string | null
}) {
  return (
    <div className="relative overflow-hidden rounded-[30px] border border-white/75 bg-[radial-gradient(circle_at_8%_0%,rgba(14,165,233,0.12),transparent_30%),linear-gradient(135deg,rgba(255,255,255,0.92),rgba(248,252,255,0.72))] p-5 shadow-[0_24px_70px_-50px_rgba(15,23,42,0.42)]">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-sm font-semibold text-white shadow-sm">UP</div>
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold text-slate-950">{fileName}</p>
            <p className="mt-1 text-sm text-slate-500">
              {fileSizeLabel} | {progress}% complete
            </p>
          </div>
        </div>
        <p className="rounded-full bg-sky-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-700">{status}</p>
      </div>
      <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-gradient-to-r from-sky-500 via-cyan-400 to-teal-400 transition-all duration-300" style={{ width: `${progress}%` }} />
      </div>
      {notes ? <p className="mt-4 rounded-2xl border border-white/70 bg-white/72 px-4 py-3 text-sm leading-6 text-slate-600">{notes}</p> : null}
    </div>
  )
}
