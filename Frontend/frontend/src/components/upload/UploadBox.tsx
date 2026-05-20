import type { DragEvent } from 'react'
import { useRef } from 'react'

type UploadBoxProps = {
  dragging: boolean
  onDragEnter: (event: DragEvent<HTMLDivElement>) => void
  onDragLeave: (event: DragEvent<HTMLDivElement>) => void
  onDragOver: (event: DragEvent<HTMLDivElement>) => void
  onDrop: (event: DragEvent<HTMLDivElement>) => void
  onSelect: (files: FileList | null) => void
}

export default function UploadBox({
  dragging,
  onDragEnter,
  onDragLeave,
  onDragOver,
  onDrop,
  onSelect,
}: UploadBoxProps) {
  const enterCounter = useRef(0)
  const inputRef = useRef<HTMLInputElement | null>(null)

  return (
    <div
      className={`group relative overflow-hidden rounded-[34px] border px-6 py-10 text-center transition sm:px-8 sm:py-12 ${
        dragging
          ? 'border-sky-300 bg-sky-50/78 shadow-[0_30px_90px_-50px_rgba(2,132,199,0.62)]'
          : 'border-white/75 bg-[radial-gradient(circle_at_20%_0%,rgba(14,165,233,0.16),transparent_34%),radial-gradient(circle_at_90%_14%,rgba(20,184,166,0.12),transparent_32%),linear-gradient(135deg,rgba(255,255,255,0.9),rgba(248,252,255,0.68))] shadow-[0_28px_80px_-58px_rgba(15,23,42,0.4)]'
      }`}
      onDragEnter={(event) => {
        enterCounter.current += 1
        onDragEnter(event)
      }}
      onDragLeave={(event) => {
        enterCounter.current -= 1
        if (enterCounter.current <= 0) {
          enterCounter.current = 0
          onDragLeave(event)
        }
      }}
      onDragOver={onDragOver}
      onDrop={(event) => {
        enterCounter.current = 0
        onDrop(event)
      }}
    >
      <div className="pointer-events-none absolute inset-x-10 top-0 h-28 rounded-b-full bg-gradient-to-r from-sky-200/30 via-cyan-100/20 to-teal-200/30 blur-2xl" />
      <input
        ref={inputRef}
        accept=".csv,text/csv,.txt,text/plain,.md,text/markdown,.html,text/html,.htm,application/pdf,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="hidden"
        onChange={(event) => onSelect(event.target.files)}
        type="file"
      />
      <div className="relative mx-auto flex h-20 w-20 items-center justify-center rounded-[26px] border border-white/60 bg-white/76 text-sky-700 shadow-[0_22px_50px_-30px_rgba(14,116,144,0.55)] backdrop-blur-xl transition group-hover:-translate-y-1">
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 8.8 3.5 3.5 0 1 1 18 18H7Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M12 10v7M9.5 12.5 12 10l2.5 2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <p className="relative mt-8 text-[11px] font-semibold uppercase tracking-[0.28em] text-sky-600">Secure evidence intake</p>
      <h2 className="relative mt-3 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">Drop a file into the pipeline</h2>
      <p className="relative mx-auto mt-4 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
        Upload structured CSVs or raw source documents. Pulseon routes clean CSVs to ETL and evidence documents to the Databricks IDP path.
      </p>
      <div className="relative mt-8 flex justify-center">
        <button
          className="rounded-2xl bg-slate-950 px-7 py-3.5 text-sm font-semibold text-white shadow-[0_20px_48px_-24px_rgba(2,132,199,0.75)] transition hover:-translate-y-0.5 hover:bg-sky-700"
          onClick={() => inputRef.current?.click()}
          type="button"
        >
          Select File from Device
        </button>
      </div>
    </div>
  )
}
