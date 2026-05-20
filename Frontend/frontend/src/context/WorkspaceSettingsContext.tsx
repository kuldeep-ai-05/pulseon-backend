import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { getWorkspaceSettings, updateWorkspaceSettings, type WorkspaceSettingsPayload } from '../lib/api'
import { useTheme } from './ThemeContext'

type SettingsSource = 'backend' | 'local'
type SettingsStatus = 'loading' | 'ready' | 'saving' | 'error'

type WorkspaceSettingsContextValue = {
  settings: WorkspaceSettingsPayload
  status: SettingsStatus
  source: SettingsSource
  message: string | null
  lastSavedAt: string | null
  refreshIntervalMs: number
  updateSetting: <Key extends keyof WorkspaceSettingsPayload>(key: Key, value: WorkspaceSettingsPayload[Key]) => void
  saveSettings: () => Promise<void>
  resetSettings: () => void
  refreshSettings: () => Promise<void>
  formatWorkspaceDate: (value: string | number | Date, options?: Intl.DateTimeFormatOptions) => string
}

const WorkspaceSettingsContext = createContext<WorkspaceSettingsContextValue | null>(null)
export const WORKSPACE_SETTINGS_STORAGE_KEY = 'pulseon.settings.preferences'

export const defaultWorkspaceSettings: WorkspaceSettingsPayload = {
  archiveRegion: 'Ghana national network',
  timezone: 'Africa/Accra',
  syncInterval: '15 minutes',
  criticalAlerts: true,
  ingestionReports: true,
  regionalChanges: true,
  darkMode: false,
}

function readStoredSettings() {
  const raw = window.localStorage.getItem(WORKSPACE_SETTINGS_STORAGE_KEY)
  if (!raw) return defaultWorkspaceSettings

  try {
    return { ...defaultWorkspaceSettings, ...(JSON.parse(raw) as Partial<WorkspaceSettingsPayload>) }
  } catch {
    window.localStorage.removeItem(WORKSPACE_SETTINGS_STORAGE_KEY)
    return defaultWorkspaceSettings
  }
}

function persistSettings(settings: WorkspaceSettingsPayload) {
  window.localStorage.setItem(WORKSPACE_SETTINGS_STORAGE_KEY, JSON.stringify(settings))
}

function syncIntervalToMs(value: string) {
  const minutes = Number.parseInt(value, 10)
  if (!Number.isFinite(minutes) || minutes <= 0) return 15 * 60 * 1000
  return Math.max(60 * 1000, minutes * 60 * 1000)
}

function saveTimestamp() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export function WorkspaceSettingsProvider({ children }: { children: ReactNode }) {
  const { setTheme } = useTheme()
  const [settings, setSettings] = useState<WorkspaceSettingsPayload>(defaultWorkspaceSettings)
  const [status, setStatus] = useState<SettingsStatus>('loading')
  const [source, setSource] = useState<SettingsSource>('local')
  const [message, setMessage] = useState<string | null>(null)
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null)

  const applySettings = useCallback(
    (nextSettings: WorkspaceSettingsPayload, nextSource: SettingsSource) => {
      setSettings(nextSettings)
      setSource(nextSource)
      persistSettings(nextSettings)
    },
    [],
  )

  const refreshSettings = useCallback(async () => {
    const localSettings = readStoredSettings()
    applySettings(localSettings, 'local')
    setStatus('loading')
    setMessage(null)

    try {
      const remoteSettings = await getWorkspaceSettings()
      applySettings({ ...defaultWorkspaceSettings, ...remoteSettings }, 'backend')
      setStatus('ready')
    } catch {
      setStatus('ready')
      setSource('local')
      setMessage('Backend settings sync is unavailable, so Pulseon is applying browser-saved workspace settings.')
    }
  }, [applySettings])

  useEffect(() => {
    void refreshSettings()
  }, [refreshSettings])

  const updateSetting = useCallback(
    <Key extends keyof WorkspaceSettingsPayload>(key: Key, value: WorkspaceSettingsPayload[Key]) => {
      setSettings((current) => {
        const next = { ...current, [key]: value }
        persistSettings(next)

        if (key === 'darkMode') {
          setTheme(value ? 'dark' : 'light')
        }

        return next
      })
      setMessage('Unsaved changes are active locally. Save to sync them with the backend.')
    },
    [setTheme],
  )

  const saveSettings = useCallback(async () => {
    setStatus('saving')
    setMessage(null)

    try {
      const remoteSettings = await updateWorkspaceSettings(settings)
      applySettings({ ...defaultWorkspaceSettings, ...remoteSettings }, 'backend')
      setStatus('ready')
      setLastSavedAt(saveTimestamp())
      setMessage('Workspace settings saved and synced with the backend.')
    } catch {
      persistSettings(settings)
      setStatus('ready')
      setSource('local')
      setLastSavedAt(saveTimestamp())
      setMessage('Backend sync failed, but the settings are active and saved in this browser.')
    }
  }, [applySettings, settings])

  const resetSettings = useCallback(() => {
    applySettings(defaultWorkspaceSettings, source)
    setLastSavedAt(saveTimestamp())
    setMessage('Settings reset to Pulseon defaults. Save if you want to sync this reset with the backend.')
  }, [applySettings, source])

  const formatWorkspaceDate = useCallback(
    (value: string | number | Date, options?: Intl.DateTimeFormatOptions) =>
      new Date(value).toLocaleString([], {
        timeZone: settings.timezone,
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        ...options,
      }),
    [settings.timezone],
  )

  const value = useMemo<WorkspaceSettingsContextValue>(
    () => ({
      settings,
      status,
      source,
      message,
      lastSavedAt,
      refreshIntervalMs: syncIntervalToMs(settings.syncInterval),
      updateSetting,
      saveSettings,
      resetSettings,
      refreshSettings,
      formatWorkspaceDate,
    }),
    [formatWorkspaceDate, lastSavedAt, message, refreshSettings, resetSettings, saveSettings, settings, source, status, updateSetting],
  )

  return <WorkspaceSettingsContext.Provider value={value}>{children}</WorkspaceSettingsContext.Provider>
}

export function useWorkspaceSettings() {
  const value = useContext(WorkspaceSettingsContext)
  if (!value) {
    throw new Error('useWorkspaceSettings must be used within WorkspaceSettingsProvider')
  }

  return value
}
