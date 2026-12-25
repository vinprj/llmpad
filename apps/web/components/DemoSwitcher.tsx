'use client'

import React, { useEffect, useRef, useState } from 'react'
import { Building2, Check, ChevronDown, ShieldAlert, ShieldCheck, UserCheck } from 'lucide-react'
import { DEMO_PROFILES } from '@/lib/tenants'
import { useDemo } from './DemoContext'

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
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const roleColor = profile.isIsolationTenant
    ? 'border-indigo-500/35 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
    : profile.role === 'approver'
      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
      : 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300'

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        data-testid="demo-switcher-trigger"
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors hover:opacity-90 ${roleColor}`}
        title="Switch active tenant and role headers (X-Tenant-Id / X-User-Role)"
      >
        {profile.isIsolationTenant ? (
          <Building2 className="h-3.5 w-3.5 shrink-0" />
        ) : profile.role === 'approver' ? (
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
        )}
        <span className="max-w-[165px] truncate sm:max-w-none">{profile.shortLabel}</span>
        <ChevronDown className={`h-3.5 w-3.5 opacity-70 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          data-testid="demo-switcher-menu"
          className="absolute right-0 z-50 mt-2 w-80 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 shadow-xl"
        >
          <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Active Demo Persona (Headers Sent on Every Call)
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
                  className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'bg-[var(--bg-muted)] ring-1 ring-amber-500/35'
                      : 'hover:bg-[var(--bg-muted)]/70'
                  }`}
                >
                  <div className="mt-0.5 shrink-0">
                    {item.isIsolationTenant ? (
                      <Building2 className="h-4 w-4 text-indigo-500" />
                    ) : item.role === 'approver' ? (
                      <UserCheck className="h-4 w-4 text-emerald-500" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 text-amber-500" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {item.label}
                      </span>
                      {active && <Check className="h-3.5 w-3.5 shrink-0 text-amber-500" />}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                      {item.description}
                    </p>
                    <div className="mt-1 flex items-center gap-2 font-mono text-[10px] text-[var(--text-secondary)]">
                      <span className="truncate">{item.tenantId.slice(0, 8)}…</span>
                      <span>·</span>
                      <span>role={item.role}</span>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
