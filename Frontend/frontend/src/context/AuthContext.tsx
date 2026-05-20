import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  getCurrentUser,
  getStoredTokens,
  login as loginRequest,
  logout as logoutRequest,
  signup as signupRequest,
  type AuthTokens,
  type CurrentUser,
  type SignupPayload,
} from '../lib/api'
import { getDefaultPermissions, normalizeRole, type UserRole } from '../lib/access'

type LoginPayload = {
  username: string
  password: string
}

type AuthContextValue = {
  tokens: AuthTokens | null
  user: CurrentUser | null
  username: string | null
  role: UserRole
  permissions: string[]
  isAuthenticated: boolean
  hasPermission: (permission: string) => boolean
  login: (payload: LoginPayload) => Promise<void>
  signup: (payload: SignupPayload) => Promise<boolean>
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)
const AUTH_USER_STORAGE_KEY = 'pulseon.auth.user'
const AUTH_ROLE_STORAGE_KEY = 'pulseon.auth.role'

function getStoredUser() {
  const raw = window.localStorage.getItem(AUTH_USER_STORAGE_KEY)
  if (!raw) return null

  try {
    return JSON.parse(raw) as CurrentUser
  } catch {
    window.localStorage.removeItem(AUTH_USER_STORAGE_KEY)
    return null
  }
}

function storeUser(user: CurrentUser | null) {
  if (!user) {
    window.localStorage.removeItem(AUTH_USER_STORAGE_KEY)
    return
  }

  window.localStorage.setItem(AUTH_USER_STORAGE_KEY, JSON.stringify(user))
}

function getStoredRole() {
  return normalizeRole(window.localStorage.getItem(AUTH_ROLE_STORAGE_KEY))
}

function storeRole(role: UserRole | null) {
  if (!role) {
    window.localStorage.removeItem(AUTH_ROLE_STORAGE_KEY)
    return
  }

  window.localStorage.setItem(AUTH_ROLE_STORAGE_KEY, role)
}

function buildFallbackUser(username: string, role: UserRole): CurrentUser {
  return {
    id: username,
    username,
    email: null,
    full_name: null,
    organization_name: null,
    role,
    permissions: getDefaultPermissions(role),
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [tokens, setTokens] = useState<AuthTokens | null>(null)
  const [user, setUser] = useState<CurrentUser | null>(null)

  useEffect(() => {
    const storedTokens = getStoredTokens()
    const storedUser = getStoredUser()

    setTokens(storedTokens)
    setUser(storedTokens?.access ? storedUser : null)

    if (storedTokens?.access && !storedUser) {
      void getCurrentUser()
        .then((profile) => {
          setUser(profile)
          storeUser(profile)
          if (profile.role) {
            storeRole(normalizeRole(profile.role))
          }
        })
        .catch(() => undefined)
    }
  }, [])

  const role = normalizeRole(user?.role ?? getStoredRole())
  const permissions = user?.permissions?.length ? user.permissions : getDefaultPermissions(role)
  const username = user?.full_name || user?.username || null

  const value = useMemo<AuthContextValue>(
    () => ({
      tokens,
      user,
      username,
      role,
      permissions,
      isAuthenticated: Boolean(tokens?.access),
      hasPermission(permission) {
        return permissions.includes(permission)
      },
      async login(payload) {
        const session = await loginRequest(payload.username, payload.password)
        const updatedTokens = { access: session.access, refresh: session.refresh }
        const fallbackRole = getStoredRole()
        const nextUser = session.user ?? buildFallbackUser(payload.username, fallbackRole)

        setTokens(updatedTokens)
        setUser(nextUser)
        storeUser(nextUser)
        storeRole(normalizeRole(nextUser.role ?? fallbackRole))
      },
      async signup(payload) {
        const response = await signupRequest(payload)
        if ('access' in response && 'refresh' in response) {
          const updatedTokens = { access: response.access, refresh: response.refresh }
          const fallbackRole = normalizeRole(payload.role)
          const nextUser = response.user ?? buildFallbackUser(payload.username, fallbackRole)
          setTokens(updatedTokens)
          setUser(nextUser)
          storeUser(nextUser)
          storeRole(normalizeRole(nextUser.role ?? fallbackRole))
          return true
        }

        storeRole(normalizeRole(payload.role))
        return false
      },
      logout() {
        logoutRequest()
        setTokens(null)
        setUser(null)
        storeUser(null)
        storeRole(null)
      },
    }),
    [permissions, role, tokens, user, username],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) {
    throw new Error('useAuth must be used within AuthProvider')
  }

  return value
}
