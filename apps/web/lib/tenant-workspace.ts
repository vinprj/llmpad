import { ACME_TENANT_ID, KAVERI_TENANT_ID } from './tenants'

export interface TeamMember {
  id: string
  tenantId: string
  name: string
  email: string
  role: 'agent' | 'approver'
  status: 'active' | 'invited'
  lastActive: string
}

export interface ApiKeyRecord {
  id: string
  tenantId: string
  name: string
  prefix: string
  masked: string
  scope: 'gateway' | 'ops' | 'full'
  createdAt: string
  lastUsed: string
  revoked: boolean
}

export interface PolicyRule {
  id: string
  tenantId: string
  title: string
  category: 'refund' | 'upi' | 'fraud' | 'privacy'
  summary: string
  requiresApproval: boolean
  enabled: boolean
}

const TEAM_STORAGE_KEY = 'setukavach_team_v1'
const KEYS_STORAGE_KEY = 'setukavach_api_keys_v1'
const POLICIES_STORAGE_KEY = 'setukavach_policies_v1'

export const DEFAULT_TEAM: TeamMember[] = [
  {
    id: 'mem_acme_1',
    tenantId: ACME_TENANT_ID,
    name: 'Ananya Deshmukh',
    email: 'agent.demo@acmefinops.example',
    role: 'agent',
    status: 'active',
    lastActive: 'Active now',
  },
  {
    id: 'mem_acme_2',
    tenantId: ACME_TENANT_ID,
    name: 'Siddharth Rao',
    email: 'approver.demo@acmefinops.example',
    role: 'approver',
    status: 'active',
    lastActive: '12 min ago',
  },
  {
    id: 'mem_acme_3',
    tenantId: ACME_TENANT_ID,
    name: 'Neha Verma',
    email: 'risk.lead@acmefinops.example',
    role: 'approver',
    status: 'active',
    lastActive: '2 hours ago',
  },
  {
    id: 'mem_kaveri_1',
    tenantId: KAVERI_TENANT_ID,
    name: 'Karthik Menon',
    email: 'ops.lead@kaveriretail.example',
    role: 'approver',
    status: 'active',
    lastActive: 'Active now',
  },
  {
    id: 'mem_kaveri_2',
    tenantId: KAVERI_TENANT_ID,
    name: 'Divya Krishnan',
    email: 'support@kaveriretail.example',
    role: 'agent',
    status: 'active',
    lastActive: '35 min ago',
  },
]

export const DEFAULT_API_KEYS: ApiKeyRecord[] = [
  {
    id: 'key_acme_gw_01',
    tenantId: ACME_TENANT_ID,
    name: 'Production privacy proxy',
    prefix: 'skv_live_9f2a',
    masked: 'skv_live_9f2a••••••••7c1d',
    scope: 'gateway',
    createdAt: '2026-10-14',
    lastUsed: '4 min ago',
    revoked: false,
  },
  {
    id: 'key_acme_ops_01',
    tenantId: ACME_TENANT_ID,
    name: 'Support desk integration',
    prefix: 'skv_ops_3b8e',
    masked: 'skv_ops_3b8e••••••••42ab',
    scope: 'ops',
    createdAt: '2026-11-02',
    lastUsed: '1 hour ago',
    revoked: false,
  },
  {
    id: 'key_kaveri_01',
    tenantId: KAVERI_TENANT_ID,
    name: 'Kaveri checkout bridge',
    prefix: 'skv_live_7d1c',
    masked: 'skv_live_7d1c••••••••90ef',
    scope: 'full',
    createdAt: '2026-11-20',
    lastUsed: '19 min ago',
    revoked: false,
  },
]

export const DEFAULT_POLICIES: PolicyRule[] = [
  {
    id: 'pol_acme_1',
    tenantId: ACME_TENANT_ID,
    title: 'Damaged delivery refunds',
    category: 'refund',
    summary: 'Refunds above your configured INR limit pause until a Manager approves payout.',
    requiresApproval: true,
    enabled: true,
  },
  {
    id: 'pol_acme_2',
    tenantId: ACME_TENANT_ID,
    title: 'Seller-cancelled cashback reversals',
    category: 'refund',
    summary: 'Small reversals within the company limit can draft replies immediately.',
    requiresApproval: false,
    enabled: true,
  },
  {
    id: 'pol_acme_3',
    tenantId: ACME_TENANT_ID,
    title: 'Payout UPI or bank account changes',
    category: 'upi',
    summary: 'Every payout destination change requires verified ID and Manager approval.',
    requiresApproval: true,
    enabled: true,
  },
  {
    id: 'pol_acme_4',
    tenantId: ACME_TENANT_ID,
    title: 'Repeat chargeback fraud flags',
    category: 'fraud',
    summary: 'Account freezes or fraud flags pause for human review before taking effect.',
    requiresApproval: true,
    enabled: true,
  },
  {
    id: 'pol_kaveri_1',
    tenantId: KAVERI_TENANT_ID,
    title: 'Retail return window refunds',
    category: 'refund',
    summary: 'Returns within 7 days are drafted automatically; higher values need approval.',
    requiresApproval: true,
    enabled: true,
  },
  {
    id: 'pol_kaveri_2',
    tenantId: KAVERI_TENANT_ID,
    title: 'Store credit and UPI masking',
    category: 'privacy',
    summary: 'Phone numbers and UPI IDs shared on WhatsApp are masked before AI triage.',
    requiresApproval: false,
    enabled: true,
  },
]

function readList<T>(key: string, fallback: T[]): T[] {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as T[]) : fallback
  } catch {
    return fallback
  }
}

function writeList<T>(key: string, items: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items))
  } catch {
    // Ignore storage quota errors
  }
}

export const loadTeam = () => readList<TeamMember>(TEAM_STORAGE_KEY, DEFAULT_TEAM)
export const saveTeam = (items: TeamMember[]) => writeList(TEAM_STORAGE_KEY, items)

export const loadApiKeys = () => readList<ApiKeyRecord>(KEYS_STORAGE_KEY, DEFAULT_API_KEYS)
export const saveApiKeys = (items: ApiKeyRecord[]) => writeList(KEYS_STORAGE_KEY, items)

export const loadPolicies = () => readList<PolicyRule>(POLICIES_STORAGE_KEY, DEFAULT_POLICIES)
export const savePolicies = (items: PolicyRule[]) => writeList(POLICIES_STORAGE_KEY, items)

export function generateDemoKey(scope: ApiKeyRecord['scope']): { full: string; prefix: string; masked: string } {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  const prefix = `skv_${scope === 'ops' ? 'ops' : 'demo'}_${hex.slice(0, 4)}`
  return {
    full: `${prefix}${hex.slice(4)}`,
    prefix,
    masked: `${prefix}••••••••${hex.slice(-4)}`,
  }
}
