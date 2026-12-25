'use client'

import React from 'react'
import { ShieldCheck } from 'lucide-react'
import { getDetectorExplanation, getEntityLabel } from '@/lib/plain-language'
import type { DetectedEntity } from '@/lib/types'
import { entityTone, StatusBadge } from './StatusBadge'
import { TechnicalDetails } from './TechnicalDetails'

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
        ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/15 dark:text-rose-200 dark:border-rose-500/30'
        : type === 'PAN'
          ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-500/30'
          : type === 'UPI'
            ? 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-200 dark:border-indigo-500/30'
            : 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-500/15 dark:text-sky-200 dark:border-sky-500/30'

    return (
      <span
        key={idx}
        className={`mx-0.5 inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-medium ${classes}`}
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
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="mb-2 text-xs font-semibold text-[var(--text-primary)]">
            What you typed
          </div>
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--text-secondary)]">
            {originalText}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/60 p-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-ink)]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>What the AI actually receives</span>
          </div>
          <div
            data-testid="redacted-output"
            className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--text-primary)]"
          >
            {renderHighlightedRedacted(redactedText)}
          </div>
        </div>
      </div>

      {/* Plain-English breakdown of hidden details */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            {entities.length === 0
              ? 'No private details found'
              : `${entities.length} private ${entities.length === 1 ? 'detail' : 'details'} hidden`}
          </span>
          {entities.length > 0 && (
            <span className="text-[11px] text-[var(--text-secondary)]">
              Replaced with temporary placeholders before leaving your system
            </span>
          )}
        </div>

        {entities.length === 0 ? (
          <div className="px-4 py-5 text-sm text-[var(--text-secondary)]">
            This message contains no Aadhaar, PAN, UPI, or phone numbers, so it can be forwarded as
            written.
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)]">
            {entities.map((ent, idx) => (
              <li
                key={`${ent.token}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <StatusBadge tone={entityTone(ent.type)}>
                    {getEntityLabel(ent.type)}
                  </StatusBadge>
                  <span className="text-xs text-[var(--text-secondary)]">
                    {getDetectorExplanation(ent.detector)}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[var(--text-primary)]">
                  {ent.token}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <TechnicalDetails label="Technical details (detectors, offsets, timing)">
        <div className="space-y-2">
          {typeof latencyMs === 'number' && (
            <div className="font-mono text-[11px]">
              scan_latency_ms: <span className="text-[var(--text-primary)]">{latencyMs}</span>
            </div>
          )}
          <div className="font-mono text-[11px]">
            input_length_chars: <span className="text-[var(--text-primary)]">{originalText.length}</span>
          </div>
          {entities.length > 0 && (
            <div className="overflow-x-auto pt-1">
              <table className="w-full text-left font-mono text-[11px]">
                <thead className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="py-1.5 pr-4">token</th>
                    <th className="py-1.5 pr-4">detector</th>
                    <th className="py-1.5 pr-4">confidence</th>
                    <th className="py-1.5">span</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {entities.map((ent, idx) => (
                    <tr key={`${ent.token}-tech-${idx}`}>
                      <td className="py-1.5 pr-4 text-[var(--text-primary)]">{ent.token}</td>
                      <td className="py-1.5 pr-4">{ent.detector}</td>
                      <td className="py-1.5 pr-4 tabular-nums">
                        {Math.round(ent.confidence * 100)}%
                      </td>
                      <td className="py-1.5 tabular-nums">
                        {ent.start}–{ent.end}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </TechnicalDetails>
    </div>
  )
}
