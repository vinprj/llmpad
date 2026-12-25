'use client'

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { M3Snackbar } from '@/components/m3/ExpressiveControls'
import {
  DEFAULT_AGENT_CONFIG,
  loadAgentConfig,
  saveAgentConfig,
  type AgentConfig,
} from '@/lib/agent-config'
import {
  ACCENT_STORAGE_KEY,
  applyAccentAttribute,
  applyMotionAttribute,
  DEFAULT_ACCENT,
  DEFAULT_MOTION,
  DEFAULT_THEME_MODE,
  isAccentTheme,
  isMotionScheme,
  isThemeMode,
  MOTION_STORAGE_KEY,
  resolveIsDark,
  THEME_MODE_STORAGE_KEY,
  type AccentThemeId,
  type MotionScheme,
  type ThemeMode,
} from '@/lib/appearance'
import {
  DEFAULT_DEMO_PROFILE,
  DEMO_PROFILE_COOKIE,
  DEMO_PROFILE_STORAGE_KEY,
  THEME_STORAGE_KEY,
  getDemoProfileById,
} from '@/lib/tenants'
import type { DemoProfile, HealthResponse } from '@/lib/types'

interface ToastState {
  message: string
  tone: 'default' | 'success' | 'error'
}

interface DemoContextValue {
  profile: DemoProfile
  setProfileById: (id: DemoProfile['id']) => void
  theme: 'dark' | 'light'
  themeMode: ThemeMode
  setThemeMode: (mode: ThemeMode) => void
  toggleTheme: () => void
  accent: AccentThemeId
  setAccent: (accent: AccentThemeId) => void
  motion: MotionScheme
  setMotion: (motion: MotionScheme) => void
  health: HealthResponse | null
  healthLoading: boolean
  refreshHealth: () => Promise<void>
  agentConfig: AgentConfig
  updateAgentConfig: (patch: Partial<AgentConfig>) => void
  resetAgentConfig: () => void
  showToast: (message: string, tone?: ToastState['tone']) => void
}

const DemoContext = createContext<DemoContextValue | undefined>(undefined)

function writeProfileCookie(id: string) {
  try {
    document.cookie = `${DEMO_PROFILE_COOKIE}=${encodeURIComponent(id)}; path=/; max-age=2592000; SameSite=Lax`
  } catch {
    // Ignore cookie errors in restricted environments
  }
}

function swapDarkClassInstant(isDark: boolean) {
  const root = document.documentElement
  root.classList.add('theme-switching')
  root.classList.toggle('dark', isDark)
  void root.offsetHeight
  requestAnimationFrame(() => root.classList.remove('theme-switching'))
}

export function DemoProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<DemoProfile>(DEFAULT_DEMO_PROFILE)
  const [themeMode, setThemeModeState] = useState<ThemeMode>(DEFAULT_THEME_MODE)
  const [theme, setTheme] = useState<'dark' | 'light'>('light')
  const [accent, setAccentState] = useState<AccentThemeId>(DEFAULT_ACCENT)
  const [motion, setMotionState] = useState<MotionScheme>(DEFAULT_MOTION)
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [healthLoading, setHealthLoading] = useState(true)
  const [agentConfig, setAgentConfig] = useState<AgentConfig>(DEFAULT_AGENT_CONFIG)
  const [toast, setToast] = useState<ToastState | null>(null)
  const toastTimer = useRef<number | null>(null)

  const showToast = useCallback((message: string, tone: ToastState['tone'] = 'default') => {
    setToast({ message, tone })
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 2400)
  }, [])

  useEffect(() => {
    try {
      const savedProfile = localStorage.getItem(DEMO_PROFILE_STORAGE_KEY)
      if (savedProfile) {
        const resolved = getDemoProfileById(savedProfile)
        setProfile(resolved)
        writeProfileCookie(resolved.id)
      } else {
        writeProfileCookie(DEFAULT_DEMO_PROFILE.id)
      }
    } catch {
      // Ignore storage errors
    }

    try {
      const savedMode = localStorage.getItem(THEME_MODE_STORAGE_KEY)
      const legacyTheme = localStorage.getItem(THEME_STORAGE_KEY)
      const nextMode: ThemeMode = isThemeMode(savedMode)
        ? savedMode
        : legacyTheme === 'dark'
          ? 'dark'
          : 'light'
      setThemeModeState(nextMode)
      const isDark = resolveIsDark(nextMode)
      setTheme(isDark ? 'dark' : 'light')
      document.documentElement.classList.toggle('dark', isDark)
    } catch {
      document.documentElement.classList.remove('dark')
    }

    try {
      const savedAccent = localStorage.getItem(ACCENT_STORAGE_KEY)
      const nextAccent: AccentThemeId = isAccentTheme(savedAccent) ? savedAccent : DEFAULT_ACCENT
      setAccentState(nextAccent)
      applyAccentAttribute(nextAccent)
    } catch {
      applyAccentAttribute(DEFAULT_ACCENT)
    }

    try {
      const savedMotion = localStorage.getItem(MOTION_STORAGE_KEY)
      const nextMotion: MotionScheme = isMotionScheme(savedMotion) ? savedMotion : DEFAULT_MOTION
      setMotionState(nextMotion)
      applyMotionAttribute(nextMotion)
    } catch {
      applyMotionAttribute(DEFAULT_MOTION)
    }

    setAgentConfig(loadAgentConfig())
  }, [])

  useEffect(() => {
    if (themeMode !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => {
      const isDark = mq.matches
      setTheme(isDark ? 'dark' : 'light')
      swapDarkClassInstant(isDark)
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [themeMode])

  const setProfileById = useCallback((id: DemoProfile['id']) => {
    const resolved = getDemoProfileById(id)
    setProfile(resolved)
    writeProfileCookie(resolved.id)
    try {
      localStorage.setItem(DEMO_PROFILE_STORAGE_KEY, resolved.id)
    } catch {
      // Ignore storage errors
    }
  }, [])

  const setThemeMode = useCallback((mode: ThemeMode) => {
    setThemeModeState(mode)
    const isDark = resolveIsDark(mode)
    setTheme(isDark ? 'dark' : 'light')
    swapDarkClassInstant(isDark)
    try {
      localStorage.setItem(THEME_MODE_STORAGE_KEY, mode)
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light')
    } catch {
      // Ignore storage errors
    }
  }, [])

  const toggleTheme = useCallback(() => {
    setThemeMode(theme === 'dark' ? 'light' : 'dark')
  }, [setThemeMode, theme])

  const setAccent = useCallback((nextAccent: AccentThemeId) => {
    setAccentState(nextAccent)
    const root = document.documentElement
    root.classList.add('theme-switching')
    applyAccentAttribute(nextAccent)
    void root.offsetHeight
    requestAnimationFrame(() => root.classList.remove('theme-switching'))
    try {
      localStorage.setItem(ACCENT_STORAGE_KEY, nextAccent)
    } catch {
      // Ignore storage errors
    }
  }, [])

  const setMotion = useCallback((nextMotion: MotionScheme) => {
    setMotionState(nextMotion)
    applyMotionAttribute(nextMotion)
    try {
      localStorage.setItem(MOTION_STORAGE_KEY, nextMotion)
    } catch {
      // Ignore storage errors
    }
  }, [])

  const updateAgentConfig = useCallback((patch: Partial<AgentConfig>) => {
    setAgentConfig((prev) => {
      const next = { ...prev, ...patch }
      saveAgentConfig(next)
      return next
    })
  }, [])

  const resetAgentConfig = useCallback(() => {
    setAgentConfig(DEFAULT_AGENT_CONFIG)
    saveAgentConfig(DEFAULT_AGENT_CONFIG)
  }, [])

  const refreshHealth = useCallback(async () => {
    setHealthLoading(true)
    try {
      const res = await fetch('/api/health', { cache: 'no-store' })
      if (res.ok) {
        const data = (await res.json()) as HealthResponse
        setHealth(data)
      }
    } catch {
      setHealth({
        status: 'offline',
        mode: 'demo',
        gateway: { status: 'offline', redis: 'offline', provider: 'demo', url_configured: false },
        ops_agent: { status: 'offline', db: 'demo_snapshot', mcp: 'offline', url_configured: false },
        checked_at: new Date().toISOString(),
      })
    } finally {
      setHealthLoading(false)
    }
  }, [])

  useEffect(() => {
    refreshHealth()
  }, [refreshHealth])

  return (
    <DemoContext.Provider
      value={{
        profile,
        setProfileById,
        theme,
        themeMode,
        setThemeMode,
        toggleTheme,
        accent,
        setAccent,
        motion,
        setMotion,
        health,
        healthLoading,
        refreshHealth,
        agentConfig,
        updateAgentConfig,
        resetAgentConfig,
        showToast,
      }}
    >
      {children}
      {toast && (
        <M3Snackbar
          message={toast.message}
          tone={toast.tone}
          onClose={() => setToast(null)}
        />
      )}
    </DemoContext.Provider>
  )
}

export function useDemo() {
  const ctx = useContext(DemoContext)
  if (!ctx) {
    throw new Error('useDemo must be used within DemoProvider')
  }
  return ctx
}
