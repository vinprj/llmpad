'use client'

import React, { useRef, useState } from 'react'
import {
  AlertTriangle,
  FileUp,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useDemo } from '@/components/DemoContext'
import { MarkdownView } from '@/components/MarkdownView'
import { RedactionDiff } from '@/components/RedactionDiff'
import { riskTone, SourceBanner, StatusBadge } from '@/components/StatusBadge'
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
  const { profile } = useDemo()
  const [inputText, setInputText] = useState<string>(SANDBOX_SAMPLES[0].text)
  const [result, setResult] = useState<SandboxResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [ocrLoading, setOcrLoading] = useState(false)
  const [chatLoading, setChatLoading] = useState(false)
  const [rehydrate, setRehydrate] = useState(true)
  const [chatResponse, setChatResponse] = useState<{
    blocked: boolean
    text: string
    source?: string
  } | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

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
        setErrorMsg(data?.error?.message ?? `Redaction failed (HTTP ${res.status})`)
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
      setErrorMsg('Failed to reach redaction endpoint.')
    } finally {
      setLoading(false)
    }
  }

  const handleSampleClick = (text: string) => {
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
        setErrorMsg(data?.error?.message ?? `OCR failed (HTTP ${res.status})`)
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
      setErrorMsg('Failed to upload file for OCR redaction.')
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
          : 'policy rule'
        setChatResponse({
          blocked: true,
          text: `**HTTP 400 — \`prompt_injection_blocked\`**\n\nGateway blocked this request before contacting the LLM.\n\n- Matched rules: \`${rules}\``,
          source: data._source,
        })
        return
      }
      if (!res.ok) {
        setErrorMsg(data?.error?.message ?? `LLM request failed (HTTP ${res.status})`)
        return
      }
      const content = data?.choices?.[0]?.message?.content ?? 'No assistant message returned.'
      setChatResponse({
        blocked: false,
        text: content,
        source: data._source,
      })
    } catch {
      setErrorMsg('Failed to reach gateway chat endpoint.')
    } finally {
      setChatLoading(false)
    }
  }

  const riskPercent = Math.min(100, Math.round((result?.injection.risk_score ?? 0) * 100))

  return (
    <div className="space-y-5 animate-enter">
      {result?.source && <SourceBanner source={result.source} />}

      <div>
        <h1 className="font-display text-xl font-bold tracking-tight">
          DPDP PII Redaction &amp; Injection Sandbox
        </h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Paste English/Hinglish text or upload a synthetic KYC/receipt slip (PNG/JPG/PDF) to
          inspect vault tokenization, Verhoeff Aadhaar validation, and prompt-injection blocking.
        </p>
      </div>

      {/* 4 One-Click Samples */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {SANDBOX_SAMPLES.map((s) => (
          <button
            key={s.id}
            type="button"
            data-testid={`sample-${s.id}`}
            onClick={() => handleSampleClick(s.text)}
            className="flex flex-col items-start gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-left transition-colors hover:border-amber-500/40"
          >
            <StatusBadge
              tone={
                s.badge === 'ATTACK'
                  ? 'rose'
                  : s.badge === 'SAFE'
                    ? 'emerald'
                    : s.badge === 'OCR'
                      ? 'sky'
                      : 'amber'
              }
            >
              {s.badge}
            </StatusBadge>
            <span className="text-xs font-semibold text-[var(--text-primary)]">{s.label}</span>
          </button>
        ))}
      </div>

      {/* Input & OCR Upload Row */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 lg:col-span-8 space-y-3">
          <div className="flex items-center justify-between">
            <label htmlFor="sandbox-input" className="text-xs font-semibold">
              English / Hinglish Text Input
            </label>
            <span className="font-mono text-[10px] text-[var(--text-secondary)]">
              POST /api/sandbox/redact
            </span>
          </div>
          <textarea
            id="sandbox-input"
            data-testid="sandbox-textarea"
            rows={5}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Paste messy Hinglish support messages containing Aadhaar, PAN, UPI, phone numbers, or prompt injections…"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 font-mono text-xs leading-relaxed outline-none focus:border-amber-500"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              data-testid="run-redact-btn"
              onClick={() => runRedact(inputText)}
              disabled={loading || !inputText.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-amber-400 disabled:opacity-60"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {loading ? 'Scanning…' : 'Scan & Redact'}
            </button>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={rehydrate}
                  onChange={(e) => setRehydrate(e.target.checked)}
                  className="rounded accent-amber-500"
                />
                <span>
                  <code className="font-mono text-[11px]">X-Rehydrate: {rehydrate ? 'true' : 'false'}</code>
                </span>
              </label>
              <button
                type="button"
                onClick={handleSendToLlm}
                disabled={chatLoading || !inputText.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold transition-colors hover:bg-[var(--bg-muted)] disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                {chatLoading ? 'Sending…' : 'Send Redacted to LLM'}
              </button>
            </div>
          </div>
        </div>

        {/* OCR Upload Card */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 lg:col-span-4 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">KYC / Receipt OCR</span>
              <span className="font-mono text-[10px] text-[var(--text-secondary)]">/v1/vision/ocr</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              Upload a synthetic PNG, JPG, or PDF slip. Extracted text runs through the exact same
              DPDP redaction + injection pipeline.
            </p>
          </div>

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
            className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-6 text-center transition-colors hover:border-amber-500/50"
          >
            <FileUp className="h-6 w-6 text-amber-500" />
            <span className="text-xs font-semibold">
              {ocrLoading ? 'Running OCR + Redaction…' : 'Upload PNG / JPG / PDF'}
            </span>
            <span className="text-[11px] text-[var(--text-secondary)]">
              Sarvam Vision OCR (or deterministic mock)
            </span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Results Area */}
      {result && (
        <div className="space-y-4">
          {/* Injection Risk Meter */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {result.injection.blocked ? (
                  <ShieldAlert className="h-4 w-4 text-rose-500" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-emerald-500" />
                )}
                <span className="text-xs font-semibold">
                  Prompt Injection Guard ({result.mode.toUpperCase()}
                  {result.provider ? ` · ${result.provider}` : ''})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge tone={riskTone(result.injection.severity)}>
                  severity: {result.injection.severity}
                </StatusBadge>
                <StatusBadge tone={result.injection.blocked ? 'rose' : 'emerald'}>
                  {result.injection.blocked ? 'BLOCKED' : 'ALLOWED'}
                </StatusBadge>
              </div>
            </div>

            <div className="mt-3 flex items-center gap-3">
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-muted)]">
                <div
                  className={`h-full transition-all duration-300 ${
                    result.injection.blocked
                      ? 'bg-rose-500'
                      : riskPercent >= 35
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.max(4, riskPercent)}%` }}
                />
              </div>
              <span className="font-mono text-xs font-semibold">
                risk_score = {result.injection.risk_score.toFixed(2)}
              </span>
            </div>

            {result.injection.matched_rules.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[var(--text-secondary)]">Matched rules:</span>
                {result.injection.matched_rules.map((rule) => (
                  <span
                    key={rule}
                    className="rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] text-rose-700 dark:text-rose-300"
                  >
                    {rule}
                  </span>
                ))}
              </div>
            )}
          </div>

          <RedactionDiff
            originalText={result.originalText}
            redactedText={result.redactedText}
            entities={result.entities}
            latencyMs={result.latencyMs}
          />
        </div>
      )}

      {/* Optional LLM Preview Response */}
      {chatResponse && (
        <div
          className={`rounded-xl border p-4 ${
            chatResponse.blocked
              ? 'border-rose-500/35 bg-rose-500/[0.06]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
          }`}
        >
          <div className="mb-2 flex items-center justify-between text-xs font-semibold">
            <span>
              {chatResponse.blocked
                ? 'Gateway Blocked Upstream LLM Call'
                : 'Gateway-Protected LLM Preview'}
            </span>
            {chatResponse.source && (
              <StatusBadge tone={chatResponse.source === 'live' ? 'emerald' : 'amber'}>
                {chatResponse.source}
              </StatusBadge>
            )}
          </div>
          <MarkdownView content={chatResponse.text} />
        </div>
      )}
    </div>
  )
}
