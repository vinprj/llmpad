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
import type { TraceStep } from '@/lib/types'
import { StatusBadge } from './StatusBadge'

function stepVisual(step: TraceStep) {
  if (step.status === 'blocked') {
    return {
      icon: ShieldAlert,
      color: 'text-rose-500 border-rose-500/35 bg-rose-500/10',
      tone: 'rose' as const,
    }
  }
  if (step.status === 'interrupted') {
    return {
      icon: PauseCircle,
      color: 'text-amber-500 border-amber-500/35 bg-amber-500/10',
      tone: 'amber' as const,
    }
  }
  if (step.status === 'skipped') {
    return {
      icon: SkipForward,
      color: 'text-zinc-400 border-zinc-500/30 bg-zinc-500/10',
      tone: 'zinc' as const,
    }
  }
  if (step.status === 'error') {
    return {
      icon: AlertTriangle,
      color: 'text-rose-500 border-rose-500/35 bg-rose-500/10',
      tone: 'rose' as const,
    }
  }
  if (step.tool_type === 'read') {
    return {
      icon: Database,
      color: 'text-sky-500 border-sky-500/35 bg-sky-500/10',
      tone: 'sky' as const,
    }
  }
  if (step.tool_type === 'policy') {
    return {
      icon: Lock,
      color: 'text-indigo-500 border-indigo-500/35 bg-indigo-500/10',
      tone: 'indigo' as const,
    }
  }
  if (step.tool_type === 'guard') {
    return {
      icon: ShieldCheck,
      color: 'text-emerald-500 border-emerald-500/35 bg-emerald-500/10',
      tone: 'emerald' as const,
    }
  }
  if (step.tool_type === 'llm') {
    return {
      icon: Cpu,
      color: 'text-amber-500 border-amber-500/35 bg-amber-500/10',
      tone: 'amber' as const,
    }
  }
  return {
    icon: CheckCircle2,
    color: 'text-emerald-500 border-emerald-500/35 bg-emerald-500/10',
    tone: 'emerald' as const,
  }
}

export function TraceTimeline({ trace }: { trace: TraceStep[] }) {
  if (!trace || trace.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-secondary)]">
        No trace steps recorded yet. Click <strong>Run Triage</strong> to invoke LangGraph + MCP.
      </div>
    )
  }

  return (
    <div className="relative space-y-3 pl-5">
      <div className="absolute left-[11px] top-2 bottom-2 w-px bg-[var(--border-subtle)]" />
      {trace.map((step, idx) => {
        const visual = stepVisual(step)
        const Icon = visual.icon
        return (
          <div key={`${step.node}-${idx}`} className="relative flex gap-3 animate-enter">
            <div
              className={`absolute -left-5 mt-0.5 flex h-6 w-6 items-center justify-center rounded-full border ${visual.color}`}
            >
              <Icon className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                    {step.node}
                  </span>
                  {step.tool && (
                    <span className="rounded bg-[var(--bg-muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                      {step.tool}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {typeof step.latency_ms === 'number' && (
                    <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                      {step.latency_ms} ms
                    </span>
                  )}
                  <StatusBadge tone={visual.tone}>{step.status}</StatusBadge>
                </div>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                {step.summary}
              </p>
            </div>
          </div>
        )
      })}
    </div>
  )
}
