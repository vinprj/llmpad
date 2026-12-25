import { NextRequest, NextResponse } from 'next/server'
import {
  buildUpstreamHeaders,
  fetchWithTimeout,
  getOpsAgentBaseUrl,
  isReachabilityStatus,
  resolveRequestIdentity,
} from '@/lib/backend'
import { DEMO_TICKETS } from '@/lib/demo-data'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const identity = resolveRequestIdentity(req)
  const opsUrl = getOpsAgentBaseUrl()
  const tenantId = req.nextUrl.searchParams.get('tenant_id')?.trim() || identity.tenantId

  if (opsUrl) {
    try {
      const res = await fetchWithTimeout(
        `${opsUrl}/v1/tickets?tenant_id=${encodeURIComponent(tenantId)}`,
        { headers: buildUpstreamHeaders({ ...identity, tenantId }) },
        3000
      )
      if (!isReachabilityStatus(res.status)) {
        const data = await res.json().catch(() => ({ tickets: [] }))
        return NextResponse.json(
          { ...data, _source: 'live' },
          { status: res.status, headers: { 'X-Data-Source': 'live' } }
        )
      }
    } catch {
      // Fall through to demo snapshot cleanly
    }
  }

  const tickets = DEMO_TICKETS.filter((t) => t.tenant_id === tenantId)
  return NextResponse.json(
    { tickets, _source: 'demo' },
    { headers: { 'X-Data-Source': 'demo' } }
  )
}
