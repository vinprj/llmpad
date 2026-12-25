import { NextRequest, NextResponse } from 'next/server'
import {
  buildUpstreamHeaders,
  fetchWithTimeout,
  getGatewayBaseUrl,
  isReachabilityStatus,
  resolveRequestIdentity,
} from '@/lib/backend'
import { DEMO_AUDIT_EVENTS } from '@/lib/demo-data'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const identity = resolveRequestIdentity(req)
  const tenantId = req.nextUrl.searchParams.get('tenant_id')?.trim() || identity.tenantId
  const limit = Math.min(200, Math.max(1, Number(req.nextUrl.searchParams.get('limit') ?? 50)))
  const gwUrl = getGatewayBaseUrl()

  if (gwUrl) {
    try {
      const res = await fetchWithTimeout(
        `${gwUrl}/v1/audit?tenant_id=${encodeURIComponent(tenantId)}&limit=${limit}`,
        { headers: buildUpstreamHeaders({ ...identity, tenantId }) },
        3000
      )
      if (!isReachabilityStatus(res.status)) {
        const data = await res.json().catch(() => ({ events: [] }))
        return NextResponse.json(
          { ...data, _source: 'live' },
          { status: res.status, headers: { 'X-Data-Source': 'live' } }
        )
      }
    } catch {
      // Fall through to demo snapshot
    }
  }

  const events = DEMO_AUDIT_EVENTS.filter((e) => e.tenant_id === tenantId).slice(0, limit)
  return NextResponse.json(
    { events, _source: 'demo' },
    { headers: { 'X-Data-Source': 'demo' } }
  )
}
