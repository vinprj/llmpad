'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  Activity,
  BarChart3,
  Clock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react'
import { useDemo } from '@/components/DemoContext'
import {
  M3Button,
  M3Chip,
  M3LinearProgress,
  M3ShapeLoader,
} from '@/components/m3/ExpressiveControls'
import { PageIntro } from '@/components/PageIntro'
import { entityTone, SourceBanner, StatusBadge } from '@/components/StatusBadge'
import { TechnicalDetails } from '@/components/TechnicalDetails'
import { apiFetch } from '@/lib/client-api'
import { getEntityLabel } from '@/lib/plain-language'
import type { AuditEvent, AuditResponse } from '@/lib/types'

const MONTHLY_REQUEST_QUOTA = 5000
const MONTHLY_TOKEN_QUOTA = 2500000
const MONTHLY_PII_QUOTA = 10000

const ALERT_THRESHOLDS = [50, 75, 90]

export default function UsagePage() {
  const { profile, agentConfig, showToast } = useDemo()
  const [events, setEvents] = useState<AuditEvent[]>([])
  const [source, setSource] = useState<string>('live')
  const [loading, setLoading] = useState(true)
  const [alertAt, setAlertAt] = useState<number>(75)

  const loadUsage = useCallback(async () => {
    setLoading(true)
    try {
      const res = await apiFetch(
        `/api/audit?tenant_id=${encodeURIComponent(profile.tenantId)}&limit=200`,
        profile
      )
      const data = (await res.json()) as AuditResponse
      setEvents(Array.isArray(data.events) ? data.events : [])
      setSource(data._source ?? 'live')
    } catch {
      setEvents([])
      setSource('demo')
    } finally {
      setLoading(false)
    }
  }, [profile])

  useEffect(() => {
    loadUsage()
  }, [loadUsage])

  const stats = useMemo(() => {
    const requests = events.length
    const blocked = events.filter((e) => e.injection_blocked).length
    const avgLatency = requests
      ? events.reduce((sum, e) => sum + e.latency_ms, 0) / requests
      : 0

    const byEntity: Record<string, number> = {}
    let totalEntities = 0
    for (const ev of events) {
      for (const [k, v] of Object.entries(ev.entity_counts ?? {})) {
        const count = Number(v ?? 0)
        if (count > 0) {
          byEntity[k] = (byEntity[k] ?? 0) + count
          totalEntities += count
        }
      }
    }

    // Estimate tokens conservatively based on typical redacted support turn size (~420 tokens/req)
    const estimatedTokens = requests * 420

    // Bucket recent events into 7 labeled bars for visual trend
    const now = new Date()
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(now)
      d.setDate(now.getDate() - (6 - i))
      return {
        key: d.toISOString().slice(0, 10),
        label: d.toLocaleDateString('en-IN', { weekday: 'short' }),
        count: 0,
        blocked: 0,
      }
    })
    const dayMap = new Map(days.map((d) => [d.key, d]))
    for (const ev of events) {
      const k = ev.ts?.slice(0, 10)
      const bucket = k ? dayMap.get(k) : undefined
      if (bucket) {
        bucket.count += 1
        if (ev.injection_blocked) bucket.blocked += 1
      }
    }

    // If all timestamps are older than 7 days, fall back to evenly grouped sequence buckets
    const hasRecent = days.some((d) => d.count > 0)
    if (!hasRecent && requests > 0) {
      events.forEach((ev, idx) => {
        const bucket = days[idx % days.length]
        bucket.count += 1
        if (ev.injection_blocked) bucket.blocked += 1
      })
    }

    const maxDay = Math.max(1, ...days.map((d) => d.count))

    return {
      requests,
      blocked,
      avgLatency,
      totalEntities,
      estimatedTokens,
      byEntity: Object.entries(byEntity).sort((a, b) => b[1] - a[1]),
      days,
      maxDay,
    }
  }, [events])

  const reqPct = Math.min(100, (stats.requests / MONTHLY_REQUEST_QUOTA) * 100)
  const tokPct = Math.min(100, (stats.estimatedTokens / MONTHLY_TOKEN_QUOTA) * 100)
  const piiPct = Math.min(100, (stats.totalEntities / MONTHLY_PII_QUOTA) * 100)

  const toneForPct = (pct: number) =>
    pct >= 90 ? 'rose' : pct >= alertAt ? 'amber' : 'accent'

  return (
    <div className="space-y-8 animate-enter">
      <SourceBanner source={source} />

      <PageIntro
        title="Usage & Quotas"
        description={`Track live privacy scans, blocked prompt tricks, and estimated token usage for ${profile.tenantName}.`}
        action={
          <M3Button
            type="button"
            variant="outlined"
            size="sm"
            onClick={loadUsage}
            disabled={loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </M3Button>
        }
      />

      {loading ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-16">
          <M3ShapeLoader size={36} label="Loading usage metrics" />
          <span className="text-xs text-[var(--text-secondary)]">
            Calculating usage from activity logs…
          </span>
        </div>
      ) : (
        <>
          {/* Headline Live Counters */}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Requests scanned</span>
                <Activity className="h-4 w-4 text-[var(--accent)]" />
              </div>
              <div className="text-3xl font-bold tabular-nums text-[var(--text-primary)]">
                {stats.requests.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                From live audit records
              </div>
            </div>

            <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Private details hidden</span>
                <ShieldCheck className="h-4 w-4 text-[var(--accent)]" />
              </div>
              <div className="text-3xl font-bold tabular-nums text-[var(--accent-ink)]">
                {stats.totalEntities.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Aadhaar, PAN, UPI &amp; phones
              </div>
            </div>

            <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Prompt tricks blocked</span>
                <ShieldAlert className="h-4 w-4 text-rose-600 dark:text-rose-400" />
              </div>
              <div className="text-3xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
                {stats.blocked.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Stopped before the AI model
              </div>
            </div>

            <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Avg scan speed</span>
                <Clock className="h-4 w-4 text-[var(--accent)]" />
              </div>
              <div className="text-3xl font-bold tabular-nums text-[var(--text-primary)]">
                {stats.avgLatency.toFixed(1)}
                <span className="ml-1 text-sm font-normal text-[var(--text-secondary)]">ms</span>
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Est. {stats.estimatedTokens.toLocaleString('en-IN')} tokens
              </div>
            </div>
          </section>

          {/* Monthly Quota Meters */}
          <section className="rounded-3xl bg-[var(--md-surface-container-low)] p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Monthly plan quotas
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Reference limits for {profile.tenantName}. Warning color triggers at {alertAt}%
                  utilization.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {ALERT_THRESHOLDS.map((pct) => (
                  <M3Chip
                    key={pct}
                    label={`Alert ${pct}%`}
                    selected={alertAt === pct}
                    onClick={() => {
                      setAlertAt(pct)
                      showToast(`Quota alert set to ${pct}%`)
                    }}
                  />
                ))}
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <div className="rounded-2xl bg-[var(--bg-surface)] p-4 space-y-3">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-semibold text-[var(--text-primary)]">Requests</span>
                  <span className="tabular-nums text-[var(--text-secondary)]">
                    {stats.requests.toLocaleString('en-IN')} / {MONTHLY_REQUEST_QUOTA.toLocaleString('en-IN')}
                  </span>
                </div>
                <M3LinearProgress
                  value={stats.requests}
                  max={MONTHLY_REQUEST_QUOTA}
                  tone={toneForPct(reqPct)}
                  label="Monthly requests quota"
                />
              </div>

              <div className="rounded-2xl bg-[var(--bg-surface)] p-4 space-y-3">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-semibold text-[var(--text-primary)]">
                    Estimated tokens
                  </span>
                  <span className="tabular-nums text-[var(--text-secondary)]">
                    {stats.estimatedTokens.toLocaleString('en-IN')} / {(MONTHLY_TOKEN_QUOTA / 1000000).toFixed(1)}M
                  </span>
                </div>
                <M3LinearProgress
                  value={stats.estimatedTokens}
                  max={MONTHLY_TOKEN_QUOTA}
                  tone={toneForPct(tokPct)}
                  label="Monthly estimated token quota"
                />
              </div>

              <div className="rounded-2xl bg-[var(--bg-surface)] p-4 space-y-3">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-semibold text-[var(--text-primary)]">
                    Masked details
                  </span>
                  <span className="tabular-nums text-[var(--text-secondary)]">
                    {stats.totalEntities.toLocaleString('en-IN')} / {MONTHLY_PII_QUOTA.toLocaleString('en-IN')}
                  </span>
                </div>
                <M3LinearProgress
                  value={stats.totalEntities}
                  max={MONTHLY_PII_QUOTA}
                  tone={toneForPct(piiPct)}
                  label="Monthly masked entity quota"
                />
              </div>
            </div>
          </section>

          {/* Daily Activity Bars & Entity Breakdown */}
          <div className="grid gap-5 lg:grid-cols-12">
            <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 lg:col-span-7 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
                    <BarChart3 className="h-4 w-4 text-[var(--accent)]" />
                    <span>Recent activity trend</span>
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Requests grouped across 7 intervals (active engine: {agentConfig.provider}).
                  </p>
                </div>
              </div>

              <div className="flex h-44 items-end gap-2.5 pt-4">
                {stats.days.map((day) => {
                  const totalH = day.count === 0 ? 6 : Math.max(14, (day.count / stats.maxDay) * 100)
                  const blockedShare = day.count === 0 ? 0 : (day.blocked / day.count) * 100
                  return (
                    <div
                      key={day.key}
                      className="group flex flex-1 flex-col items-center gap-2 h-full justify-end"
                      title={`${day.label}: ${day.count} total, ${day.blocked} blocked`}
                    >
                      <span className="text-[11px] font-medium tabular-nums text-[var(--text-secondary)] opacity-0 transition-opacity group-hover:opacity-100">
                        {day.count}
                      </span>
                      <div
                        className="relative flex w-full max-w-[44px] flex-col justify-end overflow-hidden rounded-2xl bg-[var(--accent-soft)] transition-[height] duration-500 ease-[var(--ease-expressive)]"
                        style={{ height: `${totalH}%` }}
                      >
                        <div
                          className="w-full rounded-t-xl bg-[var(--accent)] transition-all duration-300"
                          style={{ height: `${Math.max(18, 100 - blockedShare)}%` }}
                        />
                        {blockedShare > 0 && (
                          <div
                            className="w-full bg-rose-500/80"
                            style={{ height: `${blockedShare}%` }}
                          />
                        )}
                      </div>
                      <span className="text-[11px] text-[var(--text-secondary)]">{day.label}</span>
                    </div>
                  )
                })}
              </div>
            </section>

            <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 lg:col-span-5 space-y-4">
              <div className="space-y-0.5">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Hidden detail types
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Counts only — zero raw customer values stored.
                </p>
              </div>

              {stats.byEntity.length === 0 ? (
                <div className="rounded-2xl bg-[var(--md-surface-container-low)] p-6 text-center text-xs text-[var(--text-secondary)]">
                  No masked items recorded yet. Try running a sample in the Privacy Sandbox.
                </div>
              ) : (
                <div className="space-y-3.5">
                  {stats.byEntity.map(([type, count]) => (
                    <div key={type} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <StatusBadge tone={entityTone(type)}>
                          {getEntityLabel(type)}
                        </StatusBadge>
                        <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                          {count}
                        </span>
                      </div>
                      <M3LinearProgress
                        value={count}
                        max={stats.totalEntities || 1}
                        height="sm"
                        tone="accent"
                        label={`${getEntityLabel(type)} share`}
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2">
                <Link
                  href="/agents"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-ink)]"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Tune engine and limits
                </Link>
              </div>
            </section>
          </div>

          <TechnicalDetails label="Technical details (estimation note & source)">
            <div className="space-y-1 font-mono text-[11px]">
              <div>source: {source} (GET /api/audit?tenant_id={profile.tenantId}&amp;limit=200)</div>
              <div>
                token_estimate: 420 tokens/request heuristic (replace with provider usage metadata in
                production)
              </div>
              <div>quotas: reference local defaults (enforce per-tenant limits in gateway middleware)</div>
            </div>
          </TechnicalDetails>
        </>
      )}
    </div>
  )
}
