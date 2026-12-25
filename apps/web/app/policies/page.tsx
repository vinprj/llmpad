'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { Download, Lock, Plus, ShieldCheck, Trash2, X } from 'lucide-react'
import { useDemo } from '@/components/DemoContext'
import {
  M3Chip,
  M3SegmentedGroup,
  M3Switch,
} from '@/components/m3/ExpressiveControls'
import { PageIntro } from '@/components/PageIntro'
import { StatusBadge } from '@/components/StatusBadge'
import { loadPolicies, savePolicies, type PolicyRule } from '@/lib/tenant-workspace'

const RETENTION_DAYS = [7, 30, 90, 365]

export default function PoliciesPage() {
  const { profile, agentConfig, updateAgentConfig } = useDemo()
  const [policies, setPolicies] = useState<PolicyRule[]>([])
  const [auditRetentionDays, setAuditRetentionDays] = useState<number>(90)
  const [createOpen, setCreateOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [category, setCategory] = useState<PolicyRule['category']>('refund')
  const [requiresApproval, setRequiresApproval] = useState(true)

  useEffect(() => {
    setPolicies(loadPolicies())
  }, [])

  const tenantPolicies = useMemo(
    () => policies.filter((p) => p.tenantId === profile.tenantId),
    [policies, profile.tenantId]
  )

  const persist = (next: PolicyRule[]) => {
    setPolicies(next)
    savePolicies(next)
  }

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !summary.trim()) return
    const item: PolicyRule = {
      id: `pol_${Date.now()}`,
      tenantId: profile.tenantId,
      title: title.trim(),
      category,
      summary: summary.trim(),
      requiresApproval,
      enabled: true,
    }
    persist([item, ...policies])
    setTitle('')
    setSummary('')
    setRequiresApproval(true)
    setCreateOpen(false)
  }

  const handleExport = () => {
    const payload = {
      organization: profile.tenantName,
      tenant_id: profile.tenantId,
      exported_at: new Date().toISOString(),
      vault_ttl_seconds: agentConfig.vaultTtlSeconds,
      audit_retention_days: auditRetentionDays,
      refund_approval_limit_inr: agentConfig.refundApprovalLimitInr,
      policies: tenantPolicies,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `setukavach-policies-${profile.tenantSlug}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-8 animate-enter">
      <PageIntro
        title="Rules & Policies"
        description={`Define the refund, payout, and privacy rules that guide ${profile.tenantName}'s support assistant, plus how long metadata records are kept.`}
        action={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--md-surface-container-low)]"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen((v) => !v)}
              className="m3-morph-btn inline-flex items-center gap-1.5 bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-on)] hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add rule
            </button>
          </div>
        }
      />

      {createOpen && (
        <form
          onSubmit={handleAdd}
          className="rounded-3xl border border-[var(--accent-border)] bg-[var(--md-surface-container-low)] p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Add a company rule
            </h2>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-full p-1.5 text-[var(--text-secondary)] hover:bg-[var(--md-surface-container-high)]"
              aria-label="Close add rule form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Rule title (for example, Express replacement orders)"
            className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none focus:border-[var(--accent)]"
          />
          <textarea
            required
            rows={2}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Describe in plain English when the assistant should draft or pause for approval…"
            className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none focus:border-[var(--accent)]"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <M3SegmentedGroup
              ariaLabel="Policy category"
              value={category}
              onChange={setCategory}
              options={[
                { value: 'refund', label: 'Refund' },
                { value: 'upi', label: 'UPI / Bank' },
                { value: 'fraud', label: 'Fraud' },
                { value: 'privacy', label: 'Privacy' },
              ]}
            />
            <button
              type="submit"
              className="m3-morph-btn bg-[var(--accent)] px-5 py-2 text-xs font-semibold text-[var(--accent-on)] hover:bg-[var(--accent-hover)]"
            >
              Save rule
            </button>
          </div>
          <div className="rounded-2xl bg-[var(--bg-surface)] px-4">
            <M3Switch
              id="new-rule-approval"
              checked={requiresApproval}
              onChange={setRequiresApproval}
              label="Require manager approval"
              description="If turned on, actions matching this rule pause until a Manager signs off."
            />
          </div>
        </form>
      )}

      {/* Company Policy Rules */}
      <section className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between px-6 py-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            {profile.tenantName} rules ({tenantPolicies.length})
          </h2>
          <span className="text-xs text-[var(--text-secondary)]">
            Saved in your browser for demos
          </span>
        </div>

        {tenantPolicies.map((rule) => (
          <div key={rule.id} className="px-6 py-4 flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  {rule.title}
                </span>
                <StatusBadge tone="zinc">{rule.category}</StatusBadge>
                {rule.requiresApproval ? (
                  <StatusBadge tone="amber" icon={<Lock className="h-3 w-3" />}>
                    Needs manager
                  </StatusBadge>
                ) : (
                  <StatusBadge tone="emerald" icon={<ShieldCheck className="h-3 w-3" />}>
                    Auto-draft
                  </StatusBadge>
                )}
              </div>
              <p className="max-w-[65ch] text-xs leading-relaxed text-[var(--text-secondary)]">
                {rule.summary}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  persist(
                    policies.map((p) => (p.id === rule.id ? { ...p, enabled: !p.enabled } : p))
                  )
                }
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  rule.enabled
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                    : 'bg-[var(--md-surface-container)] text-[var(--text-secondary)]'
                }`}
              >
                {rule.enabled ? 'Enabled' : 'Paused'}
              </button>
              <button
                type="button"
                onClick={() => persist(policies.filter((p) => p.id !== rule.id))}
                className="rounded-full p-2 text-[var(--text-secondary)] hover:bg-[var(--md-error-container)] hover:text-[var(--md-on-error-container)]"
                aria-label={`Delete ${rule.title}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </section>

      {/* DPDP Privacy & Data Retention */}
      <section className="rounded-3xl bg-[var(--md-surface-container-low)] p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Privacy and data retention
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Controls aligned with DPDP data minimization so customer details are not kept longer
            than needed.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <div className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-3">
            <div className="text-sm font-semibold text-[var(--text-primary)]">
              Temporary placeholder vault
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Encrypted mappings expire automatically. Synced with Tune Agents.
            </p>
            <div className="flex flex-wrap gap-2">
              {([60, 300, 600, 1800] as const).map((sec) => (
                <M3Chip
                  key={sec}
                  label={`${Math.round(sec / 60)} min`}
                  selected={agentConfig.vaultTtlSeconds === sec}
                  onClick={() => updateAgentConfig({ vaultTtlSeconds: sec })}
                />
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-3">
            <div className="text-sm font-semibold text-[var(--text-primary)]">
              Activity log retention
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              How long metadata-only counts and timings are kept (never raw customer numbers).
            </p>
            <div className="flex flex-wrap gap-2">
              {RETENTION_DAYS.map((days) => (
                <M3Chip
                  key={days}
                  label={`${days} days`}
                  selected={auditRetentionDays === days}
                  onClick={() => setAuditRetentionDays(days)}
                />
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
