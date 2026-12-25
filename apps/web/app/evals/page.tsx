'use client'

import React, { useEffect, useState } from 'react'
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react'
import { M3Button, M3LinearProgress, M3ShapeLoader } from '@/components/m3/ExpressiveControls'
import { PageIntro } from '@/components/PageIntro'
import { SourceBanner, StatusBadge } from '@/components/StatusBadge'
import { TechnicalDetails } from '@/components/TechnicalDetails'
import { formatGateValue, getGateExplanation } from '@/lib/plain-language'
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
    <div className="space-y-6 animate-enter">
      {report?._source && <SourceBanner source={report._source} />}

      <PageIntro
        title="Safety Checks"
        description="Automated tests that prove private numbers stay hidden, companies stay separated, and risky actions pause for approval before any release."
        action={
          <M3Button
            type="button"
            variant="outlined"
            size="sm"
            onClick={load}
            disabled={loading}
          >
            {loading ? <M3ShapeLoader size={14} label="Refreshing" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Refresh
          </M3Button>
        }
      />

      {/* Quiet Overall Summary Line */}
      {report && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-4">
          <div className="flex items-center gap-3">
            {report.overall_passed ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <XCircle className="h-5 w-5 text-rose-600 dark:text-rose-400" />
            )}
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                {report.overall_passed
                  ? `All ${gates.length} safety checks are passing`
                  : `${passed} of ${gates.length} safety checks passing`}
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                Last run {new Date(report.generated_at).toLocaleString()}
              </div>
            </div>
          </div>
          <StatusBadge tone={report.overall_passed ? 'emerald' : 'rose'}>
            {report.overall_passed ? 'Ready' : 'Needs attention'}
          </StatusBadge>
        </div>
      )}

      {/* Spacious 2-Column Plain-English Check List */}
      <div className="grid gap-4 md:grid-cols-2">
        {gates.map((gate) => {
          const info = getGateExplanation(gate)
          const pct = gateProgress(gate)
          return (
            <div
              key={gate.id}
              data-testid={`eval-gate-${gate.id}`}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-[15px] font-semibold leading-snug text-[var(--text-primary)]">
                    {info.title}
                  </h2>
                  <StatusBadge tone={gate.passed ? 'emerald' : 'rose'}>
                    {gate.passed ? 'Pass' : 'Fail'}
                  </StatusBadge>
                </div>

                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  {info.checks}
                </p>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  <strong className="font-medium text-[var(--text-primary)]">Why it matters:</strong>{' '}
                  {info.why}
                </p>
              </div>

              <div className="space-y-2 pt-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xl font-bold tabular-nums text-[var(--text-primary)]">
                    {formatGateValue(gate)}
                  </span>
                  <span className="text-xs text-[var(--text-secondary)]">{info.goalText}</span>
                </div>
                <M3LinearProgress
                  value={pct}
                  max={100}
                  height="sm"
                  tone={gate.passed ? 'emerald' : 'rose'}
                  label={info.title}
                />
              </div>
            </div>
          )
        })}
      </div>

      {report && (
        <TechnicalDetails label="Technical details (gate IDs, sample counts, source)">
          <div className="space-y-2 font-mono text-[11px]">
            <div>
              mode: {report.mode} · source: {report._source ?? 'demo'} · artifact: evals/reports/latest.json
            </div>
            <div className="overflow-x-auto pt-1">
              <table className="w-full text-left">
                <thead className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="py-1.5 pr-4">gate_id</th>
                    <th className="py-1.5 pr-4">measured</th>
                    <th className="py-1.5 pr-4">target</th>
                    <th className="py-1.5">samples</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {gates.map((gate) => (
                    <tr key={gate.id}>
                      <td className="py-1.5 pr-4 text-[var(--text-primary)]">{gate.id}</td>
                      <td className="py-1.5 pr-4 tabular-nums">
                        {gate.value}
                        {gate.unit === 'count' ? '' : gate.unit}
                      </td>
                      <td className="py-1.5 pr-4">{gate.target}</td>
                      <td className="py-1.5 tabular-nums">{gate.sample_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </TechnicalDetails>
      )}
    </div>
  )
}
