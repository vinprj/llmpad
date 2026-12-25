'use client'

import React from 'react'

type BadgeTone = 'emerald' | 'amber' | 'rose' | 'sky' | 'indigo' | 'zinc'

const TONE_CLASSES: Record<BadgeTone, string> = {
  emerald:
    'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  amber:
    'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25',
  rose:
    'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25',
  sky:
    'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25',
  indigo:
    'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
  zinc:
    'bg-zinc-500/10 text-zinc-700 dark:text-zinc-300 border-zinc-500/20',
}

export function StatusBadge({
  tone = 'zinc',
  children,
  dot = false,
  className = '',
}: {
  tone?: BadgeTone
  children: React.ReactNode
  dot?: boolean
  className?: string
}) {
  const dotColor =
    tone === 'emerald'
      ? 'bg-emerald-500'
      : tone === 'amber'
        ? 'bg-amber-500'
        : tone === 'rose'
          ? 'bg-rose-500'
          : tone === 'sky'
            ? 'bg-sky-500'
            : tone === 'indigo'
              ? 'bg-indigo-500'
              : 'bg-zinc-400'

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />}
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
      <div className="flex items-center gap-2 rounded-lg border border-sky-500/25 bg-sky-500/10 px-3 py-2 text-xs text-sky-700 dark:text-sky-300">
        <span className="h-2 w-2 rounded-full bg-sky-500 shrink-0" />
        <span>
          Reading local CI artifact <code className="font-mono">evals/reports/latest.json</code> (ops-agent offline).
        </span>
      </div>
    )
  }
  return (
    <div
      data-testid="demo-snapshot-banner"
      className="flex items-center gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300"
    >
      <span className="h-2 w-2 rounded-full bg-amber-500 shrink-0" />
      <span>
        <strong>Backend offline — demo snapshot.</strong> Showing deterministic synthetic fixtures. Connect{' '}
        <code className="font-mono">DPDP_GATEWAY_URL</code> and{' '}
        <code className="font-mono">OPS_AGENT_URL</code> for live services.
      </span>
    </div>
  )
}
