import type { DemoProfile } from './types'

export const ACME_TENANT_ID = '11111111-1111-1111-1111-111111111111'
export const KAVERI_TENANT_ID = '22222222-2222-2222-2222-222222222222'

export const DEMO_PROFILE_COOKIE = 'llmpad_demo_profile'
export const DEMO_PROFILE_STORAGE_KEY = 'llmpad_demo_profile'
export const THEME_STORAGE_KEY = 'llmpad_theme'

export const DEMO_PROFILES: DemoProfile[] = [
  {
    id: 'acme-agent',
    label: 'Acme FinOps — Agent (Read-Only)',
    shortLabel: 'Acme · Agent',
    tenantId: ACME_TENANT_ID,
    tenantSlug: 'acme-finops',
    tenantName: 'Acme FinOps',
    userId: 'usr_acme_agent_01',
    userEmail: 'agent.demo@acmefinops.example',
    role: 'agent',
    roleLabel: 'Read-Only Agent',
    description: 'Can run read tools, triage tickets, draft replies, and trigger HITL gates. Cannot approve write actions (HTTP 403).',
    isIsolationTenant: false,
  },
  {
    id: 'acme-approver',
    label: 'Acme FinOps — Approver',
    shortLabel: 'Acme · Approver',
    tenantId: ACME_TENANT_ID,
    tenantSlug: 'acme-finops',
    tenantName: 'Acme FinOps',
    userId: 'usr_acme_approver_01',
    userEmail: 'approver.demo@acmefinops.example',
    role: 'approver',
    roleLabel: 'Approver',
    description: 'Full HITL approval rights for refunds > ₹2,000, UPI updates, and fraud flags inside Acme FinOps.',
    isIsolationTenant: false,
  },
  {
    id: 'kaveri-approver',
    label: 'Kaveri Retail — Tenant B (Isolation Test)',
    shortLabel: 'Kaveri · Tenant B',
    tenantId: KAVERI_TENANT_ID,
    tenantSlug: 'kaveri-retail',
    tenantName: 'Kaveri Retail',
    userId: 'usr_kaveri_approver_01',
    userEmail: 'ops.lead@kaveriretail.example',
    role: 'approver',
    roleLabel: 'Approver (Tenant B)',
    description: 'Separate organization UUID verifying strict RLS isolation across tickets, runs, and audit logs.',
    isIsolationTenant: true,
  },
]

export const DEFAULT_DEMO_PROFILE = DEMO_PROFILES[0]

export function getDemoProfileById(id?: string | null): DemoProfile {
  if (!id) return DEFAULT_DEMO_PROFILE
  return DEMO_PROFILES.find((p) => p.id === id) ?? DEFAULT_DEMO_PROFILE
}

export function getDemoProfileByTenantAndRole(
  tenantId?: string | null,
  role?: string | null
): DemoProfile {
  if (tenantId === KAVERI_TENANT_ID) {
    return DEMO_PROFILES[2]
  }
  if (role === 'approver') {
    return DEMO_PROFILES[1]
  }
  return DEMO_PROFILES[0]
}

export function buildTenantHeaders(profile: DemoProfile): Record<string, string> {
  return {
    'X-Tenant-Id': profile.tenantId,
    'X-User-Role': profile.role,
    'X-User-Id': profile.userId,
  }
}
