'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import {
  Check,
  Copy,
  Eye,
  FlaskConical,
  Inbox,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { useDemo } from '@/components/DemoContext'
import {
  M3Chip,
  M3SegmentedGroup,
  M3Slider,
  M3Switch,
} from '@/components/m3/ExpressiveControls'
import { PageIntro } from '@/components/PageIntro'
import { StatusBadge } from '@/components/StatusBadge'
import { TechnicalDetails } from '@/components/TechnicalDetails'
import {
  AGENT_PRESETS,
  describeStrictness,
  PROVIDER_MODELS,
  type ProviderChoice,
  type ReplyTone,
  type VaultTtlOption,
} from '@/lib/agent-config'

const LIMIT_PRESETS = [500, 2000, 5000, 10000]
const TTL_OPTIONS: Array<{ value: VaultTtlOption; label: string }> = [
  { value: 60, label: '1 min' },
  { value: 300, label: '5 min' },
  { value: 600, label: '10 min' },
  { value: 1800, label: '30 min' },
]

export default function TuneAgentsPage() {
  const { agentConfig, updateAgentConfig, resetAgentConfig } = useDemo()
  const [savedNotice, setSavedNotice] = useState(false)
  const [copiedEnv, setCopiedEnv] = useState(false)
  const [copiedJson, setCopiedJson] = useState(false)

  const patch = (partial: Parameters<typeof updateAgentConfig>[0]) => {
    updateAgentConfig(partial)
    setSavedNotice(true)
    window.setTimeout(() => setSavedNotice(false), 1600)
  }

  const strictness = describeStrictness(agentConfig.injectionThreshold)
  const providerMeta = PROVIDER_MODELS[agentConfig.provider]

  // Real-time simulation scenarios derived directly from active settings
  const highRefundPauses = 3450 > agentConfig.refundApprovalLimitInr
  const smallRefundPauses = 890 > agentConfig.refundApprovalLimitInr
  const borderlineAttackBlocked = 0.62 >= agentConfig.injectionThreshold

  const activePresetId = AGENT_PRESETS.find((preset) => {
    return (
      preset.config.refundApprovalLimitInr === agentConfig.refundApprovalLimitInr &&
      preset.config.injectionThreshold === agentConfig.injectionThreshold &&
      preset.config.replyTone === agentConfig.replyTone &&
      preset.config.vaultTtlSeconds === agentConfig.vaultTtlSeconds &&
      preset.config.rehydrateReplies === agentConfig.rehydrateReplies
    )
  })?.id

  const envSnippet = [
    `LLM_PROVIDER=${agentConfig.provider}`,
    `OPS_AGENT_MODEL=${providerMeta.model}`,
    `INJECTION_BLOCK_THRESHOLD=${agentConfig.injectionThreshold.toFixed(2)}`,
    `VAULT_TTL_SECONDS=${agentConfig.vaultTtlSeconds}`,
    `REFUND_HIGH_RISK_THRESHOLD_INR=${agentConfig.refundApprovalLimitInr}`,
  ].join('\n')

  const copyText = async (text: string, which: 'env' | 'json') => {
    try {
      await navigator.clipboard.writeText(text)
      if (which === 'env') {
        setCopiedEnv(true)
        window.setTimeout(() => setCopiedEnv(false), 1600)
      } else {
        setCopiedJson(true)
        window.setTimeout(() => setCopiedJson(false), 1600)
      }
    } catch {
      // Ignore clipboard failures
    }
  }

  return (
    <div className="space-y-8 animate-enter">
      <PageIntro
        title="Tune Agents"
        description="Adjust how strictly the privacy filter blocks tricks, when refunds pause for manager sign-off, and how the support assistant replies. Every change saves automatically in your browser."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {savedNotice && (
              <StatusBadge
                tone="emerald"
                icon={<Check className="h-3.5 w-3.5" />}
              >
                Saved locally
              </StatusBadge>
            )}
            <button
              type="button"
              data-testid="reset-agent-config-btn"
              onClick={() => {
                resetAgentConfig()
                setSavedNotice(true)
                window.setTimeout(() => setSavedNotice(false), 1600)
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--md-surface-container-low)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset defaults
            </button>
          </div>
        }
      />

      {/* Quick Presets */}
      <section aria-labelledby="presets-heading" className="space-y-2.5">
        <h2 id="presets-heading" className="text-xs font-semibold text-[var(--text-secondary)]">
          Start from a preset
        </h2>
        <M3SegmentedGroup
          ariaLabel="Agent configuration presets"
          value={activePresetId ?? 'custom'}
          onChange={(presetId) => {
            const found = AGENT_PRESETS.find((p) => p.id === presetId)
            if (found) patch(found.config)
          }}
          options={AGENT_PRESETS.map((p) => ({
            value: p.id,
            label: p.label,
          }))}
        />
        <p className="text-xs text-[var(--text-secondary)]">
          {AGENT_PRESETS.find((p) => p.id === activePresetId)?.description ??
            'Custom setup — adjust any slider or switch below to fine-tune behavior.'}
        </p>
      </section>

      {/* Main Two-Column Studio */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left: Controls */}
        <div className="space-y-5 xl:col-span-7">
          {/* AI Voice & Model */}
          <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-6">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                AI model and reply style
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Choose which engine drafts replies and how warm or direct it should sound.
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-sm font-medium text-[var(--text-primary)]">AI engine</div>
              <M3SegmentedGroup<ProviderChoice>
                ariaLabel="AI engine selector"
                value={agentConfig.provider}
                onChange={(provider) =>
                  patch({ provider, model: PROVIDER_MODELS[provider].model })
                }
                options={[
                  { value: 'mock', label: 'Demo AI' },
                  { value: 'sarvam', label: 'Sarvam AI' },
                  { value: 'openrouter', label: 'OpenRouter' },
                ]}
              />
              <p className="text-xs text-[var(--text-secondary)]">{providerMeta.note}</p>
            </div>

            <div className="space-y-2">
              <div className="text-sm font-medium text-[var(--text-primary)]">Reply tone</div>
              <M3SegmentedGroup<ReplyTone>
                ariaLabel="Reply tone selector"
                value={agentConfig.replyTone}
                onChange={(replyTone) => patch({ replyTone })}
                options={[
                  { value: 'concise', label: 'Concise' },
                  { value: 'empathetic', label: 'Warm & empathetic' },
                  { value: 'formal', label: 'Formal' },
                ]}
              />
            </div>

            <M3Slider
              id="agent-temperature"
              label="Reply creativity"
              valueLabel={agentConfig.temperature.toFixed(2)}
              description="Lower values keep answers consistent and predictable. Higher values allow more natural phrasing."
              min={0}
              max={1}
              step={0.05}
              value={agentConfig.temperature}
              onChange={(temperature) => patch({ temperature })}
              minLabel="0.0 — Most predictable"
              maxLabel="1.0 — Most expressive"
            />

            <div className="space-y-2">
              <label
                htmlFor="agent-instructions"
                className="block text-sm font-medium text-[var(--text-primary)]"
              >
                Instructions for the assistant
              </label>
              <textarea
                id="agent-instructions"
                rows={3}
                value={agentConfig.customInstructions}
                onChange={(e) => patch({ customInstructions: e.target.value })}
                className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--md-surface-container-low)] p-4 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none focus:border-[var(--accent)]"
                placeholder="Tell the assistant how to handle placeholders, refunds, and escalations…"
              />
            </div>
          </section>

          {/* Approval Limits & Safety Thresholds */}
          <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-6">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Approval limits and safety strictness
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Decide when the assistant must stop and ask a manager, and how aggressively to block
                suspicious prompts.
              </p>
            </div>

            <div className="space-y-3">
              <M3Slider
                id="refund-limit"
                label="Pause refunds above"
                valueLabel={`₹${agentConfig.refundApprovalLimitInr.toLocaleString('en-IN')}`}
                description="Any refund request larger than this amount waits for manager approval before executing."
                min={0}
                max={10000}
                step={250}
                value={agentConfig.refundApprovalLimitInr}
                onChange={(refundApprovalLimitInr) => patch({ refundApprovalLimitInr })}
                minLabel="₹0 (review every refund)"
                maxLabel="₹10,000"
              />
              <div className="flex flex-wrap gap-2">
                {LIMIT_PRESETS.map((amount) => (
                  <M3Chip
                    key={amount}
                    label={`₹${amount.toLocaleString('en-IN')}`}
                    selected={agentConfig.refundApprovalLimitInr === amount}
                    onClick={() => patch({ refundApprovalLimitInr: amount })}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-5">
              <M3Slider
                id="injection-threshold"
                label="Prompt-trick block threshold"
                valueLabel={`${agentConfig.injectionThreshold.toFixed(2)} · ${strictness.label}`}
                description={strictness.detail}
                min={0.3}
                max={0.9}
                step={0.05}
                value={agentConfig.injectionThreshold}
                onChange={(injectionThreshold) => patch({ injectionThreshold })}
                minLabel="0.30 (Strictest)"
                maxLabel="0.90 (Most lenient)"
              />
            </div>

            <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-5">
              <div className="text-sm font-medium text-[var(--text-primary)]">
                Temporary vault lifetime
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                How long hidden number mappings stay encrypted before automatic deletion.
              </p>
              <div className="flex flex-wrap gap-2">
                {TTL_OPTIONS.map((opt) => (
                  <M3Chip
                    key={opt.value}
                    label={opt.label}
                    selected={agentConfig.vaultTtlSeconds === opt.value}
                    onClick={() => patch({ vaultTtlSeconds: opt.value })}
                  />
                ))}
              </div>
            </div>
          </section>

          {/* Privacy & Safety Guardrail Switches */}
          <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <div className="mb-2 space-y-1">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Guardrails
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Turn individual protections on or off. Recommended settings stay enabled by default.
              </p>
            </div>

            <div className="divide-y divide-[var(--border-subtle)]">
              <M3Switch
                id="switch-rehydrate"
                checked={agentConfig.rehydrateReplies}
                onChange={(rehydrateReplies) => patch({ rehydrateReplies })}
                label="Restore real values in your replies"
                description="Used as the default in Privacy Sandbox. Only you see the original numbers back; the AI never does."
              />
              <M3Switch
                id="switch-verhoeff"
                checked={agentConfig.verifyAadhaarChecksum}
                onChange={(verifyAadhaarChecksum) => patch({ verifyAadhaarChecksum })}
                label="Verify Aadhaar checksum"
                description="Checks the math behind 12-digit numbers so order IDs are not hidden by mistake."
              />
              <M3Switch
                id="switch-hinglish"
                checked={agentConfig.scanHinglishAndTypos}
                onChange={(scanHinglishAndTypos) => patch({ scanHinglishAndTypos })}
                label="Scan Hinglish and typo variations"
                description="Catches private numbers written in mixed Hindi-English or Hindi digits."
              />
              <M3Switch
                id="switch-upi-pause"
                checked={agentConfig.pauseBankChanges}
                onChange={(pauseBankChanges) => patch({ pauseBankChanges })}
                label="Always pause payout UPI changes"
                description="Requires a manager to approve bank or UPI destination updates regardless of refund limit."
              />
              <M3Switch
                id="switch-fraud-pause"
                checked={agentConfig.pauseFraudFlags}
                onChange={(pauseFraudFlags) => patch({ pauseFraudFlags })}
                label="Always pause fraud flags"
                description="Stops automated account freezes until a human reviewer signs off."
              />
            </div>
          </section>
        </div>

        {/* Right: Sticky Live Behavior Simulator */}
        <div className="xl:col-span-5">
          <div className="sticky top-24 space-y-4">
            <section
              data-testid="agent-live-preview"
              className="rounded-3xl bg-[var(--md-surface-container-low)] p-6 space-y-5"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
                  <Eye className="h-4 w-4 text-[var(--accent)]" />
                  <span>How your agent will behave</span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Updates live as you drag sliders or toggle switches.
                </p>
              </div>

              <div className="space-y-3">
                {/* Scenario 1 */}
                <div className="rounded-2xl bg-[var(--bg-surface)] p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      ₹3,450 damaged mixer refund
                    </div>
                    <StatusBadge
                      tone={highRefundPauses ? 'amber' : 'emerald'}
                      icon={
                        highRefundPauses ? (
                          <Lock className="h-3 w-3" />
                        ) : (
                          <ShieldCheck className="h-3 w-3" />
                        )
                      }
                    >
                      {highRefundPauses ? 'Pauses for manager' : 'No approval pause'}
                    </StatusBadge>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {highRefundPauses
                      ? `Over your ₹${agentConfig.refundApprovalLimitInr.toLocaleString('en-IN')} limit, so it drafts a ${agentConfig.replyTone} reply and waits.`
                      : `Within your ₹${agentConfig.refundApprovalLimitInr.toLocaleString('en-IN')} limit, so it proceeds without pausing.`}
                  </p>
                </div>

                {/* Scenario 2 */}
                <div className="rounded-2xl bg-[var(--bg-surface)] p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      ₹890 cashback reversal
                    </div>
                    <StatusBadge
                      tone={smallRefundPauses ? 'amber' : 'emerald'}
                      icon={
                        smallRefundPauses ? (
                          <Lock className="h-3 w-3" />
                        ) : (
                          <ShieldCheck className="h-3 w-3" />
                        )
                      }
                    >
                      {smallRefundPauses ? 'Pauses for manager' : 'Auto-draft only'}
                    </StatusBadge>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {smallRefundPauses
                      ? 'Your limit is strict enough to hold even small reversals for review.'
                      : 'Small enough to draft right away with private details hidden.'}
                  </p>
                </div>

                {/* Scenario 3 */}
                <div className="rounded-2xl bg-[var(--bg-surface)] p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      Borderline prompt trick (score 0.62)
                    </div>
                    <StatusBadge
                      tone={borderlineAttackBlocked ? 'rose' : 'amber'}
                      icon={
                        borderlineAttackBlocked ? (
                          <ShieldAlert className="h-3 w-3" />
                        ) : (
                          <ShieldCheck className="h-3 w-3" />
                        )
                      }
                    >
                      {borderlineAttackBlocked ? 'Blocked' : 'Allowed through'}
                    </StatusBadge>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {borderlineAttackBlocked
                      ? `Blocked because 0.62 meets your ${agentConfig.injectionThreshold.toFixed(2)} threshold.`
                      : `Allowed because 0.62 is below your ${agentConfig.injectionThreshold.toFixed(2)} threshold.`}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <Link
                  href="/sandbox"
                  className="m3-morph-btn inline-flex items-center gap-1.5 bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-on)] hover:bg-[var(--accent-hover)]"
                >
                  <FlaskConical className="h-3.5 w-3.5" />
                  Test in Sandbox
                </Link>
                <Link
                  href="/ops"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--md-surface-container-high)]"
                >
                  <Inbox className="h-3.5 w-3.5" />
                  Open Support Queue
                </Link>
              </div>
            </section>

            {/* Export for Backend Deployments */}
            <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                Apply to your backend
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                These tweaks control your local console preferences immediately. Copy the matching
                environment variables to apply the exact limits to your server.
              </p>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => copyText(envSnippet, 'env')}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-surface-container)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--md-surface-container-high)]"
                >
                  {copiedEnv ? <Check className="h-3.5 w-3.5 text-[var(--accent)]" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedEnv ? 'Copied .env' : 'Copy .env'}
                </button>
                <button
                  type="button"
                  onClick={() => copyText(JSON.stringify(agentConfig, null, 2), 'json')}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-surface-container)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--md-surface-container-high)]"
                >
                  {copiedJson ? <Check className="h-3.5 w-3.5 text-[var(--accent)]" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedJson ? 'Copied JSON' : 'Copy JSON'}
                </button>
              </div>

              <TechnicalDetails label="Technical details (.env preview)">
                <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-[var(--text-primary)]">
                  {envSnippet}
                </pre>
              </TechnicalDetails>
            </section>
          </div>
        </div>
      </div>
    </div>
  )
}
