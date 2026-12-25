'use client'

import React, { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  Play,
  ShieldAlert,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react'
import { useDemo } from '@/components/DemoContext'
import { MarkdownView } from '@/components/MarkdownView'
import {
  riskTone,
  runStatusTone,
  SourceBanner,
  StatusBadge,
} from '@/components/StatusBadge'
import { TraceTimeline } from '@/components/TraceTimeline'
import { apiFetch } from '@/lib/client-api'
import type { AgentRun, Ticket } from '@/lib/types'

export default function OpsConsolePage() {
  const { profile } = useDemo()
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [runs, setRuns] = useState<AgentRun[]>([])
  const [selectedTicketId, setSelectedTicketId] = useState<string>('')
  const [activeRun, setActiveRun] = useState<AgentRun | null>(null)
  const [source, setSource] = useState<string>('live')
  const [loading, setLoading] = useState(true)
  const [triaging, setTriaging] = useState(false)
  const [deciding, setDeciding] = useState(false)
  const [comment, setComment] = useState('')
  const [feedback, setFeedback] = useState<{ tone: 'emerald' | 'rose' | 'amber'; text: string } | null>(null)

  const loadWorkspace = useCallback(async () => {
    setLoading(true)
    setFeedback(null)
    try {
      const [tRes, rRes] = await Promise.all([
        apiFetch(`/api/tickets?tenant_id=${encodeURIComponent(profile.tenantId)}`, profile),
        apiFetch(`/api/runs?tenant_id=${encodeURIComponent(profile.tenantId)}`, profile),
      ])
      const tData = await tRes.json().catch(() => ({ tickets: [] }))
      const rData = await rRes.json().catch(() => ({ runs: [] }))
      const nextTickets: Ticket[] = Array.isArray(tData.tickets) ? tData.tickets : []
      const nextRuns: AgentRun[] = Array.isArray(rData.runs) ? rData.runs : []

      setTickets(nextTickets)
      setRuns(nextRuns)
      setSource(tData._source ?? rData._source ?? 'live')
      setSelectedTicketId(nextTickets[0]?.id ?? '')

      const matchingRun = nextTickets[0]
        ? nextRuns.find((r) => r.ticket_id === nextTickets[0].id) ?? null
        : null
      setActiveRun(matchingRun)
    } catch {
      setFeedback({ tone: 'rose', text: 'Unable to load tenant tickets.' })
    } finally {
      setLoading(false)
    }
  }, [profile])

  useEffect(() => {
    loadWorkspace()
  }, [loadWorkspace])

  const selectedTicket = tickets.find((t) => t.id === selectedTicketId) ?? null

  const handleSelectTicket = (ticketId: string) => {
    setSelectedTicketId(ticketId)
    setFeedback(null)
    setComment('')
    const latestRun = [...runs]
      .reverse()
      .find((r) => r.ticket_id === ticketId) ?? null
    setActiveRun(latestRun)
  }

  const handleRunTriage = async () => {
    if (!selectedTicket) return
    setTriaging(true)
    setFeedback(null)
    try {
      const res = await apiFetch('/api/runs', profile, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticket_id: selectedTicket.id,
          tenant_id: profile.tenantId,
        }),
      })
      const data = (await res.json()) as AgentRun & { error?: { message?: string } }
      if (!res.ok) {
        setFeedback({
          tone: 'rose',
          text: data.error?.message ?? `Triage failed with HTTP ${res.status}`,
        })
        return
      }
      setActiveRun(data)
      setRuns((prev) => [...prev.filter((r) => r.run_id !== data.run_id), data])
      setSource(data._source ?? source)
      if (data.status === 'blocked') {
        setFeedback({
          tone: 'rose',
          text: 'Injection guard blocked execution before reaching the LLM.',
        })
      } else if (data.status === 'interrupted') {
        setFeedback({
          tone: 'amber',
          text: `Paused at LangGraph HITL interrupt() for \`${data.pending_action?.tool ?? 'write_tool'}\`.`,
        })
      }
    } catch {
      setFeedback({ tone: 'rose', text: 'Failed to trigger agent triage.' })
    } finally {
      setTriaging(false)
    }
  }

  const handleDecision = async (decision: 'approve' | 'reject') => {
    if (!activeRun) return
    setDeciding(true)
    setFeedback(null)
    try {
      const res = await apiFetch(`/api/runs/${encodeURIComponent(activeRun.run_id)}/resume`, profile, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, comment: comment.trim() }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const msg =
          data?.error?.message ??
          data?.detail?.message ??
          data?.detail ??
          `Request denied (HTTP ${res.status})`
        setFeedback({
          tone: 'rose',
          text: `HTTP ${res.status}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`,
        })
        return
      }
      const updated = data as AgentRun
      setActiveRun(updated)
      setRuns((prev) => prev.map((r) => (r.run_id === updated.run_id ? updated : r)))
      setComment('')
      setFeedback({
        tone: decision === 'approve' ? 'emerald' : 'amber',
        text:
          decision === 'approve'
            ? `Approved and executed by ${profile.userId}.`
            : `Rejected by ${profile.userId}. No write action executed.`,
      })
    } catch {
      setFeedback({ tone: 'rose', text: 'Failed to submit HITL decision.' })
    } finally {
      setDeciding(false)
    }
  }

  return (
    <div className="space-y-5 animate-enter">
      <SourceBanner source={source} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight">
            Multi-Tenant Ops Agent Queue
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Showing tickets strictly scoped to{' '}
            <strong className="text-[var(--text-primary)]">{profile.tenantName}</strong> (
            <code className="font-mono text-[11px]">{profile.tenantId}</code>). Switch tenants in
            the top bar to verify RLS isolation.
          </p>
        </div>
        <StatusBadge tone={profile.isIsolationTenant ? 'indigo' : profile.role === 'approver' ? 'emerald' : 'amber'} dot>
          {profile.role === 'agent' ? 'Read-Only Agent (HITL locked)' : profile.roleLabel}
        </StatusBadge>
      </div>

      <div className="grid gap-5 xl:grid-cols-12">
        {/* Left: Tenant-Scoped Ticket Queue */}
        <div className="space-y-3 xl:col-span-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
              <span className="text-xs font-semibold">
                Ticket Queue ({tickets.length})
              </span>
              <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                {profile.tenantSlug}
              </span>
            </div>

            {loading ? (
              <div className="p-6 text-center text-xs text-[var(--text-secondary)]">
                Loading scoped tickets…
              </div>
            ) : tickets.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--text-secondary)]">
                No tickets found for {profile.tenantName}.
              </div>
            ) : (
              <div data-testid="ticket-list" className="divide-y divide-[var(--border-subtle)]">
                {tickets.map((t) => {
                  const selected = t.id === selectedTicketId
                  const ticketRun = [...runs].reverse().find((r) => r.ticket_id === t.id)
                  return (
                    <button
                      key={t.id}
                      type="button"
                      data-testid={`ticket-${t.id}`}
                      onClick={() => handleSelectTicket(t.id)}
                      className={`w-full px-4 py-3 text-left transition-colors ${
                        selected
                          ? 'bg-amber-500/[0.08] border-l-2 border-l-amber-500'
                          : 'hover:bg-[var(--bg-muted)]/60 border-l-2 border-l-transparent'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                          {t.id} · {t.order_id}
                        </span>
                        {ticketRun ? (
                          <StatusBadge tone={runStatusTone(ticketRun.status)}>
                            {ticketRun.status}
                          </StatusBadge>
                        ) : (
                          <StatusBadge tone="zinc">{t.status ?? 'open'}</StatusBadge>
                        )}
                      </div>
                      <div className="mt-1 line-clamp-2 text-xs font-semibold text-[var(--text-primary)]">
                        {t.subject}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                        {typeof t.amount_inr === 'number' && (
                          <span className="font-mono font-medium text-[var(--text-primary)]">
                            ₹{t.amount_inr.toLocaleString('en-IN')}
                          </span>
                        )}
                        <span>{t.channel}</span>
                        {t.tags?.includes('injection-test') && (
                          <StatusBadge tone="rose">injection</StatusBadge>
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Ticket Detail + LangGraph Trace + HITL Approval */}
        <div className="space-y-4 xl:col-span-8">
          {!selectedTicket ? (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center text-sm text-[var(--text-secondary)]">
              Select a ticket from the queue to inspect context and run LangGraph triage.
            </div>
          ) : (
            <>
              {/* Ticket Header Card */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-[var(--text-secondary)]">
                        {selectedTicket.id}
                      </span>
                      <StatusBadge tone="zinc">{selectedTicket.order_id}</StatusBadge>
                      {selectedTicket.kyc_status && (
                        <StatusBadge
                          tone={selectedTicket.kyc_status === 'verified' ? 'emerald' : 'amber'}
                        >
                          KYC: {selectedTicket.kyc_status}
                        </StatusBadge>
                      )}
                      {activeRun?.risk_tier && (
                        <StatusBadge tone={riskTone(activeRun.risk_tier)}>
                          risk: {activeRun.risk_tier}
                        </StatusBadge>
                      )}
                    </div>
                    <h2 className="font-display text-lg font-bold tracking-tight">
                      {selectedTicket.subject}
                    </h2>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {selectedTicket.body}
                    </p>
                  </div>

                  <button
                    type="button"
                    data-testid="run-triage-btn"
                    onClick={handleRunTriage}
                    disabled={triaging}
                    className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-amber-400 disabled:opacity-60"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    {triaging ? 'Running LangGraph…' : 'Run Triage'}
                  </button>
                </div>

                {feedback && (
                  <div
                    data-testid="ops-feedback"
                    className={`mt-4 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs ${
                      feedback.tone === 'emerald'
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : feedback.tone === 'amber'
                          ? 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                          : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {feedback.tone === 'emerald' ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    ) : feedback.tone === 'amber' ? (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    ) : (
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    )}
                    <span>{feedback.text}</span>
                  </div>
                )}
              </div>

              {/* HITL Approval Gate Card */}
              {activeRun?.status === 'interrupted' && activeRun.pending_action && (
                <div
                  data-testid="hitl-approval-card"
                  className="rounded-xl border border-amber-500/40 bg-amber-500/[0.06] p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Lock className="h-4 w-4 text-amber-500" />
                        <span className="font-display text-sm font-bold">
                          HITL Approval Required —{' '}
                          <code className="font-mono text-amber-600 dark:text-amber-400">
                            {activeRun.pending_action.tool}
                          </code>
                        </span>
                        <StatusBadge tone={riskTone(activeRun.pending_action.risk_tier)}>
                          {activeRun.pending_action.risk_tier} risk
                        </StatusBadge>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {activeRun.pending_action.reason}
                      </p>
                      {activeRun.pending_action.policy_note && (
                        <p className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
                          {activeRun.pending_action.policy_note}
                        </p>
                      )}
                    </div>
                  </div>

                  <pre className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 font-mono text-[11px] text-[var(--text-primary)]">
                    {JSON.stringify(activeRun.pending_action.args, null, 2)}
                  </pre>

                  {profile.role === 'agent' && (
                    <div
                      data-testid="policy-lock-banner"
                      className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
                    >
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                      <span>
                        <strong>Policy Lock:</strong> Current role is <code>agent</code> (Read-Only).
                        Clicking <em>Approve</em> will return HTTP 403 <code>policy_denied</code>.
                        Switch to <strong>Acme FinOps — Approver</strong> to execute.
                      </span>
                    </div>
                  )}

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Optional approver comment or audit note…"
                      className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs outline-none focus:border-amber-500"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-testid="hitl-approve-btn"
                        disabled={deciding}
                        onClick={() => handleDecision('approve')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-60"
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        data-testid="hitl-reject-btn"
                        disabled={deciding}
                        onClick={() => handleDecision('reject')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-300 transition-colors hover:bg-rose-500/20 disabled:opacity-60"
                      >
                        <ThumbsDown className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Trace Timeline */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold tracking-tight">
                    LangGraph + MCP Execution Trace
                  </h3>
                  {activeRun && (
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                        {activeRun.run_id}
                      </span>
                      <StatusBadge tone={runStatusTone(activeRun.status)}>
                        {activeRun.status}
                      </StatusBadge>
                    </div>
                  )}
                </div>
                <TraceTimeline trace={activeRun?.trace ?? []} />
              </div>

              {/* Redacted Context & Drafted Reply */}
              {activeRun && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                    <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      <ShieldCheck className="h-4 w-4" />
                      Redacted Context Sent to LLM
                    </div>
                    <pre className="whitespace-pre-wrap break-words rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 font-mono text-[11px] leading-relaxed">
                      {activeRun.redacted_context || '(empty)'}
                    </pre>
                  </div>

                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                    <div className="mb-2 text-xs font-semibold">Drafted Ops Reply</div>
                    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                      <MarkdownView content={activeRun.draft_reply || '_No reply drafted._'} />
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
