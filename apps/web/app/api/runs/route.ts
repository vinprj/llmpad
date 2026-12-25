import { NextRequest, NextResponse } from 'next/server'
import {
  buildUpstreamHeaders,
  fetchWithTimeout,
  getOpsAgentBaseUrl,
  isReachabilityStatus,
  resolveRequestIdentity,
} from '@/lib/backend'
import { createDemoRun, listDemoRuns } from '@/lib/demo-data'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const identity = resolveRequestIdentity(req)
  const opsUrl = getOpsAgentBaseUrl()
  const tenantId = req.nextUrl.searchParams.get('tenant_id')?.trim() || identity.tenantId

  if (opsUrl) {
    try {
      const res = await fetchWithTimeout(
        `${opsUrl}/v1/runs?tenant_id=${encodeURIComponent(tenantId)}`,
        { headers: buildUpstreamHeaders({ ...identity, tenantId }) },
        3000
      )
      if (!isReachabilityStatus(res.status)) {
        const data = await res.json().catch(() => ({ runs: [] }))
        return NextResponse.json(
          { ...data, _source: 'live' },
          { status: res.status, headers: { 'X-Data-Source': 'live' } }
        )
      }
    } catch {
      // Fall through to demo snapshot
    }
  }

  const runs = listDemoRuns(tenantId)
  return NextResponse.json(
    { runs, _source: 'demo' },
    { headers: { 'X-Data-Source': 'demo' } }
  )
}

export async function POST(req: NextRequest) {
  const identity = resolveRequestIdentity(req)
  const body = await req.json().catch(() => ({}))
  const ticketId = typeof body.ticket_id === 'string' ? body.ticket_id : ''
  const tenantId = typeof body.tenant_id === 'string' && body.tenant_id ? body.tenant_id : identity.tenantId
  const userMessage = typeof body.user_message === 'string' ? body.user_message : undefined

  if (!ticketId) {
    return NextResponse.json(
      { error: { type: 'bad_request', message: 'ticket_id is required' } },
      { status: 400 }
    )
  }

  const opsUrl = getOpsAgentBaseUrl()
  if (opsUrl) {
    try {
      const res = await fetchWithTimeout(
        `${opsUrl}/v1/runs`,
        {
          method: 'POST',
          headers: buildUpstreamHeaders(
            { ...identity, tenantId },
            { 'Content-Type': 'application/json' }
          ),
          body: JSON.stringify({
            ticket_id: ticketId,
            tenant_id: tenantId,
            ...(userMessage ? { user_message: userMessage } : {}),
          }),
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

  const run = createDemoRun(tenantId, ticketId, userMessage)
  if (!run) {
    return NextResponse.json(
      { error: { type: 'not_found', message: 'Ticket not found for active tenant.' } },
      { status: 404, headers: { 'X-Data-Source': 'demo' } }
    )
  }
  return NextResponse.json(run, { status: 200, headers: { 'X-Data-Source': 'demo' } })
}
