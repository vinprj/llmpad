'use client'

import React, { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  Check,
  Copy,
  Database,
  KeyRound,
  Plus,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { useDemo } from '@/components/DemoContext'
import { M3SegmentedGroup } from '@/components/m3/ExpressiveControls'
import { PageIntro } from '@/components/PageIntro'
import { HealthIcon, StatusBadge } from '@/components/StatusBadge'
import { TechnicalDetails } from '@/components/TechnicalDetails'
import { getHealthSummary } from '@/lib/plain-language'
import {
  generateDemoKey,
  loadApiKeys,
  saveApiKeys,
  type ApiKeyRecord,
} from '@/lib/tenant-workspace'

export default function IntegrationsPage() {
  const { profile, health, agentConfig } = useDemo()
  const [keys, setKeys] = useState<ApiKeyRecord[]>([])
  const [createOpen, setCreateOpen] = useState(false)
  const [keyName, setKeyName] = useState('')
  const [keyScope, setKeyScope] = useState<ApiKeyRecord['scope']>('gateway')
  const [newlyCreated, setNewlyCreated] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  useEffect(() => {
    setKeys(loadApiKeys())
  }, [])

  const tenantKeys = useMemo(
    () => keys.filter((k) => k.tenantId === profile.tenantId),
    [keys, profile.tenantId]
  )

  const summary = getHealthSummary(health)

  const persist = (next: ApiKeyRecord[]) => {
    setKeys(next)
    saveApiKeys(next)
  }

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault()
    const clean = keyName.trim()
    if (!clean) return
    const generated = generateDemoKey(keyScope)
    const record: ApiKeyRecord = {
      id: `key_${Date.now()}`,
      tenantId: profile.tenantId,
      name: clean,
      prefix: generated.prefix,
      masked: generated.masked,
      scope: keyScope,
      createdAt: new Date().toISOString().slice(0, 10),
      lastUsed: 'Never used',
      revoked: false,
    }
    persist([record, ...keys])
    setNewlyCreated(generated.full)
    setKeyName('')
    setCreateOpen(false)
  }

  const handleRevoke = (id: string) => {
    persist(keys.map((k) => (k.id === id ? { ...k, revoked: true } : k)))
  }

  const copy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedId(id)
      window.setTimeout(() => setCopiedId(null), 1600)
    } catch {
      // Ignore clipboard failures
    }
  }

  const curlSnippet = `curl -X POST http://127.0.0.1:8011/v1/chat/completions \\
  -H "Content-Type: application/json" \\
  -H "X-Tenant-Id: ${profile.tenantId}" \\
  -H "X-Rehydrate: ${agentConfig.rehydrateReplies ? 'true' : 'false'}" \\
  -d '{"model":"${agentConfig.model}","messages":[{"role":"user","content":"My phone is +91 98201 44512"}]}'`

  return (
    <div className="space-y-8 animate-enter">
      <PageIntro
        title="API & Connections"
        description={`Manage demo API keys for ${profile.tenantName}, check connected services, and copy quickstart snippets for integrating SetuKavach into your apps.`}
        action={
          <button
            type="button"
            onClick={() => setCreateOpen((v) => !v)}
            className="m3-morph-btn inline-flex items-center gap-1.5 bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-on)] hover:bg-[var(--accent-hover)]"
          >
            <Plus className="h-3.5 w-3.5" />
            Create demo key
          </button>
        }
      />

      {newlyCreated && (
        <div className="rounded-3xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[var(--accent-ink)]">
              Copy your new demo key now
            </span>
            <button
              type="button"
              onClick={() => setNewlyCreated(null)}
              className="rounded-full p-1 text-[var(--accent-ink)] hover:bg-black/5"
              aria-label="Dismiss new key notice"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="text-xs text-[var(--accent-ink)]/90">
            This is a fictional browser-stored key for walkthroughs. It is masked after you close
            this banner.
          </p>
          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--bg-surface)] px-4 py-2.5">
            <code className="flex-1 break-all font-mono text-xs text-[var(--text-primary)]">
              {newlyCreated}
            </code>
            <button
              type="button"
              onClick={() => copy('new', newlyCreated)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-surface-container)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--md-surface-container-high)]"
            >
              {copiedId === 'new' ? <Check className="h-3.5 w-3.5 text-[var(--accent)]" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedId === 'new' ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      )}

      {createOpen && (
        <form
          onSubmit={handleCreate}
          className="rounded-3xl border border-[var(--accent-border)] bg-[var(--md-surface-container-low)] p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              New demo API key
            </h2>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-full p-1.5 text-[var(--text-secondary)] hover:bg-[var(--md-surface-container-high)]"
              aria-label="Close create key form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <input
            type="text"
            required
            value={keyName}
            onChange={(e) => setKeyName(e.target.value)}
            placeholder="Key label (for example, WhatsApp support webhook)"
            className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none focus:border-[var(--accent)]"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <M3SegmentedGroup
              ariaLabel="API key scope"
              value={keyScope}
              onChange={setKeyScope}
              options={[
                { value: 'gateway', label: 'Privacy proxy' },
                { value: 'ops', label: 'Support queue' },
                { value: 'full', label: 'Full access' },
              ]}
            />
            <button
              type="submit"
              className="m3-morph-btn inline-flex items-center gap-1.5 bg-[var(--accent)] px-5 py-2 text-xs font-semibold text-[var(--accent-on)] hover:bg-[var(--accent-hover)]"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Generate key
            </button>
          </div>
        </form>
      )}

      {/* Connected Services */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <ShieldCheck className="h-5 w-5 text-[var(--accent)]" />
            <StatusBadge
              tone={summary.privacyFilter.ok ? 'emerald' : 'amber'}
              icon={<HealthIcon ok={summary.privacyFilter.ok} />}
            >
              {summary.privacyFilter.label}
            </StatusBadge>
          </div>
          <div>
            <div className="text-sm font-semibold text-[var(--text-primary)]">Privacy proxy</div>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Scans text and OCR receipts before anything reaches an AI model.
            </p>
          </div>
          <Link
            href="/agents"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-ink)]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Configure model
          </Link>
        </div>

        <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <Database className="h-5 w-5 text-[var(--accent)]" />
            <StatusBadge
              tone={summary.vault.ok ? 'teal' : 'amber'}
              icon={<HealthIcon ok={summary.vault.ok} />}
            >
              {summary.vault.label}
            </StatusBadge>
          </div>
          <div>
            <div className="text-sm font-semibold text-[var(--text-primary)]">Temporary vault</div>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Holds encrypted placeholders for {Math.round(agentConfig.vaultTtlSeconds / 60)} min
              before automatic deletion.
            </p>
          </div>
        </div>

        <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <Server className="h-5 w-5 text-[var(--accent)]" />
            <StatusBadge
              tone={health?.ops_agent.mcp === 'mounted' ? 'emerald' : 'amber'}
              icon={<HealthIcon ok={health?.ops_agent.mcp === 'mounted'} />}
            >
              {health?.ops_agent.mcp === 'mounted' ? 'Ready' : 'Offline'}
            </StatusBadge>
          </div>
          <div>
            <div className="text-sm font-semibold text-[var(--text-primary)]">MCP tool server</div>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Exposes read and approval-gated support tools for external agent clients.
            </p>
          </div>
        </div>
      </section>

      {/* API Keys Table */}
      <section className="overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            API keys ({tenantKeys.length})
          </h2>
          <span className="text-xs text-[var(--text-secondary)]">
            Browser-stored demo keys
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--md-surface-container-low)] font-medium text-[var(--text-secondary)]">
              <tr>
                <th className="px-6 py-3">Name</th>
                <th className="px-6 py-3">Key</th>
                <th className="px-6 py-3">Scope</th>
                <th className="px-6 py-3">Last used</th>
                <th className="px-6 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {tenantKeys.map((k) => (
                <tr key={k.id} className={k.revoked ? 'opacity-55' : 'hover:bg-[var(--md-surface-container-low)]/60'}>
                  <td className="px-6 py-3.5 font-semibold text-[var(--text-primary)]">{k.name}</td>
                  <td className="px-6 py-3.5 font-mono text-[11px] text-[var(--text-secondary)]">
                    {k.masked}
                  </td>
                  <td className="px-6 py-3.5">
                    <StatusBadge tone="zinc">
                      {k.scope === 'gateway'
                        ? 'Privacy proxy'
                        : k.scope === 'ops'
                          ? 'Support queue'
                          : 'Full access'}
                    </StatusBadge>
                  </td>
                  <td className="px-6 py-3.5 text-[var(--text-secondary)]">{k.lastUsed}</td>
                  <td className="px-6 py-3.5 text-right">
                    {k.revoked ? (
                      <StatusBadge tone="rose">Revoked</StatusBadge>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRevoke(k.id)}
                        className="rounded-full px-3 py-1 text-xs font-semibold text-rose-700 transition-colors hover:bg-[var(--md-error-container)] dark:text-rose-300"
                      >
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Quickstart Snippet */}
      <section className="rounded-3xl bg-[var(--md-surface-container-low)] p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Send a protected request
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Swap your existing OpenAI base URL to route prompts through SetuKavach.
            </p>
          </div>
          <button
            type="button"
            onClick={() => copy('curl', curlSnippet)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--md-surface-container-high)]"
          >
            {copiedId === 'curl' ? <Check className="h-3.5 w-3.5 text-[var(--accent)]" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedId === 'curl' ? 'Copied' : 'Copy curl'}
          </button>
        </div>

        <TechnicalDetails defaultOpen label="Technical details (sample curl request)">
          <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-[var(--text-primary)]">
            {curlSnippet}
          </pre>
        </TechnicalDetails>
      </section>
    </div>
  )
}
