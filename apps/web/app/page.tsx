'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  BarChart3,
  Bot,
  Cpu,
  Database,
  FileSearch,
  FlaskConical,
  Lock,
  Server,
  ShieldCheck,
  Zap,
} from 'lucide-react'
import { useDemo } from '@/components/DemoContext'
import { SourceBanner, StatusBadge } from '@/components/StatusBadge'
import type { EvalReport } from '@/lib/types'

export default function OverviewPage() {
  const { health, profile } = useDemo()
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

  const headlineGates = evalReport?.gates ?? []
  const passedCount = headlineGates.filter((g) => g.passed).length

  const healthCards = [
    {
      label: 'DPDP Gateway',
      sub: health?.gateway.provider ? `provider: ${health.gateway.provider}` : 'OpenAI-compat proxy',
      status: health?.gateway.status === 'ok' ? 'ok' : health ? 'offline' : 'checking',
      icon: ShieldCheck,
    },
    {
      label: 'Ops Agent',
      sub: health?.ops_agent.db ? `db: ${health.ops_agent.db}` : 'LangGraph state machine',
      status: health?.ops_agent.status === 'ok' ? 'ok' : health ? 'offline' : 'checking',
      icon: Bot,
    },
    {
      label: 'Redis Vault',
      sub: 'AES-256-GCM token vault',
      status:
        health?.gateway.redis === 'ok'
          ? 'ok'
          : health?.gateway.redis === 'memory'
            ? 'memory'
            : health
              ? 'offline'
              : 'checking',
      icon: Database,
    },
    {
      label: 'MCP Server',
      sub: 'streamable-http /mcp',
      status: health?.ops_agent.mcp === 'mounted' ? 'ok' : health ? 'offline' : 'checking',
      icon: Server,
    },
  ]

  const quickLinks = [
    {
      href: '/ops',
      title: 'Ops Agent Console',
      desc: 'Tenant-scoped ticket triage, LangGraph + MCP TraceTimeline, risk tiering, and HITL approvals with RBAC enforcement.',
      cta: 'Open Ops Queue',
      icon: Bot,
      accent: 'text-amber-500 bg-amber-500/10 border-amber-500/25',
    },
    {
      href: '/sandbox',
      title: 'DPDP Sandbox',
      desc: 'Test English/Hinglish PII redaction, Verhoeff Aadhaar checks, OCR slip uploads, injection scanning, and safe LLM preview.',
      cta: 'Launch Sandbox',
      icon: FlaskConical,
      accent: 'text-sky-500 bg-sky-500/10 border-sky-500/25',
    },
    {
      href: '/evals',
      title: 'Eval Scorecard',
      desc: 'Inspect automated CI gates across PII leak rate, Hinglish recall, injection blocking, RLS isolation, HITL, and latency.',
      cta: 'View 6 Gates',
      icon: BarChart3,
      accent: 'text-emerald-500 bg-emerald-500/10 border-emerald-500/25',
    },
    {
      href: '/audit',
      title: 'Metadata Audit Log',
      desc: 'Filter tenant-scoped gateway events confirming entity counts, injection blocks, and latencies — zero raw PII stored.',
      cta: 'Inspect Audit Log',
      icon: FileSearch,
      accent: 'text-indigo-500 bg-indigo-500/10 border-indigo-500/25',
    },
  ]

  return (
    <div className="space-y-6 animate-enter">
      {health?.mode === 'demo' && <SourceBanner source="demo" />}

      {/* Hero Architecture Panel */}
      <section className="relative overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] bg-grid-pattern p-6 sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="amber" dot>
                DPDP Act 2023 Ready
              </StatusBadge>
              <StatusBadge tone={profile.isIsolationTenant ? 'indigo' : 'emerald'}>
                Tenant: {profile.tenantName}
              </StatusBadge>
              <StatusBadge tone="zinc">role={profile.role}</StatusBadge>
            </div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-4xl">
              Zero-leak Indian AI Gateway &amp; HITL Ops Agent
            </h1>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Two decoupled production services behind one console: an OpenAI-compatible{' '}
              <strong className="text-[var(--text-primary)]">DPDP Gateway</strong> that tokenizes
              Aadhaar/PAN/UPI/Phone PII and blocks prompt injections, paired with a multi-tenant{' '}
              <strong className="text-[var(--text-primary)]">LangGraph + MCP Ops Agent</strong>{' '}
              that enforces mandatory human approvals on high-stakes actions.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                href="/ops"
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-amber-400"
              >
                Open Ops Console
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/sandbox"
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold transition-colors hover:bg-[var(--bg-muted)]"
              >
                Try DPDP Redaction Sandbox
              </Link>
            </div>
          </div>

          {/* Compact Two-System Architecture Flow */}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:w-[390px] lg:shrink-0">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/90 p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <ShieldCheck className="h-4 w-4 text-amber-500" />
                dpdp-gateway :8001
              </div>
              <p className="mt-1.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                Verhoeff Aadhaar, PAN, UPI, Phone, Hinglish/OCR scrubbing, AES-256-GCM Redis vault,
                SSE split-token buffer &amp; EN/Hinglish injection guard.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/90 p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Cpu className="h-4 w-4 text-sky-500" />
                ops-agent :8002
              </div>
              <p className="mt-1.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                5 read + 3 write MCP tools, pgvector tenant-scoped policy RAG, LangGraph{' '}
                <code className="font-mono text-[10px]">interrupt()</code> HITL gate &amp; RBAC.
              </p>
            </div>
            <div className="sm:col-span-2 flex items-center justify-between rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3.5 py-2.5 text-[11px]">
              <span className="flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-300">
                <Lock className="h-3.5 w-3.5" />
                All LLM &amp; OCR calls flow strictly through the Gateway
              </span>
              <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
                X-Tenant-Id
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Live Service Health Strip */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-sm font-bold tracking-tight">Service Health</h2>
          <span className="font-mono text-[11px] text-[var(--text-secondary)]">
            {health?.mode === 'live' ? 'connected to live stack' : 'demo snapshot fallback active'}
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {healthCards.map((card) => {
            const Icon = card.icon
            const tone =
              card.status === 'ok'
                ? 'emerald'
                : card.status === 'memory'
                  ? 'sky'
                  : card.status === 'checking'
                    ? 'zinc'
                    : 'amber'
            return (
              <div
                key={card.label}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold">{card.label}</div>
                    <div className="truncate text-[11px] text-[var(--text-secondary)]">{card.sub}</div>
                  </div>
                </div>
                <StatusBadge tone={tone} dot>
                  {card.status}
                </StatusBadge>
              </div>
            )
          })}
        </div>
      </section>

      {/* Headline Eval KPIs */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-sm font-bold tracking-tight">Headline Eval Gates</h2>
            {evalReport && (
              <StatusBadge tone={evalReport.overall_passed ? 'emerald' : 'rose'}>
                {passedCount}/{headlineGates.length} passed ({evalReport.mode})
              </StatusBadge>
            )}
          </div>
          <Link
            href="/evals"
            className="text-xs font-medium text-amber-500 hover:text-amber-400"
          >
            Full scorecard →
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {headlineGates.map((gate) => (
            <div
              key={gate.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-[10px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                  Target {gate.target}
                </span>
                <Zap
                  className={`h-3.5 w-3.5 shrink-0 ${
                    gate.passed ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                />
              </div>
              <div className="mt-2 font-mono text-xl font-bold">
                {gate.value}
                <span className="ml-1 text-xs font-normal text-[var(--text-secondary)]">
                  {gate.unit === 'count' ? '' : gate.unit}
                </span>
              </div>
              <div className="mt-1 line-clamp-2 text-[11px] leading-snug text-[var(--text-secondary)]">
                {gate.label}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Quick Launch Cards */}
      <section className="grid gap-4 md:grid-cols-2">
        {quickLinks.map((item) => {
          const Icon = item.icon
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 transition-colors hover:border-amber-500/40"
            >
              <div>
                <div className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border ${item.accent}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <h3 className="mt-3 font-display text-base font-bold tracking-tight">
                  {item.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {item.desc}
                </p>
              </div>
              <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-500 group-hover:translate-x-0.5 transition-transform">
                {item.cta}
                <ArrowRight className="h-3.5 w-3.5" />
              </div>
            </Link>
          )
        })}
      </section>
    </div>
  )
}
