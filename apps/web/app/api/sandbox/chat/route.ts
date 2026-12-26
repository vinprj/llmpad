import { NextRequest, NextResponse } from 'next/server'
import {
  buildUpstreamHeaders,
  fetchWithTimeout,
  getGatewayBaseUrl,
  isReachabilityStatus,
  resolveRequestIdentity,
} from '@/lib/backend'
import { redactTextLocal } from '@/lib/demo-data'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const identity = resolveRequestIdentity(req)
  const body = await req.json().catch(() => ({}))
  const message = typeof body.message === 'string' ? body.message : ''
  const rehydrate = body.rehydrate !== false

  if (!message.trim()) {
    return NextResponse.json(
      { error: { type: 'bad_request', message: 'message is required' } },
      { status: 400 }
    )
  }

  const gwUrl = getGatewayBaseUrl()
  if (gwUrl) {
    try {
      const res = await fetchWithTimeout(
        `${gwUrl}/v1/chat/completions`,
        {
          method: 'POST',
          headers: buildUpstreamHeaders(identity, {
            'Content-Type': 'application/json',
            'X-Rehydrate': rehydrate ? 'true' : 'false',
          }),
          body: JSON.stringify({
            ...(typeof body.model === 'string' && body.model.trim() ? { model: body.model.trim() } : {}),
            stream: false,
            temperature: 0.2,
            messages: [
              {
                role: 'system',
                content:
                  'You are a concise DPDP-safe B2B Ops assistant. Acknowledge tokenized placeholders cleanly without guessing raw PII.',
              },
              { role: 'user', content: message },
            ],
          }),
        },
        20000
      )

      if (!isReachabilityStatus(res.status)) {
        const data = await res.json().catch(() => ({}))
        return NextResponse.json(
          { ...data, _source: 'live', rehydrate },
          { status: res.status, headers: { 'X-Data-Source': 'live' } }
        )
      }
    } catch {
      // Fall through to demo response
    }
  }

  const redacted = redactTextLocal(message)
  if (redacted.injection.blocked) {
    return NextResponse.json(
      {
        error: {
          type: 'prompt_injection_blocked',
          message: 'Blocked by DPDP Gateway injection guard before calling upstream LLM.',
          matched_rules: redacted.injection.matched_rules,
        },
        _source: 'demo',
      },
      { status: 400, headers: { 'X-Data-Source': 'demo' } }
    )
  }

  const previewText = rehydrate
    ? `**[Demo Rehydrated View — X-Rehydrate: true]**\n\nUpstream LLM only saw **${redacted.entities.length} vault token(s)** in the prompt:\n\n> ${redacted.redacted_text}\n\nIn live mode, \`stream_buf.py\` buffers SSE chunks across arbitrary boundaries so split \`[PII_...]\` tokens are never leaked mid-stream and rehydrated only when \`X-Rehydrate: true\` matches \`tenant_id\`.`
    : `**[Demo Tokenized View — X-Rehydrate: false]**\n\nResponse kept strictly tokenized with zero PII restored:\n\n> ${redacted.redacted_text}`

  return NextResponse.json(
    {
      id: `chatcmpl_demo_${redacted.request_id}`,
      model: 'mock-dpdp-safe',
      rehydrate,
      redacted_prompt: redacted.redacted_text,
      choices: [{ index: 0, message: { role: 'assistant', content: previewText } }],
      _source: 'demo',
    },
    { headers: { 'X-Data-Source': 'demo' } }
  )
}
