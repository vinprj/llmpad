'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { RefreshCw, Search, ShieldCheck } from 'lucide-react'
import { useDemo } from '@/components/DemoContext'
import { actionTone, entityTone, SourceBanner, StatusBadge } from '@/components/StatusBadge'
import { apiFetch } from '@/lib/client-api'
import type { AuditEvent, AuditResponse } from '@/lib/types'

export default function AuditPage() {
  const { profile } = useDemo()
  const [events, setEvents] = useState<AuditEvent[]>([])
  const [source, setSource] = useState<string>('live')
  const [loading, setLoading] = useState(true)
  const [actionFilter, setActionFilter] = useState<'all' | 'redacted' | 'blocked' | 'forwarded'>('all')
  const [blockedOnly, setBlockedOnly] = useState(false)
  const [query, setQuery] = useState('')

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
          ev.provider.toLowerCase().includes(q)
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
    <div className="space-y-5 animate-enter">
      <SourceBanner source={source} />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight">
            Metadata-Only Gateway Audit Log
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Scoped strictly to <strong className="text-[var(--text-primary)]">{profile.tenantName}</strong>{' '}
            (<code className="font-mono text-[11px]">{profile.tenantId}</code>).
          </p>
        </div>
        <button
          type="button"
          onClick={loadAudit}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-muted)]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Zero-Raw-PII Guarantee Banner */}
      <div className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-3 text-xs text-emerald-700 dark:text-emerald-300">
        <ShieldCheck className="h-5 w-5 shrink-0" />
        <span>
          <strong>Zero Raw PII Stored.</strong> Audit records capture only structural metadata (
          <code className="font-mono">entity_counts</code>, <code className="font-mono">risk_score</code>,{' '}
          <code className="font-mono">injection_blocked</code>, <code className="font-mono">latency_ms</code>,{' '}
          <code className="font-mono">action</code>) — never raw Aadhaar, PAN, UPI, or phone values.
        </span>
      </div>

      {/* Summary Counters */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Events (Active Tenant)</div>
          <div className="mt-1 font-mono text-2xl font-bold">{events.length}</div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Entities Tokenized</div>
          <div className="mt-1 font-mono text-2xl font-bold text-amber-500">{totalEntities}</div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Injections Blocked</div>
          <div className="mt-1 font-mono text-2xl font-bold text-rose-500">{totalBlocked}</div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="text-[11px] text-[var(--text-secondary)]">Mean Latency</div>
          <div className="mt-1 font-mono text-2xl font-bold">{avgLatency} ms</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--text-secondary)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by request_id, endpoint, or provider…"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-1.5 pl-8 pr-3 text-xs outline-none focus:border-amber-500"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value as typeof actionFilter)}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs outline-none focus:border-amber-500"
          aria-label="Filter by action"
        >
          <option value="all">All Actions</option>
          <option value="redacted">redacted</option>
          <option value="forwarded">forwarded</option>
          <option value="blocked">blocked</option>
        </select>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={blockedOnly}
            onChange={(e) => setBlockedOnly(e.target.checked)}
            className="rounded accent-rose-500"
          />
          <span>Injections blocked only</span>
        </label>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Request ID</th>
                <th className="px-4 py-3">Endpoint</th>
                <th className="px-4 py-3">Entity Counts</th>
                <th className="px-4 py-3">Risk</th>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Latency</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[var(--text-secondary)]">
                    Loading audit log…
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[var(--text-secondary)]">
                    No matching audit events for {profile.tenantName}.
                  </td>
                </tr>
              ) : (
                filtered.map((ev) => {
                  const counts = Object.entries(ev.entity_counts ?? {}).filter(([, n]) => (n ?? 0) > 0)
                  return (
                    <tr key={ev.id} className="hover:bg-[var(--bg-muted)]/40">
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-[var(--text-secondary)]">
                        {new Date(ev.ts).toLocaleTimeString()}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px]">
                        {ev.request_id}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px]">
                        {ev.endpoint}
                      </td>
                      <td className="px-4 py-3">
                        {counts.length === 0 ? (
                          <span className="text-[11px] text-[var(--text-secondary)]">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {counts.map(([k, v]) => (
                              <StatusBadge key={k} tone={entityTone(k)}>
                                {k}:{v}
                              </StatusBadge>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px]">
                        <span className={ev.injection_blocked ? 'font-semibold text-rose-500' : ''}>
                          {ev.risk_score.toFixed(2)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px]">
                        {ev.provider}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px]">
                        {ev.latency_ms.toFixed(1)} ms
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <StatusBadge tone={actionTone(ev.action)}>
                          {ev.action}
                        </StatusBadge>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
