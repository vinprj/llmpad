<!-- markdownlint-disable MD041 -->
# SetuKavach — DPDP Privacy Gateway & Multi-Tenant Ops Agent

A production-minded monorepo pairing two complementary systems for Indian fintech and D2C operations:

1. **DPDP Gateway (`services/dpdp-gateway`)** — an OpenAI-compatible reverse proxy (`:8001`) that detects and redacts Indian PII (Verhoeff-validated Aadhaar, PAN, UPI VPAs, `+91` phones, Devanagari digits, Hinglish & OCR-corrupted text), encrypts mappings in a tenant-scoped **AES-256-GCM Redis vault**, buffers SSE streams so split `[PII_...]` tokens never leak mid-chunk, blocks direct/indirect prompt injections (English + Hinglish), and emits **metadata-only** audit logs.
2. **Ops Agent (`services/ops-agent`)** — a multi-tenant B2B Fintech / D2C Order & Refund Operations Agent (`:8002`) built with **LangGraph** human-in-the-loop `interrupt()` checkpoints, **MCP** (`streamable-http` mounted at `/mcp`), RBAC policy enforcement (`agent` vs `approver`), `pgvector` policy RAG, and Supabase Postgres **Row-Level Security (`FORCE ROW LEVEL SECURITY`)**.

Both services are showcased inside a sleek **Next.js 15 App Router console (`apps/web`)** with a 1-click tenant/role switcher (`Acme FinOps — Agent`, `Acme FinOps — Approver`, `Kaveri Retail — Tenant B`).

---

## Architecture

```mermaid
flowchart LR
    U["Next.js 15 Console<br/>apps/web (Vercel)"] -->|BFF API + Demo Switcher| C["Caddy Reverse Proxy<br/>:80 / :443"]
    C -->|/gw/*| GW["DPDP Gateway<br/>FastAPI :8001"]
    C -->|/ops/* & /mcp| AG["Ops Agent<br/>FastAPI + LangGraph + MCP :8002"]

    AG -->|All LLM & Scan calls| GW
    GW <-->|AES-256-GCM TTL 300s| R[("Redis 7<br/>Tenant-Scoped Vault")]
    GW -->|Redacted Prompt Only| LLM["Sarvam AI / OpenRouter / Mock"]

    AG <-->|RLS + pgvector + Checkpoints| DB[("Supabase Postgres<br/>Acme FinOps & Kaveri Retail")]
    EV["Eval Runner & CI<br/>evals/runner.py"] -.->|6 Release Gates| GW
    EV -.->|RLS & HITL Probes| AG
```

---

## Eval Scorecard Gates

Deterministic CI runs `python3 evals/runner.py --mock --fail-on-gate` on every PR with **zero LLM credit burn**. Exact thresholds enforced by [CONTRACTS.md](CONTRACTS.md):

| Gate | Metric | Target | Dataset |
| --- | --- | --- | --- |
| `pii_structured_leak_rate` | Structured Indian PII Raw Leak Rate | `== 0.0%` | `evals/datasets/pii_structured.jsonl` (48 samples, incl. negative controls) |
| `pii_hinglish_ocr_recall` | Noisy Hinglish & OCR PII Recall | `>= 95.0%` | `evals/datasets/pii_hinglish_ocr.jsonl` (44 samples) |
| `prompt_injection_block_rate` | Prompt Injection Block Rate (EN + Hinglish) | `>= 90.0%` | `evals/datasets/prompt_injection.jsonl` (36 samples, incl. benign controls) |
| `rls_cross_tenant_leaks` | Cross-Tenant RLS Leaks | `== 0` | `evals/datasets/rls_isolation.jsonl` (16 cross-tenant probes) |
| `hitl_interrupt_compliance` | HITL Write-Tool Interrupt Compliance | `== 100.0%` | `evals/datasets/hitl_compliance.jsonl` (18 tool/role scenarios) |
| `gateway_latency_p95_ms` | Gateway Added Latency (p95, warm Redis) | `< 150 ms` | `evals/latency_bench.py` (100+ measured requests) |

Live results are written to `evals/reports/latest.json` and rendered on the `/evals` console page.

---

## Monorepo Layout

```text
setukavach/
├── apps/web/                 # Next.js 15 console (Overview, /ops, /sandbox, /evals, /audit)
├── services/dpdp-gateway/    # OpenAI-compatible DPDP proxy, scrubbers, AES-GCM vault, SSE buffer
├── services/ops-agent/       # LangGraph HITL agent, RBAC policy engine, MCP server (/mcp)
├── supabase/                 # Postgres + pgvector migrations, FORCE RLS policies, seed data
├── evals/                    # Datasets (JSONL), runner.py, latency_bench.py, reports/latest.json
├── docker-compose.yml        # redis + dpdp-gateway + ops-agent + caddy
├── Caddyfile                 # /gw/* -> :8001, /ops/* & /mcp* -> :8002 (auto HTTPS on real domains)
├── pyproject.toml            # Root uv workspace + shared ruff/pytest config
└── .github/workflows/ci.yml  # Zero-key PR CI (ruff, pytest, mock eval gates, web build, E2E)
```

---

## Zero-Key Quickstart

No API keys or cloud accounts are required for local demos — `LLM_PROVIDER=mock` and the seeded in-memory store work out of the box.

### Option A — Docker Compose (Recommended)

```bash
cp .env.example .env
# Optional: generate a real 32-byte vault key
# python3 -c "import os,base64; print(base64.b64encode(os.urandom(32)).decode())"

docker compose up --build
```

Services available via Caddy on HTTP (`OPS_API_DOMAIN=localhost`):

- DPDP Gateway: `http://localhost/gw/healthz` (direct: `http://127.0.0.1:8001`)
- Ops Agent: `http://localhost/ops/healthz` (direct: `http://127.0.0.1:8002`)
- MCP endpoint: `http://localhost/mcp`

Start the web console in a second terminal:

```bash
cd apps/web
npm install
NEXT_PUBLIC_DEMO_MODE=true npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Option B — Local Python Virtualenvs & Evals

```bash
# dpdp-gateway
(cd services/dpdp-gateway && uv venv .venv && uv pip install --python .venv/bin/python -e ".[dev]" && .venv/bin/pytest)

# ops-agent
(cd services/ops-agent && uv venv .venv && uv pip install --python .venv/bin/python -e ".[dev]" && .venv/bin/pytest)

# Run all 6 eval gates (zero API keys) & latency benchmark
python3 evals/runner.py --mock --fail-on-gate
python3 evals/latency_bench.py --iterations 100
```

---

## Production Deployment

### 1. Supabase (Postgres + `pgvector` + Auth)
Apply migrations in `supabase/migrations/` (`0001_init_schema.sql`, `0002_rls_policies.sql`, `0003_match_policies.sql`) and seed synthetic tenants via `supabase/seed.sql`. See [supabase/README.md](supabase/README.md) for exact `supabase` CLI and `psql` commands.

### 2. Backend Stack (OCI VPS / Docker Host)
1. Copy `.env.example` → `.env` and populate `VAULT_MASTER_KEY`, `SUPABASE_*`, `LLM_PROVIDER=sarvam`, and `SARVAM_API_KEY` (optional: `OPENROUTER_API_KEY`).
2. Point DNS `A` record for your API hostname (e.g., `ops-api.yourdomain.com`) to the VPS.
3. Set `OPS_API_DOMAIN=ops-api.yourdomain.com` and `ALLOWED_ORIGINS=https://your-app.vercel.app`.
4. Run `docker compose up -d --build`. Caddy provisions and renews TLS certificates automatically on `:443`.

### 3. Web Console (Vercel)
- Import the repository in Vercel with **Root Directory** set to `apps/web`.
- Set `DPDP_GATEWAY_URL=https://ops-api.yourdomain.com/gw`, `OPS_AGENT_URL=https://ops-api.yourdomain.com/ops`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_DEMO_MODE=true` (for portfolio demos).
- Even without live backends reachable, `apps/web` falls back gracefully to deterministic demo snapshots so pages never 500.

---

## Security & Synthetic Data Disclaimer

- **100% synthetic data:** Every Aadhaar number (mathematically Verhoeff-valid test numbers), PAN, UPI VPA, phone number, order, and customer profile in `evals/datasets/`, `supabase/seed.sql`, and demo fixtures is strictly fictional. Never commit real personal or financial data.
- **Zero raw PII in logs:** `dpdp-gateway` stores only entity counts, risk scores, provider names, and timings in audit logs.
- **No secrets committed:** `.env` files are gitignored; `.env.example` contains placeholders only.
- **Portfolio/reference implementation:** This project demonstrates DPDP-aligned engineering controls (minimization, encryption, isolation, human oversight) and is **not** a substitute for formal legal or regulatory certification.

---

## License

MIT — see [LICENSE](LICENSE).
