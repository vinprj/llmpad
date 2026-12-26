import type { DemoProfile } from './types'

export const ACME_TENANT_ID = '11111111-1111-1111-1111-111111111111'
export const KAVERI_TENANT_ID = '22222222-2222-2222-2222-222222222222'

export const DEMO_PROFILE_COOKIE = 'setukavach_demo_profile'
export const DEMO_PROFILE_STORAGE_KEY = 'setukavach_demo_profile'
export const THEME_STORAGE_KEY = 'setukavach_theme'

export const DEMO_PROFILES: DemoProfile[] = [
  {
    id: 'acme-agent',
    label: 'Acme FinOps — Support agent',
    shortLabel: 'Acme Agent',
    tenantId: ACME_TENANT_ID,
    tenantSlug: 'acme-finops',
    tenantName: 'Acme FinOps',
    userId: 'usr_acme_agent_01',
    userEmail: 'agent.demo@acmefinops.example',
    role: 'agent',
    roleLabel: 'Support agent (no approvals)',
    description:
      'Can review tickets and draft replies, but cannot approve refunds or bank changes.',
    isIsolationTenant: false,
  },
  {
    id: 'acme-approver',
    label: 'Acme FinOps — Manager',
    shortLabel: 'Acme Manager',
    tenantId: ACME_TENANT_ID,
    tenantSlug: 'acme-finops',
    tenantName: 'Acme FinOps',
    userId: 'usr_acme_approver_01',
    userEmail: 'approver.demo@acmefinops.example',
    role: 'approver',
    roleLabel: 'Manager (can approve)',
    description:
      'Can review tickets and approve or reject sensitive actions inside Acme FinOps.',
    isIsolationTenant: false,
  },
  {
    id: 'kaveri-approver',
    label: 'Kaveri Retail — Separate company',
    shortLabel: 'Kaveri Retail',
    tenantId: KAVERI_TENANT_ID,
    tenantSlug: 'kaveri-retail',
    tenantName: 'Kaveri Retail',
    userId: 'usr_kaveri_approver_01',
    userEmail: 'ops.lead@kaveriretail.example',
    role: 'approver',
    roleLabel: 'Manager (separate company)',
    description:
      'Switch here to confirm you only see Kaveri Retail records — never Acme FinOps data.',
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
