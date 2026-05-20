import AppShell from '../components/layout/AppShell'

export default function SettingsPage() {
  return (
    <AppShell>
      <section className="relative min-h-[calc(100dvh-8.5rem)] overflow-hidden rounded-[42px] border border-white/70 bg-slate-950 px-6 py-8 text-white shadow-[0_34px_100px_-62px_rgba(15,23,42,0.72)] sm:px-10 sm:py-12">
        <div className="pointer-events-none absolute -left-28 -top-28 h-96 w-96 rounded-full bg-sky-400/28 blur-3xl" />
        <div className="pointer-events-none absolute right-0 top-0 h-96 w-[34rem] rounded-full bg-teal-300/20 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 left-1/3 h-56 w-[40rem] rounded-full bg-white/8 blur-3xl" />

        <div className="relative flex min-h-[calc(100dvh-14rem)] flex-col items-center justify-center text-center">
          <div className="rounded-full border border-white/15 bg-white/10 px-5 py-2 text-[11px] font-semibold uppercase tracking-[0.3em] text-sky-100 backdrop-blur">
            Settings
          </div>

          <h1 className="mt-8 max-w-4xl text-5xl font-semibold tracking-tight sm:text-7xl">Coming Soon</h1>
          <p className="mt-6 max-w-2xl text-base leading-8 text-slate-300 sm:text-lg">
            Workspace preferences and administrative controls are being prepared for a future release.
          </p>

          <div className="mt-10 grid w-full max-w-3xl gap-4 sm:grid-cols-3">
            {['Workspace', 'Security', 'Notifications'].map((label) => (
              <div key={label} className="rounded-[28px] border border-white/10 bg-white/8 px-5 py-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-xl">
                <div className="mx-auto h-2 w-16 rounded-full bg-gradient-to-r from-sky-300 to-teal-200" />
                <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-300">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </AppShell>
  )
}
