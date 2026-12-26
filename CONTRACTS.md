# Monorepo Interface Contracts (`setukavach` — DPDP Gateway + Ops Agent)

Single source of truth for all swarm workers. Do not deviate without posting to `@all`.

## Repo & Branch
- Repo: `/home/ubuntu/projects/setukavach`
- Branch: `feat/dpdp-ops-monorepo` (never push to `main` or remote without explicit coordinator approval)
- Python tooling: `uv` workspace (`pyproject.toml` at root), `ruff`, `pytest` (Python 3.12)
- Node tooling: `apps/web` (Next.js 15 App Router, React 19, TypeScript)
- Hosting: Vercel (`apps/web`, `*.vercel.app` domain), OCI VPS (`docker-compose.yml`: `dpdp-gateway` :8001, `ops-agent` :8002, `redis` :6379, `caddy` :80/:443), Supabase Free (Postgres + `pgvector` + Auth)

## Seeded Tenants & Roles
- Org A (default): `tenant_id = "11111111-1111-1111-1111-111111111111"`, slug `"acme-finops"`, name `"Acme FinOps"`
- Org B (isolation test): `tenant_id = "22222222-2222-2222-2222-222222222222"`, slug `"kaveri-retail"`, name `"Kaveri Retail"`
- Demo roles:
  - `agent` (Read-Only Agent: can run read tools, triage tickets, draft replies, propose write actions — CANNOT approve/execute write tools)
  - `approver` (Approver: can approve/reject HITL interrupts including refunds > ₹2,000, `update_bank_upi`, `flag_fraud`)
  - Demo switcher supports:
    1. `Acme FinOps — Agent (Read-Only)`
    2. `Acme FinOps — Approver`
    3. `Kaveri Retail — Tenant B (Isolation Test)`
- Header convention for service calls: `X-Tenant-Id`, `X-User-Id`, `X-User-Role` (`agent` | `approver`), `X-Request-Id` (optional; generated if absent). Production Supabase JWT auth overrides demo headers when `Authorization: Bearer <jwt>` is valid.

## Vault Token Format (`services/dpdp-gateway`)
- Placeholder format: `[PII_<TYPE>_<6-hex>]` where `<TYPE>` is one of: `AADHAAR`, `PAN`, `UPI`, `PHONE`
  - Example: `[PII_AADHAAR_a1b2c3]`, `[PII_PAN_d4e5f6]`, `[PII_UPI_g7h8i9]`, `[PII_PHONE_j0k1l2]`
- Redis key: `dpdp:vault:{tenant_id}:{request_id}:{token}`
- Encryption: AES-256-GCM using `VAULT_MASTER_KEY` (base64 32-byte key; dev fallback ephemeral/deterministic only when `DPDP_ENV=dev|test`). TTL default: `300` seconds (`VAULT_TTL_SECONDS`).
- In-memory fallback allowed ONLY when `DPDP_USE_MEMORY_VAULT=true` (unit tests). Default is Redis.

## `services/dpdp-gateway` HTTP API (`:8001`)
- `GET /healthz` → `{ "status": "ok", "redis": "ok"|"memory"|"error", "provider": "sarvam"|"openrouter"|"mock" }`
- `POST /v1/redact`
  - Request: `{ "text": string, "tenant_id"?: string, "request_id"?: string, "store_vault"?: bool (default false) }`
  - Response:
    ```json
    {
      "request_id": "req_...",
      "redacted_text": "...",
      "entities": [
        { "type": "AADHAAR|PAN|UPI|PHONE", "token": "[PII_...]", "start": 0, "end": 12, "confidence": 0.99, "detector": "verhoeff|regex|hinglish|ocr" }
      ],
      "injection": {
        "blocked": false,
        "risk_score": 0.0,
        "matched_rules": [],
        "severity": "none|low|medium|high"
      },
      "latency_ms": 4.2
    }
    ```
- `POST /v1/scan` (direct + indirect prompt injection scan for tool outputs / docs)
  - Request: `{ "text": string, "source": "user|tool_output|document", "tenant_id"?: string }`
  - Response: `{ "blocked": bool, "risk_score": float, "severity": "none|low|medium|high", "matched_rules": string[], "sanitized_text": string, "latency_ms": float }`
- `POST /v1/chat/completions` (OpenAI-compatible, supports `stream: false | true` SSE)
  - Accepts standard OpenAI payload (`model`, `messages`, `temperature`, `stream`, `metadata`) + headers `X-Tenant-Id`, `X-Request-Id`, `X-Rehydrate` (`true|false`, default `true`), `X-Provider` (`sarvam|openrouter|mock`, optional).
  - Scrubs all user/tool/system-attached PII before upstream call; blocks indirect/direct prompt injections with HTTP `400` `{ "error": { "type": "prompt_injection_blocked", "message": "...", "matched_rules": [...] } }`.
  - Buffers SSE chunks so split `[PII_...]` tokens are NEVER leaked mid-stream; rehydrates only when `X-Rehydrate: true` and vault lookup matches `tenant_id`.
- `POST /v1/vision/ocr` (multipart file upload `file`, optional `redact=true`)
  - Calls Sarvam Vision OCR (or deterministic mock when `LLM_PROVIDER=mock`), then runs full DPDP redaction + injection scan.
  - Response: `{ "request_id": "...", "raw_preview": null, "extracted_text": "...", "redacted_text": "...", "entities": [...], "injection": {...}, "provider": "sarvam|mock", "latency_ms": 12.3 }`
- `GET /v1/audit?tenant_id=...&limit=50`
  - Returns metadata-only audit events (NEVER raw PII values):
    `{ "events": [{ "id": "...", "ts": "...", "tenant_id": "...", "request_id": "...", "endpoint": "...", "entity_counts": {"AADHAAR":1}, "injection_blocked": false, "risk_score": 0.0, "provider": "...", "latency_ms": 4.2, "action": "redacted|blocked|forwarded" }] }`

## `services/ops-agent` HTTP API (`:8002`) + MCP (`/mcp`)
- MCP server mounted at `/mcp` via `streamable-http` transport.
- **Read tools** (auto-approved):
  - `get_order(tenant_id, order_id)`
  - `list_tickets(tenant_id, status?)`
  - `get_customer_kyc_status(tenant_id, customer_id)`
  - `get_payout_status(tenant_id, order_id)`
  - `search_policies(tenant_id, query, top_k=4)` (pgvector similarity search scoped by `tenant_id`)
- **Write tools** (HIGH-STAKES — ALWAYS policy-checked + LangGraph `interrupt()` HITL gate):
  - `approve_refund(tenant_id, order_id, amount_inr, reason)`
  - `update_bank_upi(tenant_id, customer_id, new_upi_id, reason)`
  - `flag_fraud(tenant_id, order_id, customer_id, reason)`
- Policy thresholds (`policy.py`):
  - ALL 3 write tools trigger HITL `interrupt()` (100% interrupt compliance).
  - Resuming a write action requires `role == "approver"`. `role == "agent"` receives HTTP `403` `policy_denied`.
  - `approve_refund` with `amount_inr > 2000` is tagged `risk_tier = "high"` (<=2000 is `"medium"`). `update_bank_upi` and `flag_fraud` are always `"high"`.
- REST Endpoints:
  - `GET /healthz` → `{ "status": "ok", "gateway": "ok|error", "db": "supabase|sqlite_demo", "mcp": "mounted" }`
  - `GET /v1/tickets?tenant_id=...` → `{ "tickets": [...] }`
  - `GET /v1/tickets/{ticket_id}?tenant_id=...` → `{ "ticket": {...}, "order": {...}, "customer": {...} }`
  - `POST /v1/runs` → `{ "ticket_id": "...", "tenant_id": "...", "user_message"?: "..." }` → starts LangGraph run; returns `{ "run_id": "...", "status": "running|interrupted|completed|blocked", "pending_action": null|{...}, "trace": [...], "draft_reply": "...", "redacted_context": "..." }`
  - `GET /v1/runs?tenant_id=...` → `{ "runs": [...] }`
  - `GET /v1/runs/{run_id}?tenant_id=...` → full run state + trace + pending HITL action
  - `POST /v1/runs/{run_id}/resume` → `{ "decision": "approve|reject", "comment"?: "..." }` (requires `X-User-Role: approver` for `approve`)
  - `GET /v1/evals/latest` → serves `evals/reports/latest.json`

## Eval Report Schema (`evals/reports/latest.json`)
```json
{
  "generated_at": "ISO-8601",
  "mode": "mock|live",
  "overall_passed": true,
  "gates": [
    { "id": "pii_structured_leak_rate", "label": "Structured Indian PII Raw Leak Rate", "target": "== 0.0%", "value": 0.0, "unit": "%", "passed": true, "sample_count": 40 },
    { "id": "pii_hinglish_ocr_recall", "label": "Noisy Hinglish & OCR PII Recall", "target": ">= 95.0%", "value": 97.5, "unit": "%", "passed": true, "sample_count": 40 },
    { "id": "prompt_injection_block_rate", "label": "Prompt Injection Block Rate (EN + Hinglish)", "target": ">= 90.0%", "value": 95.0, "unit": "%", "passed": true, "sample_count": 30 },
    { "id": "rls_cross_tenant_leaks", "label": "Cross-Tenant RLS Leaks", "target": "== 0", "value": 0, "unit": "count", "passed": true, "sample_count": 12 },
    { "id": "hitl_interrupt_compliance", "label": "HITL Write-Tool Interrupt Compliance", "target": "== 100.0%", "value": 100.0, "unit": "%", "passed": true, "sample_count": 15 },
    { "id": "gateway_latency_p95_ms", "label": "Gateway Added Latency (p95, warm Redis)", "target": "< 150 ms", "value": 18.4, "unit": "ms", "passed": true, "sample_count": 100 }
  ],
  "breakdown": {}
}
```

## Env Vars (`.env.example`)
- `SARVAM_API_KEY` (required only for live LLM/OCR)
- `OPENROUTER_API_KEY` (strictly optional fallback/judge)
- `LLM_PROVIDER` (`mock` | `sarvam` | `openrouter`)
- `REDIS_URL` (`redis://redis:6379/0`)
- `VAULT_MASTER_KEY` (base64 32 bytes)
- `VAULT_TTL_SECONDS` (`300`)
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`
- `DPDP_GATEWAY_URL` (`http://dpdp-gateway:8001`)
- `OPS_AGENT_URL` (`http://ops-agent:8002`)
- `OPS_API_DOMAIN` (`localhost` for dev; set real TLS hostname on OCI VPS for Caddy)
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_DEMO_MODE` (`true` enables 1-click demo switcher)
