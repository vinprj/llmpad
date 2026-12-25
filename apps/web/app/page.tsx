'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  CheckCircle2,
  ChevronRight,
  Database,
  FileText,
  FlaskConical,
  Inbox,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react'
import { useDemo } from '@/components/DemoContext'
import { PageIntro } from '@/components/PageIntro'
import { HealthIcon, SourceBanner, StatusBadge } from '@/components/StatusBadge'
import { TechnicalDetails } from '@/components/TechnicalDetails'
import { getHealthSummary } from '@/lib/plain-language'
import type { EvalReport } from '@/lib/types'

export default function OverviewPage() {
  const { health, healthLoading, refreshHealth, profile, agentConfig } = useDemo()
  const [evalReport, setEvalReport] = useState<EvalReport | null>(null)

  useEffect(() => {
    let active = true
    fetch('/api/evals/latest', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data: EvalReport) => {
        if (active) setEvalReport(data)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const summary = getHealthSummary(health)
  const gates = evalReport?.gates ?? []
  const passedCount = gates.filter((g) => g.passed).length

  const flowSteps = [
    {
      step: '1',
      title: 'Hide private details',
      body: 'Aadhaar, PAN, UPI, and phone numbers are swapped with temporary placeholders before an AI sees the message.',
      cta: 'Try Privacy Sandbox',
      href: '/sandbox',
      icon: FlaskConical,
    },
    {
      step: '2',
      title: 'Pause risky actions',
      body: `The support assistant drafts a reply, then stops refunds over ₹${agentConfig.refundApprovalLimitInr.toLocaleString('en-IN')} until a manager approves.`,
      cta: 'Open Support Queue',
      href: '/ops',
      icon: Inbox,
    },
    {
      step: '3',
      title: 'Keep proof, not data',
      body: 'Every request leaves a record showing what was hidden or blocked, without saving private customer numbers.',
      cta: 'View Activity Log',
      href: '/audit',
      icon: FileText,
    },
  ]

  const startTasks = [
    {
      title: 'Watch private numbers get hidden',
      detail: 'Load a sample Hinglish refund message and compare what you typed with what the AI receives.',
      href: '/sandbox',
      destination: 'Privacy Sandbox',
      icon: FlaskConical,
    },
    {
      title: 'Tune agent limits, tone, and safety rules',
      detail: `Currently pausing refunds above ₹${agentConfig.refundApprovalLimitInr.toLocaleString('en-IN')} with block threshold ${agentConfig.injectionThreshold.toFixed(2)}.`,
      href: '/agents',
      destination: 'Tune Agents',
      icon: SlidersHorizontal,
    },
    {
      title: 'Test manager approvals and company privacy',
      detail: 'Try analyzing tickets as a Support agent, then switch to Manager or Kaveri Retail in the top bar.',
      href: '/ops',
      destination: 'Support Queue',
      icon: Inbox,
    },
    {
      title: 'Review the automated safety checks',
      detail:
        gates.length > 0
          ? `${passedCount} of ${gates.length} release checks are passing right now, with plain-English explanations.`
          : 'Inspect all 6 automated checks that run before every release.',
      href: '/evals',
      destination: 'Safety Checks',
      icon: CheckCircle2,
    },
  ]

  return (
    <div className="space-y-9 animate-enter">
      {health?.mode === 'demo' && <SourceBanner source="demo" />}

      <PageIntro
        title="Keep customer data private and risky actions supervised"
        description="SetuKavach sits between your support team and AI models. It hides sensitive Indian IDs, blocks prompt tricks, and pauses refunds or bank changes until a person approves them."
        action={
          <Link
            href="/agents"
            className="m3-morph-btn inline-flex items-center gap-2 bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-on)] hover:bg-[var(--accent-hover)]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Tune agents
          </Link>
        }
      />

      {/* 3-Step Expressive Tonal Flow */}
      <section aria-labelledby="how-it-works-heading" className="space-y-3">
        <h2 id="how-it-works-heading" className="text-sm font-semibold text-[var(--text-primary)]">
          How it works
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {flowSteps.map((item) => {
            const Icon = item.icon
            return (
              <Link
                key={item.href}
                href={item.href}
                className="m3-pressable group flex flex-col justify-between rounded-3xl bg-[var(--bg-surface)] p-6 border border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--md-surface-container-low)]"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-xs font-bold tabular-nums text-[var(--accent-ink)]">
                      {item.step}
                    </span>
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--md-surface-container-low)] text-[var(--text-secondary)] group-hover:text-[var(--accent)] transition-colors">
                      <Icon className="h-[18px] w-[18px]" />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-base font-semibold text-[var(--text-primary)]">
                      {item.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {item.body}
                    </p>
                  </div>
                </div>
                <div className="mt-6 inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-ink)]">
                  <span>{item.cta}</span>
                  <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            )
          })}
        </div>
      </section>

      {/* Quiet System Status Bar (icons instead of dots) */}
      <section aria-labelledby="status-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="status-heading" className="text-sm font-semibold text-[var(--text-primary)]">
            System status
          </h2>
          <button
            type="button"
            onClick={() => refreshHealth()}
            disabled={healthLoading}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--md-surface-container-low)] hover:text-[var(--text-primary)] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
            <span>Re-check</span>
          </button>
        </div>
        <div className="grid gap-3 rounded-3xl bg-[var(--md-surface-container-low)] p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--bg-surface)] px-4 py-3">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Privacy filter</span>
            <StatusBadge
              tone={summary.privacyFilter.ok ? 'emerald' : 'amber'}
              icon={<HealthIcon ok={summary.privacyFilter.ok} />}
            >
              {summary.privacyFilter.label}
            </StatusBadge>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--bg-surface)] px-4 py-3">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Support assistant</span>
            <StatusBadge
              tone={summary.assistant.ok ? 'emerald' : 'amber'}
              icon={<HealthIcon ok={summary.assistant.ok} />}
            >
              {summary.assistant.label}
            </StatusBadge>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--bg-surface)] px-4 py-3">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Temporary vault</span>
            <StatusBadge
              tone={summary.vault.ok ? 'teal' : 'amber'}
              icon={<Database className="h-3.5 w-3.5 shrink-0" />}
            >
              {summary.vault.label}
            </StatusBadge>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--bg-surface)] px-4 py-3">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Safety checks</span>
            <StatusBadge
              tone={
                evalReport
                  ? evalReport.overall_passed
                    ? 'emerald'
                    : 'rose'
                  : 'zinc'
              }
              icon={
                evalReport ? (
                  <HealthIcon ok={evalReport.overall_passed} />
                ) : undefined
              }
            >
              {evalReport ? `${passedCount} of ${gates.length} pass` : 'Loading'}
            </StatusBadge>
          </div>
        </div>
      </section>

      {/* Guided Start Here List */}
      <section aria-labelledby="start-here-heading" className="space-y-3">
        <h2 id="start-here-heading" className="text-sm font-semibold text-[var(--text-primary)]">
          Where to start
        </h2>
        <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {startTasks.map((task) => {
            const Icon = task.icon
            return (
              <Link
                key={task.href}
                href={task.href}
                className="group flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-[var(--md-surface-container-low)]"
              >
                <div className="flex min-w-0 items-start gap-3.5">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--md-surface-container-low)] text-[var(--accent-ink)] group-hover:bg-[var(--accent-soft)] transition-colors">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm font-semibold text-[var(--text-primary)]">
                      {task.title}
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {task.detail}
                    </p>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--accent-ink)]">
                  <span className="hidden sm:inline">{task.destination}</span>
                  <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            )
          })}
        </div>
      </section>

      <TechnicalDetails label="Technical details (services, provider, active tenant)">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 font-mono text-[11px]">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 font-sans font-semibold text-[var(--text-primary)]">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" />
              dpdp-gateway
            </div>
            <div>status: {health?.gateway.status ?? 'checking'}</div>
            <div>provider: {health?.gateway.provider ?? '—'}</div>
            <div>vault: {health?.gateway.redis ?? '—'}</div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 font-sans font-semibold text-[var(--text-primary)]">
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent)]" />
              ops-agent
            </div>
            <div>status: {health?.ops_agent.status ?? 'checking'}</div>
            <div>db: {health?.ops_agent.db ?? '—'}</div>
            <div>mcp: {health?.ops_agent.mcp ?? '—'}</div>
          </div>
          <div className="space-y-1">
            <div className="font-sans font-semibold text-[var(--text-primary)]">
              Active context
            </div>
            <div>tenant_id: {profile.tenantId}</div>
            <div>role: {profile.role}</div>
            <div>eval_mode: {evalReport?.mode ?? '—'}</div>
          </div>
        </div>
      </TechnicalDetails>
    </div>
  )
}
