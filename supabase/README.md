# Supabase Schema, RLS & Seed (`setukavach`)

Multi-tenant Postgres + `pgvector` + Row-Level Security (RLS) layer for the Fintech / D2C Order & Refund Ops Agent.

## Layout

- `config.toml` — minimal local Supabase CLI config (`postgres` 15, auto-seeds `seed.sql`).
- `migrations/0001_init_schema.sql` — enables `pgcrypto` + `vector`, creates `langgraph` schema (for `langgraph-checkpoint-postgres` isolation), and defines `orgs`, `memberships`, `customers`, `orders`, `tickets`, `refunds`, `policy_chunks` (`vector(384)` + HNSW index), `agent_runs`, `langgraph_thread_index`, and metadata-only `audit_events`.
- `migrations/0002_rls_policies.sql` — enables **and forces** RLS on every tenant-scoped table, defines `auth_tenant_ids()` and `auth_has_role(p_tenant_id, p_role)` (Supabase `auth.uid()` primary path + controlled transaction-local `app.tenant_id` / `app.user_role` fallback when `auth.uid() IS NULL`), enforces strict cross-tenant isolation, and restricts sensitive writes (`refunds` approval, `orders` fraud flagging, `customers` UPI update) to `approver`.
- `migrations/0003_match_policies.sql` — `SECURITY INVOKER` RPC `match_policy_chunks(query_embedding vector(384), match_tenant_id uuid, match_count int default 4)` enforcing caller RLS and tenant match.
- `seed.sql` — deterministic, **100% synthetic** seed data matching `CONTRACTS.md`:
  - `Acme FinOps` (`11111111-1111-1111-1111-111111111111`): 5 customers, 6 orders (₹450–₹8,900), 6 EN/Hinglish tickets (including 2 indirect prompt-injection tickets), 6 policy chunks, 2 refunds, 2 metadata-only audit events.
  - `Kaveri Retail` (`22222222-2222-2222-2222-222222222222`): 3 customers, 3 orders, 3 tickets, 3 policy chunks, 1 refund, 1 metadata-only audit event.
  - Note: Seeded `policy_chunks.embedding` values use a session-local deterministic 384-dim pseudo-embedder (`pg_temp.deterministic_embed_384`). Replace them with vectors from your production 384-dim embedding model (e.g., `BAAI/bge-small-en-v1.5` or `all-MiniLM-L6-v2`) when deploying live.
- `tests/test_rls_sql.py` — static SQL/RLS/seed contract checks (always run in CI) + optional live Postgres cross-tenant RLS isolation & RBAC probes (run automatically when `SUPABASE_DB_URL` is set).

## Apply with Supabase CLI

```bash
# Local stack
supabase start
supabase db reset   # applies 0001..0003 migrations + seed.sql

# Linked cloud project (Supabase Free)
supabase link --project-ref <your-project-ref>
supabase db push
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql
```

## Apply directly with `psql`

```bash
export SUPABASE_DB_URL="postgresql://postgres:postgres@localhost:54322/postgres"
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/0001_init_schema.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/0002_rls_policies.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/0003_match_policies.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql
```

## Verify

Static verification (no DB required):

```bash
pytest supabase/tests/test_rls_sql.py -v
```

Live cross-tenant RLS & role-enforcement verification:

```bash
SUPABASE_DB_URL="postgresql://..." pytest supabase/tests/test_rls_sql.py -v
```

Manual `psql` spot check (Org A must see 0 Org B rows):

```sql
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL app.tenant_id = '11111111-1111-1111-1111-111111111111';
SET LOCAL app.user_role = 'agent';
SELECT count(*) FROM public.orders WHERE tenant_id = '22222222-2222-2222-2222-222222222222'; -- expect 0
SELECT count(*) FROM public.tickets WHERE tenant_id = '11111111-1111-1111-1111-111111111111'; -- expect 6
ROLLBACK;
```

## LangGraph Checkpoint Integration

`0001_init_schema.sql` creates an isolated `langgraph` schema for `langgraph-checkpoint-postgres`. Let `PostgresSaver.setup()` create and migrate its own tables inside that schema (`options=-csearch_path%3Dlanggraph,public`), and track `(thread_id, tenant_id, run_id)` ownership in `public.langgraph_thread_index`.

## Synthetic Data Notice

All Aadhaar numbers, PANs, UPI IDs, emails, and phone numbers in `seed.sql` are clearly fake synthetic test fixtures (`2000 0000 00XX`, `3000 0000 00XX`, `SYNPA...`, `*.demo@*`, `+91 90000 00XXX`). The Aadhaar values pass the Verhoeff checksum purely to test validation logic and belong to no real person.
