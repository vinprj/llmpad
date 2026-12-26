export type ProviderChoice = 'mock' | 'sarvam' | 'openrouter'
export type ReplyTone = 'concise' | 'empathetic' | 'formal'
export type VaultTtlOption = 60 | 300 | 600 | 1800

export interface AgentConfig {
  provider: ProviderChoice
  model: string
  temperature: number
  replyTone: ReplyTone
  customInstructions: string
  refundApprovalLimitInr: number
  injectionThreshold: number
  rehydrateReplies: boolean
  vaultTtlSeconds: VaultTtlOption
  verifyAadhaarChecksum: boolean
  scanHinglishAndTypos: boolean
  pauseBankChanges: boolean
  pauseFraudFlags: boolean
}

export const AGENT_CONFIG_STORAGE_KEY = 'setukavach_agent_config_v1'

export const DEFAULT_AGENT_CONFIG: AgentConfig = {
  provider: 'mock',
  model: '',
  temperature: 0.2,
  replyTone: 'concise',
  customInstructions:
    'Acknowledge hidden placeholders cleanly without guessing private values. Escalate any refund above the company limit to a manager.',
  refundApprovalLimitInr: 2000,
  injectionThreshold: 0.7,
  rehydrateReplies: true,
  vaultTtlSeconds: 300,
  verifyAadhaarChecksum: true,
  scanHinglishAndTypos: true,
  pauseBankChanges: true,
  pauseFraudFlags: true,
}

export interface AgentPreset {
  id: 'balanced' | 'strict' | 'fast-demo'
  label: string
  description: string
  config: Partial<AgentConfig>
}

export const AGENT_PRESETS: AgentPreset[] = [
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'Recommended defaults for everyday support teams.',
    config: {
      refundApprovalLimitInr: 2000,
      injectionThreshold: 0.7,
      temperature: 0.2,
      replyTone: 'concise',
      vaultTtlSeconds: 300,
      rehydrateReplies: true,
      verifyAadhaarChecksum: true,
      scanHinglishAndTypos: true,
      pauseBankChanges: true,
      pauseFraudFlags: true,
    },
  },
  {
    id: 'strict',
    label: 'Strict compliance',
    description: 'Blocks borderline tricks and pauses smaller refunds for review.',
    config: {
      refundApprovalLimitInr: 500,
      injectionThreshold: 0.45,
      temperature: 0.1,
      replyTone: 'formal',
      vaultTtlSeconds: 60,
      rehydrateReplies: false,
      verifyAadhaarChecksum: true,
      scanHinglishAndTypos: true,
      pauseBankChanges: true,
      pauseFraudFlags: true,
    },
  },
  {
    id: 'fast-demo',
    label: 'Relaxed triage',
    description: 'Lets agents resolve higher amounts while keeping core privacy locks.',
    config: {
      refundApprovalLimitInr: 5000,
      injectionThreshold: 0.85,
      temperature: 0.35,
      replyTone: 'empathetic',
      vaultTtlSeconds: 600,
      rehydrateReplies: true,
      verifyAadhaarChecksum: true,
      scanHinglishAndTypos: true,
      pauseBankChanges: true,
      pauseFraudFlags: true,
    },
  },
]

export const PROVIDER_MODELS: Record<ProviderChoice, { label: string; model: string; note: string }> = {
  mock: {
    label: 'Demo AI',
    model: 'mock-dpdp-safe',
    note: 'Runs locally with zero API keys or billing.',
  },
  sarvam: {
    label: 'Sarvam AI',
    model: 'sarvam-105b',
    note: 'Tuned for Indian languages and Hinglish support.',
  },
  openrouter: {
    label: 'OpenRouter',
    model: 'google/gemma-4-26b-a4b-it:free',
    note: 'Optional cloud fallback model.',
  },
}

export function loadAgentConfig(): AgentConfig {
  if (typeof window === 'undefined') return DEFAULT_AGENT_CONFIG
  try {
    const raw = localStorage.getItem(AGENT_CONFIG_STORAGE_KEY)
    if (!raw) return DEFAULT_AGENT_CONFIG
    const parsed = JSON.parse(raw) as Partial<AgentConfig>
    return { ...DEFAULT_AGENT_CONFIG, ...parsed }
  } catch {
    return DEFAULT_AGENT_CONFIG
  }
}

export function saveAgentConfig(config: AgentConfig): void {
  try {
    localStorage.setItem(AGENT_CONFIG_STORAGE_KEY, JSON.stringify(config))
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function describeStrictness(threshold: number): { label: string; detail: string } {
  if (threshold <= 0.5) {
    return {
      label: 'Strict',
      detail: 'Stops suspicious phrasing early. May pause a few edge-case messages.',
    }
  }
  if (threshold <= 0.75) {
    return {
      label: 'Balanced',
      detail: 'Blocks clear manipulation attempts while letting normal questions through.',
    }
  }
  return {
    label: 'Lenient',
    detail: 'Only blocks very obvious attacks. Best when false alarms disrupt support.',
  }
}
