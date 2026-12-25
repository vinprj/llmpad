'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { RefreshCw, Search, ShieldCheck } from 'lucide-react'
import { useDemo } from '@/components/DemoContext'
import { M3Chip } from '@/components/m3/ExpressiveControls'
import { PageIntro } from '@/components/PageIntro'
import { actionTone, entityTone, SourceBanner, StatusBadge } from '@/components/StatusBadge'
import { TechnicalDetails } from '@/components/TechnicalDetails'
import { apiFetch } from '@/lib/client-api'
import { getActionLabel, getEntityLabel } from '@/lib/plain-language'
import type { AuditEvent, AuditResponse } from '@/lib/types'

export default function AuditPage() {
  const { profile } = useDemo()
  const [events, setEvents] = useState<AuditEvent[]>([])
  const [source, setSource] = useState<string>('live')
  const [loading, setLoading] = useState(true)
  const [actionFilter, setActionFilter] = useState<'all' | 'redacted' | 'blocked' | 'forwarded'>('all')
  const [blockedOnly, setBlockedOnly] = useState(false)
  const [query, setQuery] = useState('')
  const [showTechCols, setShowTechCols] = useState(false)

  const loadAudit = useCallback(async () => {
    setLoading(true)
    try {
      const res = await apiFetch(
        `/api/audit?tenant_id=${encodeURIComponent(profile.tenantId)}&limit=50`,
        profile
      )
      const data = (await res.json()) as AuditResponse
      setEvents(Array.isArray(data.events) ? data.events : [])
      setSource(data._source ?? 'live')
    } finally {
      setLoading(false)
    }
  }, [profile])

  useEffect(() => {
    loadAudit()
  }, [loadAudit])

  const filtered = useMemo(() => {
    return events.filter((ev) => {
      if (actionFilter !== 'all' && ev.action !== actionFilter) return false
      if (blockedOnly && !ev.injection_blocked) return false
      if (query.trim()) {
        const q = query.trim().toLowerCase()
        return (
          ev.request_id.toLowerCase().includes(q) ||
          ev.endpoint.toLowerCase().includes(q) ||
          ev.provider.toLowerCase().includes(q) ||
          getActionLabel(ev.action).toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [events, actionFilter, blockedOnly, query])

  const totalBlocked = events.filter((e) => e.injection_blocked).length
  const totalEntities = events.reduce(
    (sum, e) => sum + Object.values(e.entity_counts ?? {}).reduce<number>((a, b) => a + (b ?? 0), 0),
    0
  )
  const avgLatency = events.length
    ? (events.reduce((s, e) => s + e.latency_ms, 0) / events.length).toFixed(1)
    : '0.0'

  return (
    <div className="space-y-6 animate-enter">
      <SourceBanner source={source} />

      <PageIntro
        title="Activity Log"
        description={`A privacy-safe record of every message checked for ${profile.tenantName}. Switch companies in the top bar to see each company’s own history.`}
        action={
          <button
            type="button"
            onClick={loadAudit}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-muted)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      {/* Plain-English Privacy Promise */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3 text-xs leading-relaxed text-[var(--accent-ink)]">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          <strong>Zero raw PII stored.</strong> This log only saves counts (for example, “1 Aadhaar
          hidden”), timing, and whether a message was allowed or blocked — never actual customer
          numbers.
        </span>
      </div>

      {/* Flat Summary Row */}
      <div className="grid grid-cols-2 gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 lg:grid-cols-4">
        <div>
          <div className="text-xs text-[var(--text-secondary)]">Requests checked</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {events.length}
          </div>
        </div>
        <div>
          <div className="text-xs text-[var(--text-secondary)]">Details hidden</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-[var(--accent-ink)]">
            {totalEntities}
          </div>
        </div>
        <div>
          <div className="text-xs text-[var(--text-secondary)]">Tricks blocked</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
            {totalBlocked}
          </div>
        </div>
        <div>
          <div className="text-xs text-[var(--text-secondary)]">Average speed</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {avgLatency} ms
          </div>
        </div>
      </div>

      {/* Clean Filter Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--text-secondary)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search activity…"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none focus:border-[var(--accent)]"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value as typeof actionFilter)}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          aria-label="Filter by outcome"
        >
          <option value="all">All outcomes</option>
          <option value="redacted">Private info hidden</option>
          <option value="forwarded">Passed safely</option>
          <option value="blocked">Blocked trick</option>
        </select>

        <M3Chip
          label="Blocked only"
          selected={blockedOnly}
          tone="danger"
          onClick={() => setBlockedOnly((v) => !v)}
        />

        <M3Chip
          label="Technical columns"
          selected={showTechCols}
          onClick={() => setShowTechCols((v) => !v)}
        />
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 text-xs font-medium text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Result</th>
                <th className="px-4 py-3">Details hidden</th>
                <th className="px-4 py-3">Speed</th>
                {showTechCols && (
                  <>
                    <th className="px-4 py-3">Request ID</th>
                    <th className="px-4 py-3">Endpoint</th>
                    <th className="px-4 py-3">Risk</th>
                    <th className="px-4 py-3">Provider</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {loading ? (
                <tr>
                  <td
                    colSpan={showTechCols ? 8 : 4}
                    className="px-4 py-10 text-center text-[var(--text-secondary)]"
                  >
                    Loading activity log…
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={showTechCols ? 8 : 4}
                    className="px-4 py-10 text-center text-[var(--text-secondary)]"
                  >
                    No matching entries for {profile.tenantName}.
                  </td>
                </tr>
              ) : (
                filtered.map((ev) => {
                  const counts = Object.entries(ev.entity_counts ?? {}).filter(([, n]) => (n ?? 0) > 0)
                  return (
                    <tr key={ev.id} className="hover:bg-[var(--bg-muted)]/40">
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-[var(--text-secondary)]">
                        {new Date(ev.ts).toLocaleTimeString()}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <StatusBadge tone={actionTone(ev.action)}>
                          {getActionLabel(ev.action)}
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3">
                        {counts.length === 0 ? (
                          <span className="text-[var(--text-secondary)]">None</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {counts.map(([k, v]) => (
                              <StatusBadge key={k} tone={entityTone(k)}>
                                {v} {getEntityLabel(k)}
                              </StatusBadge>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-[var(--text-secondary)]">
                        {ev.latency_ms.toFixed(1)} ms
                      </td>
                      {showTechCols && (
                        <>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px]">
                            {ev.request_id}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px]">
                            {ev.endpoint}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] tabular-nums">
                            <span
                              className={
                                ev.injection_blocked
                                  ? 'font-semibold text-rose-600 dark:text-rose-400'
                                  : ''
                              }
                            >
                              {ev.risk_score.toFixed(2)}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px]">
                            {ev.provider}
                          </td>
                        </>
                      )}
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <TechnicalDetails label="Technical details (tenant scoping)">
        <div className="font-mono text-[11px]">
          tenant_id: {profile.tenantId} · fields logged: entity_counts, risk_score,
          injection_blocked, provider, latency_ms, action
        </div>
      </TechnicalDetails>
    </div>
  )
}
