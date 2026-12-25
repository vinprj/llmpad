import { NextResponse } from 'next/server'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fetchWithTimeout, getOpsAgentBaseUrl } from '@/lib/backend'
import { DEMO_EVAL_REPORT } from '@/lib/demo-data'
import type { EvalReport } from '@/lib/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const opsUrl = getOpsAgentBaseUrl()
  if (opsUrl) {
    try {
      const res = await fetchWithTimeout(`${opsUrl}/v1/evals/latest`, {}, 2500)
      if (res.ok) {
        const data = (await res.json()) as EvalReport
        if (Array.isArray(data.gates) && data.gates.length > 0) {
          return NextResponse.json(
            { ...data, _source: 'live' },
            { headers: { 'X-Data-Source': 'live' } }
          )
        }
      }
    } catch {
      // Try local evals/reports/latest.json next
    }
  }

  try {
    const reportPath = path.resolve(process.cwd(), '../../evals/reports/latest.json')
    const raw = await fs.readFile(reportPath, 'utf-8')
    const parsed = JSON.parse(raw) as EvalReport
    if (Array.isArray(parsed.gates) && parsed.gates.length > 0) {
      return NextResponse.json(
        { ...parsed, _source: 'local_report' },
        { headers: { 'X-Data-Source': 'local_report' } }
      )
    }
  } catch {
    // Vercel root dir or missing generated report — use static bundled fallback
  }

  return NextResponse.json(DEMO_EVAL_REPORT, {
    headers: { 'X-Data-Source': 'demo' },
  })
}
