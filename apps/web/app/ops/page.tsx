'use client'

import React, { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Lock,
  Play,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react'
import Link from 'next/link'
import { useDemo } from '@/components/DemoContext'
import { MarkdownView } from '@/components/MarkdownView'
import { PageIntro } from '@/components/PageIntro'
import {
  riskTone,
  runStatusTone,
  SourceBanner,
  StatusBadge,
} from '@/components/StatusBadge'
import { TechnicalDetails } from '@/components/TechnicalDetails'
import { TraceTimeline } from '@/components/TraceTimeline'
import { apiFetch } from '@/lib/client-api'
import {
  getPendingToolLabel,
  getRiskLabel,
  getRunStatusLabel,
} from '@/lib/plain-language'
import type { AgentRun, Ticket } from '@/lib/types'

export default function OpsConsolePage() {
  const { profile, agentConfig } = useDemo()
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
    setSelectedTicketId('')
    setActiveRun(null)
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
      setFeedback({ tone: 'rose', text: 'Could not load tickets. Check that the backend is running and try again.' })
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
          text: data.error?.message ?? `Analysis failed (HTTP ${res.status}).`,
        })
        return
      }
      setActiveRun(data)
      setRuns((prev) => [...prev.filter((r) => r.run_id !== data.run_id), data])
      setSource(data._source ?? source)
      if (data.status === 'blocked') {
        setFeedback({
          tone: 'rose',
          text: 'Blocked a prompt trick in this message before it reached the AI.',
        })
      } else if (data.status === 'interrupted') {
        setFeedback({
          tone: 'amber',
          text: `Paused for manager approval: ${getPendingToolLabel(data.pending_action?.tool)}.`,
        })
      }
    } catch {
      setFeedback({ tone: 'rose', text: 'Could not run ticket analysis. Try again.' })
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
          `Denied (HTTP ${res.status})`
        setFeedback({
          tone: 'rose',
          text:
            res.status === 403
              ? 'Not allowed for Support agent. Switch to Acme FinOps — Manager in the top bar to approve.'
              : `Request denied: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`,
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
            ? `Approved by ${profile.tenantName} Manager. Action completed.`
            : 'Rejected. No refund or account change was made.',
      })
    } catch {
      setFeedback({ tone: 'rose', text: 'Could not submit your decision. Try again.' })
    } finally {
      setDeciding(false)
    }
  }

  const roleHint = profile.isIsolationTenant
    ? `You are viewing ${profile.tenantName}. None of Acme FinOps’s tickets appear here, proving company data stays separated.`
    : profile.role === 'approver'
      ? `You are viewing ${profile.tenantName} as a Manager. You can approve or reject paused actions.`
      : `You are viewing ${profile.tenantName} as a Support agent. You can analyze tickets, while approvals require switching to Manager in the top bar.`

  return (
    <div className="space-y-6 animate-enter">
      <SourceBanner source={source} />

      <PageIntro
        title="Support Queue"
        description="Pick a customer ticket, let the assistant draft a reply with private data hidden, and approve or reject sensitive actions."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              tone={
                profile.isIsolationTenant
                  ? 'indigo'
                  : profile.role === 'approver'
                    ? 'teal'
                    : 'zinc'
              }
              icon={<ShieldCheck className="h-3.5 w-3.5 shrink-0" />}
            >
              {profile.roleLabel}
            </StatusBadge>
            <Link
              href="/agents"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--md-surface-container-low)]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent)]" />
              Limit: ₹{agentConfig.refundApprovalLimitInr.toLocaleString('en-IN')}
            </Link>
          </div>
        }
      />

      {/* Quiet role orientation note */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs leading-relaxed text-[var(--text-secondary)]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
        <span>{roleHint}</span>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left: Ticket Queue */}
        <div className="xl:col-span-4">
          <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                {profile.tenantName} tickets
              </span>
              <span className="text-xs tabular-nums text-[var(--text-secondary)]">
                {tickets.length}
              </span>
            </div>

            {loading ? (
              <div className="p-6 text-center text-xs text-[var(--text-secondary)]">
                Loading tickets…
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
                      className={`w-full px-4 py-3.5 text-left transition-colors ${
                        selected
                          ? 'bg-[var(--accent-soft)]'
                          : 'hover:bg-[var(--bg-muted)]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[var(--text-secondary)]">
                          {t.customer_name?.replace(' (Synthetic)', '') || t.order_id}
                        </span>
                        {ticketRun ? (
                          <StatusBadge tone={runStatusTone(ticketRun.status)}>
                            {getRunStatusLabel(ticketRun.status)}
                          </StatusBadge>
                        ) : (
                          <StatusBadge tone="zinc">Open</StatusBadge>
                        )}
                      </div>
                      <div className="mt-1 line-clamp-2 text-[13px] font-semibold text-[var(--text-primary)]">
                        {t.subject}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                        {typeof t.amount_inr === 'number' && (
                          <span className="font-medium tabular-nums text-[var(--text-primary)]">
                            ₹{t.amount_inr.toLocaleString('en-IN')}
                          </span>
                        )}
                        {t.tags?.includes('injection-test') && (
                          <StatusBadge tone="rose">Prompt trick</StatusBadge>
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Ticket Detail + Approval + Steps */}
        <div className="space-y-5 xl:col-span-8">
          {!selectedTicket ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-10 text-center text-sm text-[var(--text-secondary)]">
              Choose a ticket on the left to inspect its message and run the assistant.
            </div>
          ) : (
            <>
              {/* Ticket Summary Card */}
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {typeof selectedTicket.amount_inr === 'number' && (
                        <StatusBadge tone="zinc">
                          ₹{selectedTicket.amount_inr.toLocaleString('en-IN')}
                        </StatusBadge>
                      )}
                      {selectedTicket.kyc_status && (
                        <StatusBadge
                          tone={selectedTicket.kyc_status === 'verified' ? 'emerald' : 'amber'}
                        >
                          {selectedTicket.kyc_status === 'verified'
                            ? 'ID verified'
                            : 'Needs ID check'}
                        </StatusBadge>
                      )}
                      {activeRun?.risk_tier && (
                        <StatusBadge tone={riskTone(activeRun.risk_tier)}>
                          {getRiskLabel(activeRun.risk_tier)}
                        </StatusBadge>
                      )}
                    </div>
                    <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
                      {selectedTicket.subject}
                    </h2>
                    <p className="max-w-[65ch] text-sm leading-relaxed text-[var(--text-secondary)]">
                      {selectedTicket.body}
                    </p>
                  </div>

                  <button
                    type="button"
                    data-testid="run-triage-btn"
                    onClick={handleRunTriage}
                    disabled={triaging}
                    className="m3-morph-btn inline-flex shrink-0 items-center gap-2 bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-on)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    {triaging ? 'Analyzing…' : 'Analyze ticket'}
                  </button>
                </div>

                {feedback && (
                  <div
                    data-testid="ops-feedback"
                    className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                      feedback.tone === 'emerald'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200'
                        : feedback.tone === 'amber'
                          ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200'
                          : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200'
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

                <TechnicalDetails label="Technical details (ticket and order IDs)">
                  <div className="flex flex-wrap gap-x-6 gap-y-1 font-mono text-[11px]">
                    <span>ticket_id: {selectedTicket.id}</span>
                    <span>order_id: {selectedTicket.order_id}</span>
                    <span>channel: {selectedTicket.channel}</span>
                    {activeRun && <span>run_id: {activeRun.run_id}</span>}
                  </div>
                </TechnicalDetails>
              </div>

              {/* Manager Approval Pause Card */}
              {activeRun?.status === 'interrupted' && activeRun.pending_action && (
                <div
                  data-testid="hitl-approval-card"
                  className="rounded-2xl border border-amber-300 bg-amber-50/70 p-5 sm:p-6 space-y-4 dark:border-amber-500/35 dark:bg-amber-500/[0.07]"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Lock className="h-4 w-4 text-amber-700 dark:text-amber-300" />
                      <h3 className="text-base font-semibold text-[var(--text-primary)]">
                        Manager approval needed: {getPendingToolLabel(activeRun.pending_action.tool)}
                      </h3>
                      <StatusBadge tone={riskTone(activeRun.pending_action.risk_tier)}>
                        {getRiskLabel(activeRun.pending_action.risk_tier)}
                      </StatusBadge>
                    </div>
                    <p className="max-w-[65ch] text-sm text-[var(--text-secondary)]">
                      {activeRun.pending_action.reason ||
                        activeRun.pending_action.policy_reason ||
                        activeRun.pending_action.rationale ||
                        'This action needs a manager to review and approve before continuing.'}
                    </p>
                  </div>

                  {profile.role === 'agent' && (
                    <div
                      data-testid="policy-lock-banner"
                      className="flex items-start gap-2 rounded-xl border border-rose-200 bg-white/80 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
                    >
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        Support agents cannot approve this action. Switch to{' '}
                        <strong>Acme FinOps — Manager</strong> in the top bar to approve, or click
                        Approve now to see the permission block in action.
                      </span>
                    </div>
                  )}

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Optional note for the record…"
                      className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none focus:border-[var(--accent)]"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-testid="hitl-approve-btn"
                        disabled={deciding}
                        onClick={() => handleDecision('approve')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-60"
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        data-testid="hitl-reject-btn"
                        disabled={deciding}
                        onClick={() => handleDecision('reject')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-50 disabled:opacity-60 dark:border-rose-500/35 dark:text-rose-300 dark:hover:bg-rose-500/15"
                      >
                        <ThumbsDown className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>

                  <TechnicalDetails label="Technical details (proposed action payload)">
                    <div className="space-y-2">
                      <div className="font-mono text-[11px]">
                        tool: <span className="text-[var(--text-primary)]">{activeRun.pending_action.tool}</span>
                      </div>
                      {activeRun.pending_action.policy_note && (
                        <div className="font-mono text-[11px]">
                          policy_note: {activeRun.pending_action.policy_note}
                        </div>
                      )}
                      <pre className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 font-mono text-[11px] text-[var(--text-primary)]">
                        {JSON.stringify(activeRun.pending_action.args, null, 2)}
                      </pre>
                    </div>
                  </TechnicalDetails>
                </div>
              )}

              {/* Step-by-Step Timeline */}
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    What happened step by step
                  </h3>
                  {activeRun && (
                    <StatusBadge tone={runStatusTone(activeRun.status)}>
                      {getRunStatusLabel(activeRun.status)}
                    </StatusBadge>
                  )}
                </div>
                <TraceTimeline trace={activeRun?.trace ?? []} />
              </div>

              {/* Safe Context & Draft Reply */}
              {activeRun && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/50 p-5 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-ink)]">
                      <ShieldCheck className="h-4 w-4" />
                      <span>Safe version sent to the AI</span>
                    </div>
                    <p className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[var(--text-primary)]">
                      {activeRun.redacted_context || '(empty)'}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-2">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      Drafted reply for the customer
                    </div>
                    <div className="text-sm">
                      <MarkdownView content={activeRun.draft_reply || '_No reply drafted yet._'} />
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
