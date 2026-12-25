import type { NextRequest } from 'next/server'
import { DEMO_PROFILE_COOKIE, getDemoProfileById, getDemoProfileByTenantAndRole } from './tenants'
import type { DemoProfile, UserRole } from './types'

export interface RequestIdentity {
  tenantId: string
  userRole: UserRole
  userId: string
  requestId: string
  authorization?: string | null
  profile: DemoProfile
}

export function getGatewayBaseUrl(): string | null {
  const env = process.env.DPDP_GATEWAY_URL?.trim()
  if (env) return env.replace(/\/$/, '')
  if (process.env.VERCEL === '1') return null
  return 'http://localhost:8001'
}

export function getOpsAgentBaseUrl(): string | null {
  const env = process.env.OPS_AGENT_URL?.trim()
  if (env) return env.replace(/\/$/, '')
  if (process.env.VERCEL === '1') return null
  return 'http://localhost:8002'
}

export function resolveRequestIdentity(req: NextRequest): RequestIdentity {
  const cookieId = req.cookies.get(DEMO_PROFILE_COOKIE)?.value
  const cookieProfile = getDemoProfileById(cookieId)

  const headerTenant = req.headers.get('x-tenant-id')?.trim()
  const headerRole = req.headers.get('x-user-role')?.trim()
  const headerUser = req.headers.get('x-user-id')?.trim()
  const headerReqId = req.headers.get('x-request-id')?.trim()

  const tenantId = headerTenant || cookieProfile.tenantId
  const userRole: UserRole =
    headerRole === 'approver' || headerRole === 'agent' ? headerRole : cookieProfile.role
  const userId = headerUser || cookieProfile.userId
  const requestId = headerReqId || `req_${crypto.randomUUID().slice(0, 8)}`
  const authorization = req.headers.get('authorization')

  return {
    tenantId,
    userRole,
    userId,
    requestId,
    authorization,
    profile: getDemoProfileByTenantAndRole(tenantId, userRole),
  }
}

export function buildUpstreamHeaders(
  identity: RequestIdentity,
  extra?: Record<string, string>
): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Tenant-Id': identity.tenantId,
    'X-User-Role': identity.userRole,
    'X-User-Id': identity.userId,
    'X-Request-Id': identity.requestId,
    ...extra,
  }
  if (identity.authorization) {
    headers.Authorization = identity.authorization
  }
  return headers
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 2500
): Promise<Response> {
  return fetch(url, {
    ...init,
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  })
}

export function isReachabilityStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504
}
