import { NextResponse } from 'next/server'
import { fetchWithTimeout, getGatewayBaseUrl, getOpsAgentBaseUrl } from '@/lib/backend'
import type { HealthResponse } from '@/lib/types'

export const dynamic = 'force-dynamic'

export async function GET() {
  const gatewayUrl = getGatewayBaseUrl()
  const opsUrl = getOpsAgentBaseUrl()

  const [gwResult, opsResult] = await Promise.allSettled([
    gatewayUrl ? fetchWithTimeout(`${gatewayUrl}/healthz`, {}, 2000) : Promise.reject(new Error('not_configured')),
    opsUrl ? fetchWithTimeout(`${opsUrl}/healthz`, {}, 2000) : Promise.reject(new Error('not_configured')),
  ])

  let gwOk = false
  let gateway: HealthResponse['gateway'] = {
    status: 'offline',
    redis: 'offline',
    provider: 'demo',
    url_configured: Boolean(gatewayUrl),
  }

  if (gwResult.status === 'fulfilled' && gwResult.value.ok) {
    try {
      const data = await gwResult.value.json()
      gwOk = data.status === 'ok'
      gateway = {
        status: gwOk ? 'ok' : 'error',
        redis: data.redis ?? 'error',
        provider: data.provider ?? 'mock',
        url_configured: Boolean(gatewayUrl),
      }
    } catch {
      gateway.status = 'error'
    }
  }

  let opsOk = false
  let ops_agent: HealthResponse['ops_agent'] = {
    status: 'offline',
    db: 'demo_snapshot',
    mcp: 'offline',
    url_configured: Boolean(opsUrl),
  }

  if (opsResult.status === 'fulfilled' && opsResult.value.ok) {
    try {
      const data = await opsResult.value.json()
      opsOk = data.status === 'ok'
      ops_agent = {
        status: opsOk ? 'ok' : 'error',
        db: data.db ?? 'unknown',
        mcp: data.mcp ?? 'offline',
        gateway_link: data.gateway ?? undefined,
        url_configured: Boolean(opsUrl),
      }
    } catch {
      ops_agent.status = 'error'
    }
  }

  const mode: HealthResponse['mode'] =
    gwOk && opsOk ? 'live' : gwOk || opsOk ? 'partial' : 'demo'
  const status: HealthResponse['status'] =
    mode === 'live' ? 'ok' : mode === 'partial' ? 'degraded' : 'offline'

  const payload: HealthResponse = {
    status,
    mode,
    gateway,
    ops_agent,
    checked_at: new Date().toISOString(),
  }

  return NextResponse.json(payload, {
    headers: { 'X-Data-Source': mode === 'live' ? 'live' : mode === 'partial' ? 'partial' : 'demo' },
  })
}
