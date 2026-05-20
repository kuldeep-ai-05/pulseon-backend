import { useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { RouteButton } from '../components/ui/Button'
import LogoMark from '../components/ui/LogoMark'
import { ApiError } from '../lib/api'
import { useAuth } from '../context/AuthContext'

const workspaceSignals = [
  { label: 'Pulsly', value: 'upload readiness', tone: 'from-sky-500 to-cyan-400' },
  { label: 'Insight Bricks', value: 'cited analysis', tone: 'from-teal-400 to-emerald-300' },
  { label: 'Genie', value: 'admin exploration', tone: 'from-amber-300 to-orange-300' },
]

const accessCards = [
  'Role-aware workspaces for NGO users, analysts, and admins',
  'Guarded upload approval before CSV or IDP pipeline execution',
  'Evidence context, vector search, SQL summaries, and Databricks-native Genie access',
]

export default function AuthPage() {
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [organizationName, setOrganizationName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const { login, signup } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const redirectTarget =
    typeof location.state === 'object' && location.state && 'from' in location.state ? String(location.state.from) : '/dashboard'

  const modeDescription = useMemo(
    () =>
      mode === 'login'
        ? 'Continue into your governed Pulseon workspace.'
        : 'Request access for a workspace that can submit data, inspect evidence, or review approvals.',
    [mode],
  )

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError(null)
    setSuccess(null)

    try {
      if (mode === 'login') {
        await login({ username: username.trim(), password })
        navigate(redirectTarget, { replace: true })
      } else {
        const signedIn = await signup({
          username: username.trim(),
          password,
          email: email.trim(),
          full_name: fullName.trim(),
          organization_name: organizationName.trim(),
        })

        if (signedIn) {
          navigate('/dashboard', { replace: true })
        } else {
          setSuccess('Signup request submitted. An admin can provision access once the backend approves this workspace.')
          setMode('login')
        }
      }
    } catch (caughtError) {
      const message =
        caughtError instanceof ApiError ? caughtError.message : mode === 'login' ? 'Unable to sign in right now.' : 'Unable to create your account right now.'
      setError(message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[radial-gradient(circle_at_12%_0%,rgba(14,165,233,0.24),transparent_28%),radial-gradient(circle_at_92%_12%,rgba(20,184,166,0.16),transparent_32%),linear-gradient(135deg,#f8fbff,#eef9fb_48%,#f7fffc)] px-5 py-4 sm:px-7 lg:px-9">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3">
        <Link className="flex items-center gap-3" to="/">
          <LogoMark />
          <div className="min-w-0">
            <p className="text-base font-semibold tracking-tight text-slate-950 sm:text-lg">Pulseon.ai</p>
            <p className="hidden text-[11px] uppercase tracking-[0.28em] text-slate-400 sm:block">Workspace access</p>
          </div>
        </Link>
        <RouteButton to="/" variant="secondary" className="px-4 py-2.5 text-sm">
          Back
        </RouteButton>
      </div>

      <div className="mx-auto mt-4 grid min-h-0 w-full max-w-7xl flex-1 gap-5 lg:grid-cols-[0.95fr_1.05fr]">
        <section className="relative hidden min-h-0 overflow-hidden rounded-[34px] border border-white/70 bg-[radial-gradient(circle_at_0%_0%,rgba(56,189,248,0.22),transparent_34%),radial-gradient(circle_at_100%_0%,rgba(45,212,191,0.18),transparent_34%),linear-gradient(135deg,#020617,#08111f_58%,#082f49)] p-6 text-white shadow-[0_34px_90px_-58px_rgba(2,6,23,0.95)] md:block lg:p-7">
          <div className="absolute -right-16 top-10 h-48 w-48 rounded-full bg-sky-300/20 blur-3xl" />
          <div className="absolute -bottom-20 left-16 h-56 w-56 rounded-full bg-teal-300/20 blur-3xl" />
          <div className="relative flex h-full flex-col">
            <div className="inline-flex items-center gap-2 rounded-full border border-sky-200/20 bg-white/10 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-100">
              Secure intelligence entry
            </div>
            <h1 className="mt-5 max-w-2xl text-4xl font-semibold leading-[0.96] tracking-[-0.055em] text-white lg:text-5xl">
              Sign into the healthcare readiness command layer.
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-300 lg:text-base">
              Access dashboards, maps, approvals, Pulsly upload reviews, Insight Bricks evidence threads, and admin-only Genie mode from a single governed workspace.
            </p>

            <div className="mt-5 grid gap-2 sm:grid-cols-3">
              {workspaceSignals.map((signal) => (
                <div key={signal.label} className="rounded-[20px] border border-white/10 bg-white/8 p-3 backdrop-blur">
                  <div className={`h-1.5 w-14 rounded-full bg-gradient-to-r ${signal.tone}`} />
                  <p className="mt-3 text-base font-semibold text-white">{signal.label}</p>
                  <p className="mt-1 text-sm text-slate-300">{signal.value}</p>
                </div>
              ))}
            </div>

            <div className="mt-5 grid gap-2">
              {accessCards.map((item, index) => (
                <div key={item} className="flex items-start gap-3 rounded-[20px] border border-white/10 bg-white/7 px-3 py-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-xs font-semibold text-slate-950">
                    {index + 1}
                  </span>
                  <p className="text-xs leading-5 text-slate-200 lg:text-sm">{item}</p>
                </div>
              ))}
            </div>

            <div className="mt-auto pt-5">
              <div className="rounded-[28px] border border-white/12 bg-white/[0.08] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-xl">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-sky-100">Access fabric</p>
                    <p className="mt-2 text-sm leading-6 text-slate-200">Auth gates route each workspace into the correct Pulseon control layer.</p>
                  </div>
                  <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-[22px] border border-white/10 bg-slate-950/50">
                    <div className="absolute left-4 top-5 h-5 w-5 rounded-full bg-sky-400 shadow-[0_0_34px_rgba(56,189,248,0.9)]" />
                    <div className="absolute right-4 top-8 h-4 w-4 rounded-full bg-teal-300 shadow-[0_0_28px_rgba(45,212,191,0.75)]" />
                    <div className="absolute left-8 right-7 top-8 h-px rotate-12 bg-gradient-to-r from-sky-300 to-teal-200" />
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  {['Django auth', 'Role gates', 'Audit trail'].map((item) => (
                    <div key={item} className="rounded-2xl border border-white/10 bg-white/[0.07] px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-200">
                      {item}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="min-h-0 overflow-y-auto rounded-[34px] border border-white/70 bg-white/86 p-5 shadow-[0_30px_90px_-58px_rgba(15,23,42,0.38)] backdrop-blur sm:p-6 lg:p-7">
          <div className="inline-flex w-full rounded-full bg-slate-100 p-1 sm:w-auto">
            <button
              className={`flex-1 rounded-full px-5 py-2 text-sm font-semibold transition sm:flex-none ${mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
              onClick={() => setMode('login')}
              type="button"
            >
              Login
            </button>
            <button
              className={`flex-1 rounded-full px-5 py-2 text-sm font-semibold transition sm:flex-none ${mode === 'signup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
              onClick={() => setMode('signup')}
              type="button"
            >
              Sign Up
            </button>
          </div>

          <div className="mt-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-600">Pulseon workspace</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              {mode === 'login' ? 'Welcome back' : 'Request access'}
            </h2>
            <p className="mt-2 leading-7 text-slate-500">{modeDescription}</p>
          </div>

          <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
            {mode === 'signup' ? (
              <>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-700">Full Name</span>
                  <input
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none transition focus:border-sky-300 focus:bg-white focus:ring-4 focus:ring-sky-100"
                    onChange={(event) => setFullName(event.target.value)}
                    placeholder="Enter your full name"
                    type="text"
                    value={fullName}
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-700">Work Email</span>
                  <input
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none transition focus:border-sky-300 focus:bg-white focus:ring-4 focus:ring-sky-100"
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="name@organization.org"
                    type="email"
                    value={email}
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-700">Organization</span>
                  <input
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none transition focus:border-sky-300 focus:bg-white focus:ring-4 focus:ring-sky-100"
                    onChange={(event) => setOrganizationName(event.target.value)}
                    placeholder="NGO, hospital network, or admin team"
                    type="text"
                    value={organizationName}
                  />
                </label>
              </>
            ) : null}

            <label className="block">
              <span className="mb-2 block text-sm font-medium text-slate-700">Username</span>
              <input
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none transition focus:border-sky-300 focus:bg-white focus:ring-4 focus:ring-sky-100"
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Enter your Pulseon username"
                type="text"
                value={username}
              />
            </label>
            <label className="block">
              <span className="mb-2 block text-sm font-medium text-slate-700">Password</span>
              <input
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none transition focus:border-sky-300 focus:bg-white focus:ring-4 focus:ring-sky-100"
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                type="password"
                value={password}
              />
            </label>

            {success ? <p className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{success}</p> : null}
            {error ? <p className="rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p> : null}

            <button
              className="inline-flex w-full items-center justify-center rounded-full bg-slate-950 px-5 py-3 text-sm font-semibold text-white shadow-[0_18px_40px_-18px_rgba(2,6,23,0.7)] transition duration-200 hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-70"
              disabled={
                loading ||
                !username.trim() ||
                !password ||
                (mode === 'signup' && (!email.trim() || !fullName.trim() || !organizationName.trim()))
              }
              type="submit"
            >
              {loading ? 'Please wait...' : mode === 'login' ? 'Enter Pulseon Workspace' : 'Request Workspace Access'}
            </button>

            <p className="text-center text-xs leading-6 text-slate-400">
              Admin features such as Genie mode and upload approvals remain role-gated after sign-in.
            </p>
          </form>
        </section>
      </div>
    </div>
  )
}
