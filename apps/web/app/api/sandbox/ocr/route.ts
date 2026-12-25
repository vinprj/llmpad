import { NextRequest, NextResponse } from 'next/server'
import {
  buildUpstreamHeaders,
  fetchWithTimeout,
  getGatewayBaseUrl,
  isReachabilityStatus,
  resolveRequestIdentity,
} from '@/lib/backend'
import { mockOcrLocal } from '@/lib/demo-data'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const identity = resolveRequestIdentity(req)
  let formData: FormData
  try {
    formData = await req.formData()
  } catch {
    return NextResponse.json(
      { error: { type: 'bad_request', message: 'Expected multipart form-data with file field.' } },
      { status: 400 }
    )
  }

  const file = formData.get('file')
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: { type: 'bad_request', message: 'file upload is required' } },
      { status: 400 }
    )
  }

  const gwUrl = getGatewayBaseUrl()
  if (gwUrl) {
    try {
      const upstreamForm = new FormData()
      upstreamForm.append('file', file, file.name)
      upstreamForm.append('redact', 'true')

      const res = await fetchWithTimeout(
        `${gwUrl}/v1/vision/ocr`,
        {
          method: 'POST',
          headers: buildUpstreamHeaders(identity),
          body: upstreamForm,
        },
        20000
      )
      if (!isReachabilityStatus(res.status)) {
        const data = await res.json().catch(() => ({}))
        return NextResponse.json(
          { ...data, _source: 'live' },
          { status: res.status, headers: { 'X-Data-Source': 'live' } }
        )
      }
    } catch {
      // Fall through to deterministic mock OCR
    }
  }

  const mock = mockOcrLocal(file.name)
  return NextResponse.json(mock, { headers: { 'X-Data-Source': 'demo' } })
}
