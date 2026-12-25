'use client'

import React from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  Lock,
  PauseCircle,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
} from 'lucide-react'
import { getRunStatusLabel, getTraceStepTitle } from '@/lib/plain-language'
import type { TraceStep } from '@/lib/types'
import { StatusBadge } from './StatusBadge'
import { TechnicalDetails } from './TechnicalDetails'

function stepVisual(step: TraceStep) {
  if (step.status === 'blocked') {
    return {
      icon: ShieldAlert,
      dot: 'text-rose-600 bg-rose-50 border-rose-200 dark:text-rose-300 dark:bg-rose-500/15 dark:border-rose-500/30',
      tone: 'rose' as const,
      label: 'Blocked',
    }
  }
  if (step.status === 'interrupted') {
    return {
      icon: PauseCircle,
      dot: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-500/15 dark:border-amber-500/30',
      tone: 'amber' as const,
      label: 'Waiting',
    }
  }
  if (step.status === 'skipped') {
    return {
      icon: SkipForward,
      dot: 'text-zinc-500 bg-[var(--bg-muted)] border-[var(--border-subtle)]',
      tone: 'zinc' as const,
      label: 'Skipped',
    }
  }
  if (step.status === 'error') {
    return {
      icon: AlertTriangle,
      dot: 'text-rose-600 bg-rose-50 border-rose-200 dark:text-rose-300 dark:bg-rose-500/15 dark:border-rose-500/30',
      tone: 'rose' as const,
      label: 'Error',
    }
  }
  if (step.tool_type === 'read') {
    return {
      icon: Database,
      dot: 'text-sky-700 bg-sky-50 border-sky-200 dark:text-sky-300 dark:bg-sky-500/15 dark:border-sky-500/30',
      tone: 'sky' as const,
      label: 'Done',
    }
  }
  if (step.tool_type === 'policy') {
    return {
      icon: Lock,
      dot: 'text-indigo-700 bg-indigo-50 border-indigo-200 dark:text-indigo-300 dark:bg-indigo-500/15 dark:border-indigo-500/30',
      tone: 'indigo' as const,
      label: 'Checked',
    }
  }
  if (step.tool_type === 'guard') {
    return {
      icon: ShieldCheck,
      dot: 'text-[var(--accent)] bg-[var(--accent-soft)] border-[var(--accent-border)]',
      tone: 'teal' as const,
      label: 'Safe',
    }
  }
  if (step.tool_type === 'llm') {
    return {
      icon: Cpu,
      dot: 'text-[var(--accent)] bg-[var(--accent-soft)] border-[var(--accent-border)]',
      tone: 'teal' as const,
      label: 'Drafted',
    }
  }
  return {
    icon: CheckCircle2,
    dot: 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-500/15 dark:border-emerald-500/30',
    tone: 'emerald' as const,
    label: getRunStatusLabel(step.status),
  }
}

export function TraceTimeline({ trace }: { trace: TraceStep[] }) {
  if (!trace || trace.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--border-strong)] px-5 py-8 text-center text-sm text-[var(--text-secondary)]">
        Click <strong className="text-[var(--text-primary)]">Analyze ticket</strong> above to watch
        each safety check and step run.
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <ol className="relative space-y-3 pl-8">
        <div className="absolute left-[11px] top-3 bottom-3 w-px bg-[var(--border-subtle)]" />
        {trace.map((step, idx) => {
          const visual = stepVisual(step)
          const Icon = visual.icon
          const rawKey = step.node ?? step.step ?? 'step'
          return (
            <li key={`${rawKey}-${idx}`} className="relative">
              <div
                className={`absolute -left-8 top-0.5 flex h-6 w-6 items-center justify-center rounded-full border ${visual.dot}`}
              >
                <Icon className="h-3.5 w-3.5" />
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-[var(--border-subtle)] last:border-b-0">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-sm font-medium text-[var(--text-primary)]">
                    {getTraceStepTitle(step)}
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {step.summary}
                  </p>
                </div>
                <StatusBadge tone={visual.tone}>{visual.label}</StatusBadge>
              </div>
            </li>
          )
        })}
      </ol>

      <TechnicalDetails label="Technical details (raw step IDs and timings)">
        <ul className="space-y-1.5 font-mono text-[11px]">
          {trace.map((step, idx) => {
            const rawName = step.node ?? step.step ?? 'step'
            return (
              <li
                key={`raw-${rawName}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span>
                  <span className="text-[var(--text-primary)]">{rawName}</span>
                  {step.tool ? ` · tool=${step.tool}` : ''}
                  {` · status=${step.status}`}
                </span>
                {typeof step.latency_ms === 'number' && (
                  <span className="tabular-nums">{step.latency_ms} ms</span>
                )}
              </li>
            )
          })}
        </ul>
      </TechnicalDetails>
    </div>
  )
}
