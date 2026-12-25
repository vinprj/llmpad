'use client'

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import {
  DEFAULT_DEMO_PROFILE,
  DEMO_PROFILE_COOKIE,
  DEMO_PROFILE_STORAGE_KEY,
  THEME_STORAGE_KEY,
  getDemoProfileById,
} from '@/lib/tenants'
import type { DemoProfile, HealthResponse } from '@/lib/types'

interface DemoContextValue {
  profile: DemoProfile
  setProfileById: (id: DemoProfile['id']) => void
  theme: 'dark' | 'light'
  toggleTheme: () => void
  health: HealthResponse | null
  healthLoading: boolean
  refreshHealth: () => Promise<void>
}

const DemoContext = createContext<DemoContextValue | undefined>(undefined)

function writeProfileCookie(id: string) {
  try {
    document.cookie = `${DEMO_PROFILE_COOKIE}=${encodeURIComponent(id)}; path=/; max-age=2592000; SameSite=Lax`
  } catch {
    // Ignore cookie errors in restricted environments
  }
}

export function DemoProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<DemoProfile>(DEFAULT_DEMO_PROFILE)
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [healthLoading, setHealthLoading] = useState(true)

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
      const savedTheme = localStorage.getItem(THEME_STORAGE_KEY)
      const isDark = savedTheme ? savedTheme === 'dark' : true
      setTheme(isDark ? 'dark' : 'light')
      document.documentElement.classList.toggle('dark', isDark)
    } catch {
      document.documentElement.classList.add('dark')
    }
  }, [])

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

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark'
      document.documentElement.classList.toggle('dark', next === 'dark')
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next)
      } catch {
        // Ignore storage errors
      }
      return next
    })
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
        toggleTheme,
        health,
        healthLoading,
        refreshHealth,
      }}
    >
      {children}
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
