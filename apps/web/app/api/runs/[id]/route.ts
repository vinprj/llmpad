import { NextRequest, NextResponse } from 'next/server'
import {
  buildUpstreamHeaders,
  fetchWithTimeout,
  getOpsAgentBaseUrl,
  isReachabilityStatus,
  resolveRequestIdentity,
} from '@/lib/backend'
import { getDemoRun } from '@/lib/demo-data'

export const dynamic = 'force-dynamic'

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params
  const identity = resolveRequestIdentity(req)
  const tenantId = req.nextUrl.searchParams.get('tenant_id')?.trim() || identity.tenantId
  const opsUrl = getOpsAgentBaseUrl()

  if (opsUrl) {
    try {
      const res = await fetchWithTimeout(
        `${opsUrl}/v1/runs/${encodeURIComponent(id)}?tenant_id=${encodeURIComponent(tenantId)}`,
        { headers: buildUpstreamHeaders({ ...identity, tenantId }) },
        4000
      )
      if (!isReachabilityStatus(res.status)) {
        const data = await res.json().catch(() => ({}))
        return NextResponse.json(
          { ...data, _source: 'live' },
          { status: res.status, headers: { 'X-Data-Source': 'live' } }
        )
      }
    } catch {
      // Fall through to demo snapshot
    }
  }

  const run = getDemoRun(id, tenantId)
  if (!run) {
    return NextResponse.json(
      { error: { type: 'not_found', message: 'Run not found for active tenant.' }, _source: 'demo' },
      { status: 404, headers: { 'X-Data-Source': 'demo' } }
    )
  }
  return NextResponse.json(run, { headers: { 'X-Data-Source': 'demo' } })
}
