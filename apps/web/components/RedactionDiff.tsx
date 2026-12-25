'use client'

import React from 'react'
import { ShieldCheck } from 'lucide-react'
import type { DetectedEntity } from '@/lib/types'
import { entityTone, StatusBadge } from './StatusBadge'

const TOKEN_RE = /(\[PII_(?:AADHAAR|PAN|UPI|PHONE)_[a-fA-F0-9]{4,12}\])/g

function renderHighlightedRedacted(redacted: string) {
  const parts = redacted.split(TOKEN_RE)
  return parts.map((part, idx) => {
    const match = /^\[PII_(AADHAAR|PAN|UPI|PHONE)_([a-fA-F0-9]{4,12})\]$/.exec(part)
    if (!match) {
      return <React.Fragment key={idx}>{part}</React.Fragment>
    }
    const type = match[1]
    const classes =
      type === 'AADHAAR'
        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35'
        : type === 'PAN'
          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35'
          : type === 'UPI'
            ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/35'
            : 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35'

    return (
      <span
        key={idx}
        className={`mx-0.5 inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[11px] font-medium ${classes}`}
      >
        {part}
      </span>
    )
  })
}

export function RedactionDiff({
  originalText,
  redactedText,
  entities,
  latencyMs,
}: {
  originalText: string
  redactedText: string
  entities: DetectedEntity[]
  latencyMs?: number
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
          <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            <span>Original Input (Client-Side)</span>
            <span className="font-mono normal-case">{originalText.length} chars</span>
          </div>
          <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[var(--text-primary)]">
            {originalText}
          </pre>
        </div>

        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.04] p-3.5">
          <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5" />
              Redacted Payload (Sent to LLM)
            </span>
            {typeof latencyMs === 'number' && (
              <span className="font-mono normal-case">{latencyMs} ms</span>
            )}
          </div>
          <div
            data-testid="redacted-output"
            className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[var(--text-primary)]"
          >
            {renderHighlightedRedacted(redactedText)}
          </div>
        </div>
      </div>

      {/* Entity Table */}
      <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)]">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 px-3.5 py-2 text-xs font-medium">
          <span>Detected Indian PII Entities</span>
          <span className="font-mono text-[11px] text-[var(--text-secondary)]">
            {entities.length} tokenized
          </span>
        </div>
        {entities.length === 0 ? (
          <div className="px-3.5 py-4 text-center text-xs text-[var(--text-secondary)]">
            Zero PII entities detected — safe to forward without vault tokenization.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                <tr>
                  <th className="px-3.5 py-2">Type</th>
                  <th className="px-3.5 py-2">Vault Token</th>
                  <th className="px-3.5 py-2">Detector</th>
                  <th className="px-3.5 py-2">Confidence</th>
                  <th className="px-3.5 py-2">Span</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-surface)]">
                {entities.map((ent, idx) => (
                  <tr key={`${ent.token}-${idx}`}>
                    <td className="px-3.5 py-2">
                      <StatusBadge tone={entityTone(ent.type)}>{ent.type}</StatusBadge>
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[11px]">{ent.token}</td>
                    <td className="px-3.5 py-2">
                      <span className="rounded bg-[var(--bg-muted)] px-1.5 py-0.5 font-mono text-[10px]">
                        {ent.detector}
                      </span>
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[11px]">
                      {Math.round(ent.confidence * 100)}%
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[11px] text-[var(--text-secondary)]">
                      {ent.start}–{ent.end}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
