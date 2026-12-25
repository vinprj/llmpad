'use client'

import React from 'react'
import { AlertCircle, CheckCircle2, Info, ShieldAlert } from 'lucide-react'

type BadgeTone = 'teal' | 'emerald' | 'amber' | 'rose' | 'sky' | 'indigo' | 'zinc'

const TONE_CLASSES: Record<BadgeTone, string> = {
  teal: 'bg-[var(--accent-soft)] text-[var(--accent-ink)]',
  emerald: 'bg-[var(--md-success-container)] text-[var(--md-on-success-container)]',
  amber: 'bg-[var(--md-warn-container)] text-[var(--md-on-warn-container)]',
  rose: 'bg-[var(--md-error-container)] text-[var(--md-on-error-container)]',
  sky: 'bg-sky-100 text-sky-900 dark:bg-sky-500/20 dark:text-sky-200',
  indigo: 'bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)]',
  zinc: 'bg-[var(--md-surface-container)] text-[var(--text-secondary)]',
}

/**
 * Material 3 Expressive tonal label chip (no decorative status dots).
 */
export function StatusBadge({
  tone = 'zinc',
  children,
  icon,
  className = '',
}: {
  tone?: BadgeTone
  children: React.ReactNode
  icon?: React.ReactNode
  className?: string
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      {icon}
      {children}
    </span>
  )
}

export function riskTone(risk?: string | null): BadgeTone {
  if (risk === 'high') return 'rose'
  if (risk === 'medium') return 'amber'
  if (risk === 'low') return 'sky'
  return 'emerald'
}

export function runStatusTone(status?: string): BadgeTone {
  if (status === 'completed') return 'emerald'
  if (status === 'interrupted') return 'amber'
  if (status === 'blocked') return 'rose'
  if (status === 'running') return 'sky'
  return 'zinc'
}

export function actionTone(action?: string): BadgeTone {
  if (action === 'blocked') return 'rose'
  if (action === 'redacted') return 'amber'
  if (action === 'forwarded') return 'emerald'
  return 'zinc'
}

export function entityTone(type: string): BadgeTone {
  if (type === 'AADHAAR') return 'rose'
  if (type === 'PAN') return 'amber'
  if (type === 'UPI') return 'indigo'
  if (type === 'PHONE') return 'sky'
  return 'zinc'
}

export function SourceBanner({ source }: { source?: string }) {
  if (!source || source === 'live') return null
  if (source === 'local_report') {
    return (
      <div className="flex items-center gap-2.5 rounded-2xl bg-sky-100/80 px-4 py-3 text-xs font-medium text-sky-900 dark:bg-sky-500/15 dark:text-sky-200">
        <Info className="h-4 w-4 shrink-0" />
        <span>
          Showing saved test results from your project while the live assistant service is offline.
        </span>
      </div>
    )
  }
  return (
    <div
      data-testid="demo-snapshot-banner"
      className="flex items-center gap-2.5 rounded-2xl bg-[var(--md-warn-container)] px-4 py-3 text-xs font-medium text-[var(--md-on-warn-container)]"
    >
      <AlertCircle className="h-4 w-4 shrink-0" />
      <span>
        Showing fictional sample data because the live backend is not reachable right now.
      </span>
    </div>
  )
}

export function HealthIcon({ ok, warning = false }: { ok: boolean; warning?: boolean }) {
  if (!ok) return <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
  if (warning) return <AlertCircle className="h-3.5 w-3.5 shrink-0" />
  return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
}
