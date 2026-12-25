'use client'

import React, { useEffect, useState } from 'react'
import { CheckCircle2, Clock, RefreshCw, XCircle } from 'lucide-react'
import { SourceBanner, StatusBadge } from '@/components/StatusBadge'
import type { EvalGate, EvalReport } from '@/lib/types'

function gateProgress(gate: EvalGate): number {
  if (gate.id === 'pii_structured_leak_rate') {
    return gate.value === 0 ? 100 : Math.max(0, 100 - gate.value * 10)
  }
  if (gate.id === 'rls_cross_tenant_leaks') {
    return gate.value === 0 ? 100 : 10
  }
  if (gate.id === 'gateway_latency_p95_ms') {
    return Math.min(100, Math.max(8, Math.round((1 - gate.value / 150) * 100)))
  }
  return Math.min(100, Math.max(0, Math.round(gate.value)))
}

export default function EvalsPage() {
  const [report, setReport] = useState<EvalReport | null>(null)
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/evals/latest', { cache: 'no-store' })
      const data = (await res.json()) as EvalReport
      setReport(data)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const gates = report?.gates ?? []
  const passed = gates.filter((g) => g.passed).length

  return (
    <div className="space-y-5 animate-enter">
      {report?._source && <SourceBanner source={report._source} />}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight">
            Automated Safety &amp; Quality Eval Scorecard
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            All 6 release gates from <code className="font-mono">evals/reports/latest.json</code> —
            executed deterministically in CI with zero LLM credit burn.
          </p>
        </div>

        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-muted)]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {report && (
        <div
          className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border p-5 ${
            report.overall_passed
              ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
              : 'border-rose-500/30 bg-rose-500/[0.06]'
          }`}
        >
          <div className="flex items-center gap-3">
            {report.overall_passed ? (
              <CheckCircle2 className="h-8 w-8 text-emerald-500" />
            ) : (
              <XCircle className="h-8 w-8 text-rose-500" />
            )}
            <div>
              <div className="font-display text-lg font-bold">
                {report.overall_passed ? 'All 6 Release Gates Passing' : 'Release Gate Failure Detected'}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                <span>
                  {passed}/{gates.length} gates green
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  {new Date(report.generated_at).toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <StatusBadge tone={report.mode === 'live' ? 'sky' : 'zinc'}>
              mode={report.mode}
            </StatusBadge>
            <StatusBadge tone={report._source === 'live' ? 'emerald' : report._source === 'local_report' ? 'sky' : 'amber'}>
              source={report._source ?? 'demo'}
            </StatusBadge>
          </div>
        </div>
      )}

      {/* 6 Gate Cards */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {gates.map((gate) => {
          const pct = gateProgress(gate)
          return (
            <div
              key={gate.id}
              data-testid={`eval-gate-${gate.id}`}
              className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                    {gate.id}
                  </span>
                  <StatusBadge tone={gate.passed ? 'emerald' : 'rose'}>
                    {gate.passed ? 'PASS' : 'FAIL'}
                  </StatusBadge>
                </div>
                <h3 className="mt-2 font-display text-sm font-bold leading-snug">
                  {gate.label}
                </h3>

                <div className="mt-4 flex items-end justify-between">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                      Measured
                    </div>
                    <div className="font-mono text-2xl font-bold">
                      {gate.value}
                      <span className="ml-1 text-xs font-normal text-[var(--text-secondary)]">
                        {gate.unit === 'count' ? '' : gate.unit}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                      Target
                    </div>
                    <div className="font-mono text-xs font-semibold text-amber-500">
                      {gate.target}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 space-y-1.5">
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
                  <div
                    className={`h-full rounded-full transition-all ${
                      gate.passed ? 'bg-emerald-500' : 'bg-rose-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                  <span>Samples</span>
                  <span className="font-mono">{gate.sample_count}</span>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
