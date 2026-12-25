'use client'

import React, { useEffect, useRef, useState } from 'react'
import { Building2, Check, ChevronDown, User, UserCheck } from 'lucide-react'
import { DEMO_PROFILES } from '@/lib/tenants'
import { useDemo } from './DemoContext'
import { TechnicalDetails } from './TechnicalDetails'

export function DemoSwitcher() {
  const { profile, setProfileById } = useDemo()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  const triggerTone = profile.isIsolationTenant
    ? 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200'
    : profile.role === 'approver'
      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        data-testid="demo-switcher-trigger"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors hover:opacity-90 ${triggerTone}`}
      >
        {profile.isIsolationTenant ? (
          <Building2 className="h-3.5 w-3.5 shrink-0" />
        ) : profile.role === 'approver' ? (
          <UserCheck className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <User className="h-3.5 w-3.5 shrink-0" />
        )}
        <span className="max-w-[140px] truncate sm:max-w-none">{profile.shortLabel}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 opacity-65 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          data-testid="demo-switcher-menu"
          className="absolute right-0 z-50 mt-2 w-[320px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 shadow-lg"
        >
          <div className="px-2.5 pb-2 pt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            Switch who you are to test approval permissions and confirm companies cannot see each
            other’s data.
          </div>

          <div className="space-y-1">
            {DEMO_PROFILES.map((item) => {
              const active = item.id === profile.id
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`demo-profile-${item.id}`}
                  onClick={() => {
                    setProfileById(item.id)
                    setOpen(false)
                  }}
                  className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2.5 text-left transition-colors ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'hover:bg-[var(--bg-muted)]'
                  }`}
                >
                  <div className="mt-0.5 shrink-0">
                    {item.isIsolationTenant ? (
                      <Building2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    ) : item.role === 'approver' ? (
                      <UserCheck className="h-4 w-4 text-[var(--accent)]" />
                    ) : (
                      <User className="h-4 w-4 text-[var(--text-secondary)]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {item.label}
                      </span>
                      {active && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                      {item.description}
                    </p>
                  </div>
                </button>
              )
            })}
          </div>

          <div className="mt-2 border-t border-[var(--border-subtle)] px-2.5 pt-2">
            <TechnicalDetails label="Technical details">
              <div className="space-y-1 font-mono text-[10px]">
                <div>X-Tenant-Id: {profile.tenantId}</div>
                <div>X-User-Role: {profile.role}</div>
                <div>X-User-Id: {profile.userId}</div>
              </div>
            </TechnicalDetails>
          </div>
        </div>
      )}
    </div>
  )
}
