import { NextRequest, NextResponse } from 'next/server'
import {
  buildUpstreamHeaders,
  fetchWithTimeout,
  getOpsAgentBaseUrl,
  isReachabilityStatus,
  resolveRequestIdentity,
} from '@/lib/backend'
import { resumeDemoRun } from '@/lib/demo-data'

export const dynamic = 'force-dynamic'

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params
  const identity = resolveRequestIdentity(req)
  const body = await req.json().catch(() => ({}))
  const decision = body.decision === 'reject' ? 'reject' : 'approve'
  const comment = typeof body.comment === 'string' ? body.comment : ''

  const opsUrl = getOpsAgentBaseUrl()
  if (opsUrl) {
    try {
      const res = await fetchWithTimeout(
        `${opsUrl}/v1/runs/${encodeURIComponent(id)}/resume`,
        {
          method: 'POST',
          headers: buildUpstreamHeaders(identity, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ decision, comment }),
        },
        15000
      )
      if (!isReachabilityStatus(res.status)) {
        const data = await res.json().catch(() => ({}))
        return NextResponse.json(
          { ...data, _source: 'live' },
          { status: res.status, headers: { 'X-Data-Source': 'live' } }
        )
      }
    } catch {
      // Fall through to demo mode
    }
  }

  const demo = resumeDemoRun(
    id,
    identity.tenantId,
    identity.userRole,
    identity.userId,
    decision,
    comment
  )
  return NextResponse.json(
    { ...demo.body, _source: 'demo' },
    { status: demo.status, headers: { 'X-Data-Source': 'demo' } }
  )
}
