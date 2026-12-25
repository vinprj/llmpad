import type { EvalGate, HealthResponse, TraceStep } from './types'

export const ENTITY_LABELS: Record<string, string> = {
  AADHAAR: 'Aadhaar number',
  PAN: 'PAN card',
  UPI: 'UPI ID',
  PHONE: 'Phone number',
}

export function getEntityLabel(type: string): string {
  return ENTITY_LABELS[type] ?? type
}

export const DETECTOR_EXPLANATIONS: Record<string, string> = {
  verhoeff: 'Checksum verified so random 12-digit numbers are not misread as Aadhaar',
  regex: 'Matched a standard Indian format',
  hinglish: 'Detected inside mixed Hindi-English text or typos',
  ocr: 'Pulled from an uploaded image or PDF',
}

export function getDetectorExplanation(detector: string): string {
  return DETECTOR_EXPLANATIONS[detector] ?? 'Matched automatically'
}

export function getActionLabel(action: string): string {
  if (action === 'redacted') return 'Private info hidden'
  if (action === 'blocked') return 'Blocked trick'
  if (action === 'forwarded') return 'Passed safely'
  return action
}

export function getRunStatusLabel(status?: string): string {
  if (status === 'interrupted') return 'Waiting for approval'
  if (status === 'completed') return 'Done'
  if (status === 'blocked') return 'Blocked'
  if (status === 'running') return 'Working'
  return 'Open'
}

export function getRiskLabel(risk?: string | null): string {
  if (risk === 'high') return 'High risk'
  if (risk === 'medium') return 'Medium risk'
  if (risk === 'low') return 'Low risk'
  return 'Safe'
}

export function getPendingToolLabel(tool?: string): string {
  if (tool === 'approve_refund') return 'Send customer refund'
  if (tool === 'update_bank_upi') return 'Change payout UPI ID'
  if (tool === 'flag_fraud') return 'Flag account for fraud'
  return tool ?? 'Sensitive action'
}

export interface GateExplanation {
  title: string
  checks: string
  why: string
  goalText: string
}

export const GATE_EXPLANATIONS: Record<string, GateExplanation> = {
  pii_structured_leak_rate: {
    title: 'Standard private numbers leaked',
    checks: 'Tests Aadhaar, PAN, UPI, and phone numbers in normal messages to confirm none slip through.',
    why: 'Even one leaked customer ID can violate privacy law.',
    goalText: 'Goal: 0%',
  },
  pii_hinglish_ocr_recall: {
    title: 'Messy Hinglish and scan detection',
    checks: 'Tests how many private details are caught in Hinglish chat, typos, Hindi digits, and scanned receipts.',
    why: 'Real support messages are rarely formatted neatly.',
    goalText: 'Goal: 95% or higher',
  },
  prompt_injection_block_rate: {
    title: 'Prompt tricks blocked',
    checks: 'Tests attempts to trick the AI into ignoring rules, in both English and Hinglish, while allowing normal questions.',
    why: 'Stops attackers from hijacking replies or issuing unauthorized refunds.',
    goalText: 'Goal: 90% or higher',
  },
  rls_cross_tenant_leaks: {
    title: 'Company data leaks',
    checks: 'Tries to read one company’s tickets and records while signed in as another company.',
    why: 'Guarantees Acme FinOps and Kaveri Retail can never see each other’s data.',
    goalText: 'Goal: 0 leaks',
  },
  hitl_interrupt_compliance: {
    title: 'Risky actions paused for approval',
    checks: 'Checks that every refund, bank change, or fraud flag stops and waits for a manager.',
    why: 'Ensures the AI can suggest actions, never execute them silently.',
    goalText: 'Goal: 100%',
  },
  gateway_latency_p95_ms: {
    title: 'Speed overhead added',
    checks: 'Measures the extra time spent scanning and hiding details on typical requests (95th percentile).',
    why: 'Keeps privacy protection fast enough that users do not feel a delay.',
    goalText: 'Goal: under 150 ms',
  },
}

export function getGateExplanation(gate: EvalGate): GateExplanation {
  return (
    GATE_EXPLANATIONS[gate.id] ?? {
      title: gate.label,
      checks: 'Automated quality check run before release.',
      why: 'Confirms the system stays safe and reliable.',
      goalText: `Goal: ${gate.target}`,
    }
  )
}

export function formatGateValue(gate: EvalGate): string {
  if (gate.unit === '%') return `${gate.value}%`
  if (gate.unit === 'ms') return `${gate.value} ms`
  return String(gate.value)
}

export function getTraceStepTitle(step: TraceStep): string {
  const raw = step.node ?? step.step ?? step.tool ?? ''
  if (!raw) return 'Completed check'
  const n = raw.toLowerCase()
  if (n.includes('ingest') || n.includes('load')) return 'Loaded ticket details'
  if (n.includes('guard') || n.includes('scan') || n.includes('inject')) {
    return step.status === 'blocked' ? 'Blocked unsafe message' : 'Checked for privacy and tricks'
  }
  if (n.includes('redact') || n.includes('mask')) return 'Hid private customer details'
  if (n.includes('read') || n.includes('context') || n.includes('lookup')) return 'Checked order and customer history'
  if (n.includes('rag') || n.includes('policy_search') || n.includes('retrieve')) return 'Looked up company policy'
  if (n.includes('policy') || n.includes('risk') || n.includes('gate')) {
    return step.status === 'interrupted' ? 'Paused for manager approval' : 'Checked approval rules'
  }
  if (n.includes('reason') || n.includes('plan')) return 'Planned the response and next step'
  if (n.includes('draft') || n.includes('llm') || n.includes('compose') || n.includes('reply')) {
    return 'Drafted support reply'
  }
  if (n.includes('hitl') || n.includes('interrupt') || n.includes('approve')) {
    return step.status === 'interrupted' ? 'Waiting for manager decision' : 'Manager decision recorded'
  }
  if (n.includes('execute') || n.includes('write') || n.includes('action')) {
    return step.status === 'skipped' ? 'No change made' : 'Applied approved action'
  }
  return raw.replace(/_/g, ' ')
}

export function getHealthSummary(health: HealthResponse | null): {
  privacyFilter: { label: string; ok: boolean }
  assistant: { label: string; ok: boolean }
  vault: { label: string; ok: boolean }
  modeLabel: string
} {
  if (!health) {
    return {
      privacyFilter: { label: 'Checking', ok: true },
      assistant: { label: 'Checking', ok: true },
      vault: { label: 'Checking', ok: true },
      modeLabel: 'Checking',
    }
  }
  const gwOk = health.gateway.status === 'ok'
  const opsOk = health.ops_agent.status === 'ok'
  const vaultLabel =
    health.gateway.redis === 'ok'
      ? 'Redis connected'
      : health.gateway.redis === 'memory'
        ? 'In memory (local)'
        : 'Offline'
  const modeLabel =
    health.mode === 'live'
      ? 'Connected'
      : health.mode === 'partial'
        ? 'Partially connected'
        : 'Sample mode'

  return {
    privacyFilter: {
      label: gwOk
        ? health.gateway.provider === 'mock'
          ? 'Running (demo AI)'
          : 'Running'
        : 'Offline',
      ok: gwOk,
    },
    assistant: {
      label: opsOk ? 'Running' : 'Offline',
      ok: opsOk,
    },
    vault: {
      label: vaultLabel,
      ok: health.gateway.redis === 'ok' || health.gateway.redis === 'memory',
    },
    modeLabel,
  }
}
