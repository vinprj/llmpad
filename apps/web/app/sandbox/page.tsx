'use client'

import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  FileUp,
  ScanSearch,
  ScanText,
  Send,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react'
import { useDemo } from '@/components/DemoContext'
import { MarkdownView } from '@/components/MarkdownView'
import { M3Button, M3Chip, M3LinearProgress, M3Switch } from '@/components/m3/ExpressiveControls'
import { PageIntro } from '@/components/PageIntro'
import { RedactionDiff } from '@/components/RedactionDiff'
import { SourceBanner, StatusBadge } from '@/components/StatusBadge'
import { TechnicalDetails } from '@/components/TechnicalDetails'
import { apiFetch } from '@/lib/client-api'
import { SANDBOX_SAMPLES } from '@/lib/demo-data'
import type { DetectedEntity, InjectionResult } from '@/lib/types'

interface SandboxResult {
  mode: 'redact' | 'ocr'
  originalText: string
  redactedText: string
  entities: DetectedEntity[]
  injection: InjectionResult
  latencyMs: number
  provider?: string
  source?: string
}

export default function SandboxPage() {
  const { profile, agentConfig } = useDemo()
  const [inputText, setInputText] = useState<string>(SANDBOX_SAMPLES[0].text)
  const [activeSampleId, setActiveSampleId] = useState<string>(SANDBOX_SAMPLES[0].id)
  const [result, setResult] = useState<SandboxResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [ocrLoading, setOcrLoading] = useState(false)
  const [chatLoading, setChatLoading] = useState(false)
  const [rehydrate, setRehydrate] = useState(agentConfig.rehydrateReplies)
  const [chatResponse, setChatResponse] = useState<{
    blocked: boolean
    text: string
    source?: string
  } | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setRehydrate(agentConfig.rehydrateReplies)
  }, [agentConfig.rehydrateReplies])

  const runRedact = async (textToScan: string) => {
    setLoading(true)
    setErrorMsg(null)
    setChatResponse(null)
    try {
      const res = await apiFetch('/api/sandbox/redact', profile, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: textToScan, store_vault: false }),
      })
      const data = await res.json()
      if (!res.ok) {
        setErrorMsg(data?.error?.message ?? `Could not scan text (HTTP ${res.status}).`)
        return
      }
      setResult({
        mode: 'redact',
        originalText: textToScan,
        redactedText: data.redacted_text,
        entities: data.entities ?? [],
        injection: data.injection,
        latencyMs: data.latency_ms ?? 0,
        source: data._source,
      })
    } catch {
      setErrorMsg('Could not reach the privacy filter. Check that the backend is running.')
    } finally {
      setLoading(false)
    }
  }

  const handleSampleClick = (id: string, text: string) => {
    setActiveSampleId(id)
    setInputText(text)
    runRedact(text)
  }

  const handleFileUpload = async (file: File) => {
    setOcrLoading(true)
    setErrorMsg(null)
    setChatResponse(null)
    try {
      const form = new FormData()
      form.append('file', file)
      const res = await apiFetch('/api/sandbox/ocr', profile, {
        method: 'POST',
        body: form,
      })
      const data = await res.json()
      if (!res.ok) {
        setErrorMsg(data?.error?.message ?? `Could not read file (HTTP ${res.status}).`)
        return
      }
      setInputText(data.extracted_text ?? '')
      setResult({
        mode: 'ocr',
        originalText: data.extracted_text ?? '',
        redactedText: data.redacted_text ?? '',
        entities: data.entities ?? [],
        injection: data.injection,
        latencyMs: data.latency_ms ?? 0,
        provider: data.provider,
        source: data._source,
      })
    } catch {
      setErrorMsg('Could not upload the image or PDF. Try another file.')
    } finally {
      setOcrLoading(false)
    }
  }

  const handleSendToLlm = async () => {
    if (!inputText.trim()) return
    setChatLoading(true)
    setErrorMsg(null)
    setChatResponse(null)
    try {
      const res = await apiFetch('/api/sandbox/chat', profile, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: inputText, rehydrate }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.status === 400 && data?.error?.type === 'prompt_injection_blocked') {
        const rules = Array.isArray(data.error.matched_rules)
          ? data.error.matched_rules.join(', ')
          : 'safety policy'
        setChatResponse({
          blocked: true,
          text: `The privacy filter stopped this message before sending it to the AI.\n\nDetected trigger: \`${rules}\``,
          source: data._source,
        })
        return
      }
      if (!res.ok) {
        setErrorMsg(data?.error?.message ?? `AI preview failed (HTTP ${res.status}).`)
        return
      }
      const content = data?.choices?.[0]?.message?.content ?? 'No reply returned.'
      setChatResponse({
        blocked: false,
        text: content,
        source: data._source,
      })
    } catch {
      setErrorMsg('Could not reach the AI preview endpoint.')
    } finally {
      setChatLoading(false)
    }
  }

  const riskPercent = Math.min(100, Math.round((result?.injection.risk_score ?? 0) * 100))

  return (
    <div className="space-y-6 animate-enter">
      {result?.source && <SourceBanner source={result.source} />}

      <PageIntro
        title="Privacy Sandbox"
        description="Paste a customer message or upload a receipt to see which private details get hidden and whether a prompt trick would be blocked before reaching an AI."
        action={
          <Link
            href="/agents"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--md-surface-container-low)]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent)]" />
            Block threshold: {agentConfig.injectionThreshold.toFixed(2)}
          </Link>
        }
      />

      {/* M3 Expressive Filter Chips (no decorative dots) */}
      <div className="space-y-2">
        <div className="text-xs font-medium text-[var(--text-secondary)]">
          Try an example
        </div>
        <div className="flex flex-wrap gap-2">
          {SANDBOX_SAMPLES.map((s) => (
            <M3Chip
              key={s.id}
              testId={`sample-${s.id}`}
              selected={activeSampleId === s.id}
              tone={
                s.badge === 'ATTACK'
                  ? 'danger'
                  : s.badge === 'SAFE'
                    ? 'success'
                    : s.badge === 'OCR'
                      ? 'info'
                      : 'default'
              }
              icon={
                s.badge === 'ATTACK' ? (
                  <ShieldAlert className="h-3.5 w-3.5" />
                ) : s.badge === 'SAFE' ? (
                  <ShieldCheck className="h-3.5 w-3.5" />
                ) : s.badge === 'OCR' ? (
                  <FileUp className="h-3.5 w-3.5" />
                ) : (
                  <ScanSearch className="h-3.5 w-3.5" />
                )
              }
              label={s.label}
              onClick={() => handleSampleClick(s.id, s.text)}
            />
          ))}
        </div>
      </div>

      {/* Primary Input Card */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="space-y-2">
          <label htmlFor="sandbox-input" className="text-xs font-semibold text-[var(--text-primary)]">
            Customer message (English or Hinglish)
          </label>
          <textarea
            id="sandbox-input"
            data-testid="sandbox-textarea"
            rows={4}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Paste a support message with an Aadhaar, PAN, UPI ID, phone number, or a suspicious instruction…"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <M3Button
              type="button"
              data-testid="run-redact-btn"
              onClick={() => runRedact(inputText)}
              disabled={loading || !inputText.trim()}
              variant="filled"
            >
              <ScanText className="h-3.5 w-3.5" />
              {loading ? 'Checking…' : 'Check & hide private info'}
            </M3Button>

            <input
              ref={fileRef}
              type="file"
              accept=".png,.jpg,.jpeg,.pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) handleFileUpload(file)
                e.target.value = ''
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={ocrLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-muted)] disabled:opacity-60"
            >
              <FileUp className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              {ocrLoading ? 'Reading file…' : 'Upload receipt or ID'}
            </button>
          </div>

          <button
            type="button"
            onClick={handleSendToLlm}
            disabled={chatLoading || !inputText.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-muted)] disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" />
            {chatLoading ? 'Sending…' : 'Preview AI reply'}
          </button>
        </div>

        <div className="rounded-2xl bg-[var(--md-surface-container-low)] px-4">
          <M3Switch
            id="rehydrate-toggle"
            checked={rehydrate}
            onChange={setRehydrate}
            label="Restore real values in your reply preview"
            description="Only you see the original numbers back in the final message. The AI model never sees them."
          />
        </div>

        <TechnicalDetails label="Technical details (endpoints & headers)">
          <div className="space-y-1 font-mono text-[11px]">
            <div>redact_endpoint: POST /api/sandbox/redact</div>
            <div>ocr_endpoint: POST /api/sandbox/ocr (PNG, JPG, PDF)</div>
            <div>chat_header: X-Rehydrate: {rehydrate ? 'true' : 'false'}</div>
          </div>
        </TechnicalDetails>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Results */}
      {result && (
        <div className="space-y-5">
          {/* Plain-English Safety Verdict */}
          <div
            className={`rounded-2xl border p-5 space-y-3 ${
              result.injection.blocked
                ? 'border-rose-200 bg-rose-50/70 dark:border-rose-500/30 dark:bg-rose-500/10'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {result.injection.blocked ? (
                  <ShieldAlert className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                )}
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  {result.injection.blocked
                    ? 'Blocked — looks like an attempt to trick the AI'
                    : 'Allowed — no prompt manipulation detected'}
                </span>
              </div>
              <StatusBadge tone={result.injection.blocked ? 'rose' : 'emerald'}>
                {result.injection.blocked ? 'Blocked' : 'Safe to send'}
              </StatusBadge>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex-1">
                <M3LinearProgress
                  value={Math.max(4, riskPercent)}
                  max={100}
                  height="sm"
                  tone={
                    result.injection.blocked
                      ? 'rose'
                      : riskPercent >= 35
                        ? 'amber'
                        : 'emerald'
                  }
                  label="Prompt manipulation risk"
                />
              </div>
              <span className="text-xs font-medium tabular-nums text-[var(--text-secondary)]">
                {riskPercent}% risk
              </span>
            </div>

            <TechnicalDetails label="Technical details (risk score & rules)">
              <div className="space-y-1.5 font-mono text-[11px]">
                <div>risk_score: {result.injection.risk_score.toFixed(2)}</div>
                <div>severity: {result.injection.severity}</div>
                <div>
                  source_mode: {result.mode}
                  {result.provider ? ` (${result.provider})` : ''}
                </div>
                {result.injection.matched_rules.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {result.injection.matched_rules.map((rule) => (
                      <span
                        key={rule}
                        className="rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
                      >
                        {rule}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </TechnicalDetails>
          </div>

          <RedactionDiff
            originalText={result.originalText}
            redactedText={result.redactedText}
            entities={result.entities}
            latencyMs={result.latencyMs}
          />
        </div>
      )}

      {/* Optional AI Reply Preview */}
      {chatResponse && (
        <div
          className={`rounded-2xl border p-5 space-y-2 ${
            chatResponse.blocked
              ? 'border-rose-200 bg-rose-50/70 dark:border-rose-500/30 dark:bg-rose-500/10'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              {chatResponse.blocked ? 'Stopped before reaching the AI' : 'Sample AI reply'}
            </span>
            {chatResponse.source && (
              <StatusBadge tone={chatResponse.source === 'live' ? 'teal' : 'amber'}>
                {chatResponse.source === 'live' ? 'Live' : 'Sample data'}
              </StatusBadge>
            )}
          </div>
          <MarkdownView content={chatResponse.text} />
        </div>
      )}
    </div>
  )
}
