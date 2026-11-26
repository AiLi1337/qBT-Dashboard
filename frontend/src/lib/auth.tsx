import * as React from "react"
import {
  fetchAuthConfig,
  fetchMe,
  getBootstrap,
  setCsrfToken,
} from "@/lib/api"

export interface AuthStateUpdate {
  user: string | null
  appName?: string
  authenticated?: boolean
}

export interface AuthContextValue {
  user: string | null
  appName: string
  authenticated: boolean
  loading: boolean
  setAuth: (next: AuthStateUpdate) => void
  refreshAuth: () => Promise<void>
}

const DEFAULT_APP_NAME = "qBittorrent 管理面板"

export const AuthContext = React.createContext<AuthContextValue | undefined>(
  undefined
)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const bootstrap = React.useMemo(() => getBootstrap(), [])

  const [user, setUser] = React.useState<string | null>(
    bootstrap?.username ?? null
  )
  const [appName, setAppName] = React.useState<string>(
    bootstrap?.appName || DEFAULT_APP_NAME
  )
  const [authenticated, setAuthenticated] = React.useState<boolean>(
    Boolean(bootstrap?.authenticated && bootstrap?.username)
  )
  const [loading, setLoading] = React.useState<boolean>(bootstrap === null)

  const setAuth = React.useCallback((next: AuthStateUpdate) => {
    setUser(next.user)
    if (next.appName !== undefined) {
      setAppName(next.appName || DEFAULT_APP_NAME)
    }
    setAuthenticated(
      next.authenticated !== undefined ? next.authenticated : Boolean(next.user)
    )
    setLoading(false)
  }, [])

  const refreshAuth = React.useCallback(async () => {
    setLoading(true)
    try {
      const me = await fetchMe()
      setUser(me.username)
      setAppName(me.app_name || DEFAULT_APP_NAME)
      setAuthenticated(true)
      if (me.csrf_token) {
        setCsrfToken(me.csrf_token)
      }
    } catch {
      setUser(null)
      setAuthenticated(false)
      try {
        const cfg = await fetchAuthConfig()
        if (cfg.app_name) {
          setAppName(cfg.app_name)
        }
      } catch {
        // Keep existing appName fallback
      }
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    if (bootstrap !== null) {
      if (bootstrap.csrfToken) {
        setCsrfToken(bootstrap.csrfToken)
      }
      return
    }
    if (
      typeof window !== "undefined" &&
      window.location.pathname === "/login"
    ) {
      fetchAuthConfig()
        .then((cfg) => {
          if (cfg.app_name) setAppName(cfg.app_name)
        })
        .catch(() => {})
        .finally(() => setLoading(false))
      return
    }
    let active = true
    fetchMe()
      .then((me) => {
        if (!active) return
        setUser(me.username)
        setAppName(me.app_name || DEFAULT_APP_NAME)
        setAuthenticated(true)
        if (me.csrf_token) {
          setCsrfToken(me.csrf_token)
        }
      })
      .catch(async () => {
        if (!active) return
        setUser(null)
        setAuthenticated(false)
        try {
          const cfg = await fetchAuthConfig()
          if (active && cfg.app_name) {
            setAppName(cfg.app_name)
          }
        } catch {
          // Keep existing appName fallback
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [bootstrap])

  const value = React.useMemo<AuthContextValue>(
    () => ({
      user,
      appName,
      authenticated,
      loading,
      setAuth,
      refreshAuth,
    }),
    [user, appName, authenticated, loading, setAuth, refreshAuth]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext)
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return ctx
}
