import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import LogoMark from '../ui/LogoMark'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../context/ThemeContext'
import { useWorkspaceSettings } from '../../context/WorkspaceSettingsContext'
import { getSidebarItemsForPermissions, roleLabels } from '../../lib/access'
import { getNotifications, markNotificationRead, searchWorkspace, type NotificationItem, type SearchResult } from '../../lib/api'

function BellIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 5a4 4 0 0 0-4 4v2.4c0 .7-.24 1.37-.68 1.92L6 15h12l-1.32-1.68A3.08 3.08 0 0 1 16 11.4V9a4 4 0 0 0-4-4Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 18a2 2 0 0 0 4 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function ThemeIcon({ dark }: { dark: boolean }) {
  return dark ? (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M21 12.8A8.5 8.5 0 1 1 11.2 3 6.8 6.8 0 0 0 21 12.8Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.64 5.64l1.56 1.56M16.8 16.8l1.56 1.56M18.36 5.64 16.8 7.2M7.2 16.8l-1.56 1.56" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function UserIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M5 19c1.8-3 4.2-4.5 7-4.5s5.2 1.5 7 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="6" stroke="currentColor" strokeWidth="1.8" />
      <path d="m20 20-4.2-4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function formatTimestamp(value: string, timezone: string) {
  return new Date(value).toLocaleString([], { timeZone: timezone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function searchRouteForResult(result: SearchResult) {
  if (result.route) return result.route
  if (result.type === 'facility' && result.facility_id) return `/hospitals?facility=${result.facility_id}`
  if (result.type === 'thread' && result.thread_id) return `/insights?thread=${result.thread_id}`
  return '/dashboard'
}

function normalizeSearchValue(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

function isUploadWorkflowNotification(notification: NotificationItem) {
  const searchableText = `${notification.kind} ${notification.title} ${notification.body}`.toLowerCase()
  return /\b(upload|approval|approved|rejected|etl|idp|ingest|pipeline|document|csv|databricks)\b/.test(searchableText)
}

function notificationMatchesSettings(notification: NotificationItem, settings: ReturnType<typeof useWorkspaceSettings>['settings']) {
  const searchableText = `${notification.kind} ${notification.title} ${notification.body}`.toLowerCase()

  if (isUploadWorkflowNotification(notification)) return true
  if (!settings.regionalChanges && /\b(region|regional|map|desert)\b/.test(searchableText)) return false
  if (!settings.criticalAlerts && /\b(critical|gap|risk|facility|readiness|capability)\b/.test(searchableText)) return false

  return true
}

const NOTIFICATION_POLL_INTERVAL_MS = 30_000

export default function Topbar() {
  const navigate = useNavigate()
  const location = useLocation()
  const { username, role, permissions } = useAuth()
  const { isDark } = useTheme()
  const { settings, updateSetting, refreshIntervalMs } = useWorkspaceSettings()
  const displayName = username ? username.charAt(0).toUpperCase() + username.slice(1) : 'Pulseon'
  const sidebarItems = getSidebarItemsForPermissions(permissions)

  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [searchNotice, setSearchNotice] = useState<string | null>(null)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [notificationsLoading, setNotificationsLoading] = useState(false)
  const notificationsRef = useRef<HTMLDivElement | null>(null)

  const searchableItems = useMemo(
    () =>
      sidebarItems.map((item) => ({
        ...item,
        normalizedLabel: normalizeSearchValue(item.label),
      })),
    [sidebarItems],
  )

  useEffect(() => {
    setNotificationsOpen(false)
    setSearchNotice(null)
  }, [location.pathname])

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node
      if (notificationsRef.current && !notificationsRef.current.contains(target)) {
        setNotificationsOpen(false)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [])

  const loadNotifications = useCallback(
    async (showSpinner: boolean) => {
      if (showSpinner) {
        setNotificationsLoading(true)
      }

      try {
        const response = await getNotifications()
        setNotifications(response)
      } catch {
        setNotifications([])
      } finally {
        if (showSpinner) {
          setNotificationsLoading(false)
        }
      }
    },
    [],
  )

  useEffect(() => {
    void loadNotifications(false)

    const timer = window.setInterval(() => {
      void loadNotifications(false)
    }, Math.min(refreshIntervalMs, NOTIFICATION_POLL_INTERVAL_MS))

    return () => window.clearInterval(timer)
  }, [loadNotifications, refreshIntervalMs])

  useEffect(() => {
    function handleFocus() {
      void loadNotifications(false)
    }

    window.addEventListener('focus', handleFocus)
    return () => window.removeEventListener('focus', handleFocus)
  }, [loadNotifications])

  useEffect(() => {
    if (!notificationsOpen) return

    let active = true
    setNotificationsLoading(true)

    void getNotifications()
      .then((response) => {
        if (!active) return
        setNotifications(response)
      })
      .catch(() => {
        if (!active) return
        setNotifications([])
      })
      .finally(() => {
        if (active) setNotificationsLoading(false)
      })

    return () => {
      active = false
    }
  }, [notificationsOpen])

  const visibleNotifications = useMemo(() => notifications.filter((notification) => notificationMatchesSettings(notification, settings)), [notifications, settings])
  const unreadCount = visibleNotifications.filter((item) => item.unread).length

  async function handleNotificationClick(notification: NotificationItem) {
    if (notification.unread) {
      try {
        await markNotificationRead(notification.id)
      } catch {
        // Keep navigation responsive even if the read endpoint is missing.
      }

      setNotifications((current) => current.map((item) => (item.id === notification.id ? { ...item, unread: false } : item)))
    }

    setNotificationsOpen(false)
    if (notification.action_route) {
      navigate(notification.action_route)
    }
  }

  async function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const normalizedQuery = normalizeSearchValue(query)
    if (!normalizedQuery) {
      setSearchNotice(null)
      return
    }

    setNotificationsOpen(false)
    setSearching(true)
    setSearchNotice(null)

    const localExactMatch = searchableItems.find((item) => item.normalizedLabel === normalizedQuery)
    if (localExactMatch) {
      setQuery('')
      setSearching(false)
      navigate(localExactMatch.to)
      return
    }

    const localLooseMatch = searchableItems.find((item) => item.normalizedLabel.includes(normalizedQuery) || normalizedQuery.includes(item.normalizedLabel))
    if (localLooseMatch) {
      setQuery('')
      setSearching(false)
      navigate(localLooseMatch.to)
      return
    }

    try {
      const response = await searchWorkspace(query.trim())
      const firstResult = response[0]

      if (firstResult) {
        setQuery('')
        navigate(searchRouteForResult(firstResult))
      } else {
        setSearchNotice('No matching results found yet.')
      }
    } catch {
      setSearchNotice('Search backend is not connected yet. Try the sidebar navigation instead.')
    } finally {
      setSearching(false)
    }
  }

  return (
    <header
      className={`rounded-[30px] border px-4 py-4 backdrop-blur sm:px-5 ${
        isDark
          ? 'border-white/8 bg-slate-950/78 shadow-[0_24px_70px_-54px_rgba(2,6,23,0.9)]'
          : 'border-white/70 bg-white/86 shadow-[0_24px_70px_-54px_rgba(15,23,42,0.4)]'
      } relative z-40 overflow-visible`}
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-700 shadow-sm xl:hidden">
              <LogoMark className="h-8 w-8 rounded-[14px] shadow-none" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold tracking-tight sm:text-xl">
                <span className="text-sky-400">Hello </span>
                <span
                  className={
                    isDark
                      ? 'bg-gradient-to-r from-white via-sky-100 to-cyan-200 bg-clip-text text-transparent'
                      : 'bg-gradient-to-r from-slate-950 via-sky-900 to-blue-800 bg-clip-text text-transparent'
                  }
                >
                  {displayName}
                </span>
              </p>
              <p className={`mt-1 truncate text-[11px] font-semibold uppercase tracking-[0.24em] ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                {roleLabels[role]} workspace · {settings.archiveRegion}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:ml-auto">
            <div className="w-full sm:w-[360px]">
              <form
                className={`flex w-full items-center gap-3 rounded-full border px-4 py-3 text-sm transition ${
                  isDark
                    ? 'border-white/10 bg-white/6 text-slate-400 focus-within:border-sky-300 focus-within:bg-white/10'
                    : 'border-slate-200 bg-slate-50 text-slate-400 focus-within:border-sky-200 focus-within:bg-white focus-within:shadow-sm'
                }`}
                onSubmit={(event) => void handleSearchSubmit(event)}
              >
                <SearchIcon />
                <input
                  className={`w-full min-w-0 bg-transparent outline-none ${isDark ? 'text-slate-100 placeholder:text-slate-500' : 'text-slate-700 placeholder:text-slate-400'}`}
                  placeholder="Search hospitals, threads, approvals..."
                  type="text"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                <button
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    isDark ? 'bg-white/10 text-slate-100 hover:bg-white/16' : 'bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                  disabled={searching || !query.trim()}
                  type="submit"
                >
                  {searching ? '...' : 'Go'}
                </button>
              </form>
              {searchNotice ? <p className={`mt-2 px-2 text-xs ${isDark ? 'text-amber-200' : 'text-amber-700'}`}>{searchNotice}</p> : null}
            </div>

            <div className="flex items-center justify-end gap-3">
              <div ref={notificationsRef} className="relative">
                <button
                  className={`relative flex h-10 w-10 items-center justify-center rounded-full transition hover:-translate-y-0.5 ${
                    isDark ? 'bg-white/8 text-slate-200 hover:text-sky-300' : 'bg-white text-slate-600 shadow-sm hover:text-sky-700 hover:shadow-md'
                  }`}
                  onClick={() => setNotificationsOpen((current) => !current)}
                  title="Notifications"
                  type="button"
                >
                  <BellIcon />
                  {unreadCount > 0 ? (
                    <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-sky-600 px-1 text-[10px] font-semibold text-white">
                      {unreadCount}
                    </span>
                  ) : null}
                </button>
                {notificationsOpen ? (
                  <div
                    className={`absolute right-0 top-[calc(100%+0.65rem)] z-[90] w-[320px] overflow-hidden rounded-[24px] border ${
                      isDark
                        ? 'border-white/10 bg-slate-950 shadow-[0_30px_80px_-50px_rgba(2,6,23,0.9)]'
                        : 'border-slate-200 bg-white shadow-[0_30px_80px_-50px_rgba(15,23,42,0.32)]'
                    }`}
                  >
                    <div className={`border-b px-4 py-4 ${isDark ? 'border-white/8' : 'border-slate-100'}`}>
                      <p className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>Notifications</p>
                      <p className={`mt-1 text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Approval requests, upload status, and workspace alerts.</p>
                    </div>
                    <div className="max-h-80 overflow-y-auto">
                      {notificationsLoading ? <div className="px-4 py-4 text-sm text-slate-500">Loading notifications...</div> : null}
                      {!notificationsLoading && visibleNotifications.length === 0 ? <div className="px-4 py-4 text-sm text-slate-500">No enabled notifications match your settings.</div> : null}
                      {!notificationsLoading
                        ? visibleNotifications.map((notification) => (
                            <button
                              key={notification.id}
                              className={`w-full border-b px-4 py-4 text-left transition last:border-b-0 ${
                                isDark ? 'border-white/8 hover:bg-white/6' : 'border-slate-100 hover:bg-slate-50'
                              } ${
                                notification.unread ? (isDark ? 'bg-sky-950/25' : 'bg-sky-50/55') : isDark ? 'bg-slate-950' : 'bg-white'
                              }`}
                              onClick={() => void handleNotificationClick(notification)}
                              type="button"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div>
                                  <p className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>{notification.title}</p>
                                  <p className={`mt-1 text-sm leading-6 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>{notification.body}</p>
                                </div>
                                {notification.unread ? <span className="mt-1 h-2.5 w-2.5 rounded-full bg-sky-500" /> : null}
                              </div>
                              <div className={`mt-3 flex items-center justify-between gap-3 text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                <span>{formatTimestamp(notification.created_at, settings.timezone)}</span>
                                {notification.action_label ? <span className="font-semibold text-sky-600">{notification.action_label}</span> : null}
                              </div>
                            </button>
                          ))
                        : null}
                    </div>
                  </div>
                ) : null}
              </div>

              <button
                className={`flex h-10 w-10 items-center justify-center rounded-full transition hover:-translate-y-0.5 ${
                  isDark ? 'bg-white/8 text-slate-200 hover:text-sky-300' : 'bg-white text-slate-600 shadow-sm hover:text-sky-700 hover:shadow-md'
                }`}
                onClick={() => {
                  updateSetting('darkMode', !isDark)
                }}
                title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                type="button"
              >
                <ThemeIcon dark={isDark} />
              </button>

              <button
                className={`flex h-10 w-10 items-center justify-center rounded-full transition hover:-translate-y-0.5 ${
                  isDark ? 'bg-white/8 text-slate-200 hover:text-sky-300' : 'bg-white text-slate-600 shadow-sm hover:text-sky-700 hover:shadow-md'
                }`}
                onClick={() => navigate('/settings')}
                title="Profile and settings"
                type="button"
              >
                <UserIcon />
              </button>
            </div>
          </div>
        </div>

        <nav className="flex gap-2 overflow-x-auto pb-1 xl:hidden">
          {sidebarItems.map((item) => (
            <NavLink
              key={item.label}
              className={({ isActive }) =>
                `rounded-full px-4 py-2 text-sm font-semibold whitespace-nowrap transition ${
                  isActive
                    ? 'bg-sky-50 text-sky-700 shadow-sm'
                    : isDark
                      ? 'bg-white/6 text-slate-300 hover:bg-white/10 hover:text-white'
                      : 'bg-slate-50 text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
              to={item.to}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </header>
  )
}
