'use client'

import { buildTenantHeaders } from './tenants'
import type { DemoProfile } from './types'

export async function apiFetch(
  path: string,
  profile: DemoProfile,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers)
  const tenantHeaders = buildTenantHeaders(profile)
  for (const [key, value] of Object.entries(tenantHeaders)) {
    headers.set(key, value)
  }
  return fetch(path, {
    ...init,
    headers,
    cache: 'no-store',
  })
}
