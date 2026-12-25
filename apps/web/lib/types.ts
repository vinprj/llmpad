export type UserRole = 'agent' | 'approver'

export type DataSourceMode = 'live' | 'demo' | 'local_report' | 'partial'

export interface DemoProfile {
  id: 'acme-agent' | 'acme-approver' | 'kaveri-approver'
  label: string
  shortLabel: string
  tenantId: string
  tenantSlug: 'acme-finops' | 'kaveri-retail'
  tenantName: string
  userId: string
  userEmail: string
  role: UserRole
  roleLabel: string
  description: string
  isIsolationTenant: boolean
}

export type EntityType = 'AADHAAR' | 'PAN' | 'UPI' | 'PHONE'
export type DetectorType = 'verhoeff' | 'regex' | 'hinglish' | 'ocr'
export type Severity = 'none' | 'low' | 'medium' | 'high'

export interface DetectedEntity {
  type: EntityType
  token: string
  start: number
  end: number
  confidence: number
  detector: DetectorType
}

export interface InjectionResult {
  blocked: boolean
  risk_score: number
  matched_rules: string[]
  severity: Severity
}

export interface RedactResponse {
  request_id: string
  redacted_text: string
  entities: DetectedEntity[]
  injection: InjectionResult
  latency_ms: number
  _source?: DataSourceMode
}

export interface OcrResponse {
  request_id: string
  raw_preview: string | null
  extracted_text: string
  redacted_text: string
  entities: DetectedEntity[]
  injection: InjectionResult
  provider: 'sarvam' | 'mock' | string
  latency_ms: number
  _source?: DataSourceMode
}

export interface AuditEvent {
  id: string
  ts: string
  tenant_id: string
  request_id: string
  endpoint: string
  entity_counts: Partial<Record<EntityType | string, number>>
  injection_blocked: boolean
  risk_score: number
  provider: string
  latency_ms: number
  action: 'redacted' | 'blocked' | 'forwarded' | string
}

export interface AuditResponse {
  events: AuditEvent[]
  _source?: DataSourceMode
}

export interface Ticket {
  id: string
  tenant_id: string
  order_id: string
  customer_id: string
  customer_name?: string
  subject: string
  channel: string
  status?: string
  body: string
  amount_inr?: number
  order_status?: string
  payout_status?: string
  kyc_status?: string
  created_at?: string
  tags?: string[]
}

export interface TraceStep {
  node?: string
  step?: string
  status: 'ok' | 'blocked' | 'interrupted' | 'skipped' | 'error' | 'denied' | string
  tool?: string
  tool_type?: 'read' | 'write' | 'policy' | 'guard' | 'llm'
  latency_ms?: number
  summary: string
  details?: Record<string, unknown>
  data?: Record<string, unknown>
  ts?: string
}

export interface PendingAction {
  action_id?: string
  tool: 'approve_refund' | 'update_bank_upi' | 'flag_fraud' | string
  risk_tier: 'medium' | 'high' | string
  args: Record<string, unknown>
  reason?: string
  policy_reason?: string
  rationale?: string
  requires_role?: UserRole
  requires_hitl?: boolean
  policy_note?: string
}

export interface AgentRun {
  run_id: string
  ticket_id: string
  tenant_id: string
  status: 'running' | 'interrupted' | 'completed' | 'blocked' | string
  risk_tier?: 'low' | 'medium' | 'high' | string | null
  pending_action: PendingAction | null
  trace: TraceStep[]
  draft_reply: string
  redacted_context: string
  created_at?: string
  updated_at?: string
  decided_by?: string | null
  decision?: 'approve' | 'reject' | string | null
  decision_comment?: string | null
  execution_result?: Record<string, unknown> | null
  _source?: DataSourceMode
}

export interface EvalGate {
  id: string
  label: string
  target: string
  value: number
  unit: '%' | 'count' | 'ms' | string
  passed: boolean
  sample_count: number
}

export interface EvalReport {
  generated_at: string
  mode: 'mock' | 'live' | string
  overall_passed: boolean
  gates: EvalGate[]
  breakdown?: Record<string, unknown>
  _source?: DataSourceMode
}

export interface HealthResponse {
  status: 'ok' | 'degraded' | 'offline'
  mode: 'live' | 'partial' | 'demo'
  gateway: {
    status: 'ok' | 'error' | 'offline'
    redis: 'ok' | 'memory' | 'error' | 'offline'
    provider: string
    url_configured: boolean
  }
  ops_agent: {
    status: 'ok' | 'error' | 'offline'
    db: string
    mcp: 'mounted' | 'offline' | 'error' | string
    gateway_link?: string
    url_configured: boolean
  }
  checked_at: string
}
