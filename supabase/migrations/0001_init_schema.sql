-- =============================================================================
-- 0001_init_schema.sql
-- Multi-tenant Fintech / D2C Order & Refund Ops schema for SetuKavach.
-- Target: Supabase Postgres 15+ with pgcrypto and pgvector.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

-- Dedicated schema for LangGraph PostgresSaver checkpoint tables.
-- Note: Do NOT manually pre-create `checkpoints` / `checkpoint_blobs` /
-- `checkpoint_writes` / `checkpoint_migrations` here because
-- `langgraph-checkpoint-postgres` (`PostgresSaver.setup()`) owns and versions
-- those tables. Configure the checkpointer connection search_path to
-- `langgraph, public` (or run `PostgresSaver.setup()` against the `langgraph`
-- schema) so checkpoint internals stay cleanly separated from RLS-scoped
-- application tables.
CREATE SCHEMA IF NOT EXISTS langgraph;

-- Generic updated_at trigger helper.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- Tenants (Organizations)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.orgs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- Tenant Memberships & RBAC Roles
-- -----------------------------------------------------------------------------
-- NOTE: `user_id` intentionally omits a hard FK to `auth.users(id)` so local
-- demo seeds and standalone Postgres RLS tests work without Auth fixtures.
-- In production Supabase deployments, you may enforce:
--   ALTER TABLE public.memberships
--     ADD CONSTRAINT memberships_user_fk
--     FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
CREATE TABLE IF NOT EXISTS public.memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES public.orgs(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('agent', 'approver')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, tenant_id)
);

CREATE INDEX IF NOT EXISTS idx_memberships_user_id ON public.memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_memberships_tenant_id ON public.memberships(tenant_id);

-- -----------------------------------------------------------------------------
-- Customers (Synthetic Indian PII ONLY in demo/seed environments)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.orgs(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  email text,
  aadhaar_masked text NOT NULL,
  aadhaar_synthetic text,
  pan_synthetic text,
  upi_id text,
  phone text,
  kyc_status text NOT NULL DEFAULT 'pending'
    CHECK (kyc_status IN ('verified', 'pending', 'mismatch', 'rejected')),
  kyc_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS idx_customers_tenant_id ON public.customers(tenant_id);
CREATE INDEX IF NOT EXISTS idx_customers_kyc_status ON public.customers(tenant_id, kyc_status);

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Orders
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.orgs(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL,
  order_code text NOT NULL,
  item_summary text NOT NULL,
  amount_inr numeric(12, 2) NOT NULL CHECK (amount_inr >= 0),
  status text NOT NULL DEFAULT 'placed'
    CHECK (status IN ('placed', 'shipped', 'delivered', 'return_requested', 'refunded', 'cancelled', 'held')),
  payout_status text NOT NULL DEFAULT 'pending'
    CHECK (payout_status IN ('pending', 'processing', 'settled', 'on_hold', 'reversed')),
  risk_flag boolean NOT NULL DEFAULT false,
  risk_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, order_code),
  FOREIGN KEY (tenant_id, customer_id) REFERENCES public.customers(tenant_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_orders_tenant_id ON public.orders(tenant_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON public.orders(tenant_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_risk_flag ON public.orders(tenant_id, risk_flag) WHERE risk_flag = true;

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Support / Ops Tickets
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.orgs(id) ON DELETE CASCADE,
  order_id uuid,
  customer_id uuid NOT NULL,
  subject text NOT NULL,
  channel text NOT NULL DEFAULT 'web'
    CHECK (channel IN ('email', 'whatsapp', 'web', 'chat', 'voice_transcript')),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'triaged', 'awaiting_approval', 'resolved', 'blocked')),
  priority text NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, customer_id) REFERENCES public.customers(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, order_id) REFERENCES public.orders(tenant_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_tickets_tenant_id ON public.tickets(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON public.tickets(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_tickets_order_id ON public.tickets(tenant_id, order_id);

DROP TRIGGER IF EXISTS trg_tickets_updated_at ON public.tickets;
CREATE TRIGGER trg_tickets_updated_at
  BEFORE UPDATE ON public.tickets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Refunds (Write-gated by HITL + approver role)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.orgs(id) ON DELETE CASCADE,
  order_id uuid NOT NULL,
  amount_inr numeric(12, 2) NOT NULL CHECK (amount_inr > 0),
  status text NOT NULL DEFAULT 'pending_approval'
    CHECK (status IN ('proposed', 'pending_approval', 'approved', 'rejected', 'processed')),
  reason text NOT NULL,
  risk_tier text NOT NULL DEFAULT 'medium'
    CHECK (risk_tier IN ('low', 'medium', 'high')),
  requested_by uuid,
  approved_by uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, order_id) REFERENCES public.orders(tenant_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_refunds_tenant_id ON public.refunds(tenant_id);
CREATE INDEX IF NOT EXISTS idx_refunds_order_id ON public.refunds(tenant_id, order_id);
CREATE INDEX IF NOT EXISTS idx_refunds_status ON public.refunds(tenant_id, status);

DROP TRIGGER IF EXISTS trg_refunds_updated_at ON public.refunds;
CREATE TRIGGER trg_refunds_updated_at
  BEFORE UPDATE ON public.refunds
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Policy Chunks (Tenant-scoped pgvector RAG knowledge base)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.policy_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.orgs(id) ON DELETE CASCADE,
  doc_title text NOT NULL,
  section text NOT NULL,
  content text NOT NULL,
  embedding vector(384) NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_policy_chunks_tenant_id ON public.policy_chunks(tenant_id);
-- HNSW works cleanly on small/empty tables (unlike IVFFlat which needs training data).
CREATE INDEX IF NOT EXISTS idx_policy_chunks_embedding_hnsw
  ON public.policy_chunks
  USING hnsw (embedding vector_cosine_ops);

DROP TRIGGER IF EXISTS trg_policy_chunks_updated_at ON public.policy_chunks;
CREATE TRIGGER trg_policy_chunks_updated_at
  BEFORE UPDATE ON public.policy_chunks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Agent Runs (LangGraph orchestration state & HITL decisions)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.agent_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.orgs(id) ON DELETE CASCADE,
  ticket_id uuid,
  status text NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'interrupted', 'completed', 'blocked', 'rejected', 'failed')),
  risk_tier text NOT NULL DEFAULT 'none'
    CHECK (risk_tier IN ('none', 'low', 'medium', 'high')),
  pending_action jsonb,
  trace jsonb NOT NULL DEFAULT '[]'::jsonb,
  draft_reply text,
  redacted_context text,
  created_by uuid,
  decided_by uuid,
  decision_comment text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, ticket_id) REFERENCES public.tickets(tenant_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_agent_runs_tenant_id ON public.agent_runs(tenant_id);
CREATE INDEX IF NOT EXISTS idx_agent_runs_ticket_id ON public.agent_runs(tenant_id, ticket_id);
CREATE INDEX IF NOT EXISTS idx_agent_runs_status ON public.agent_runs(tenant_id, status);

DROP TRIGGER IF EXISTS trg_agent_runs_updated_at ON public.agent_runs;
CREATE TRIGGER trg_agent_runs_updated_at
  BEFORE UPDATE ON public.agent_runs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Tenant mapping index for `langgraph-checkpoint-postgres` thread IDs.
-- Allows application code to verify thread ownership under RLS before loading
-- checkpoint state from the `langgraph` schema.
CREATE TABLE IF NOT EXISTS public.langgraph_thread_index (
  thread_id text PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.orgs(id) ON DELETE CASCADE,
  run_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, run_id) REFERENCES public.agent_runs(tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_langgraph_thread_index_tenant_id
  ON public.langgraph_thread_index(tenant_id);

-- -----------------------------------------------------------------------------
-- Audit Events (METADATA-ONLY — ZERO raw PII values allowed)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ts timestamptz NOT NULL DEFAULT now(),
  tenant_id uuid NOT NULL REFERENCES public.orgs(id) ON DELETE CASCADE,
  request_id text NOT NULL,
  endpoint text NOT NULL,
  entity_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  injection_blocked boolean NOT NULL DEFAULT false,
  risk_score numeric(4, 3) NOT NULL DEFAULT 0.000
    CHECK (risk_score >= 0 AND risk_score <= 1),
  provider text,
  latency_ms numeric(10, 2) NOT NULL DEFAULT 0.00 CHECK (latency_ms >= 0),
  action text NOT NULL
    CHECK (action IN (
      'redacted',
      'blocked',
      'forwarded',
      'policy_denied',
      'hitl_interrupted',
      'hitl_approved',
      'hitl_rejected',
      'ocr_redacted'
    )),
  actor_user_id uuid,
  actor_role text CHECK (actor_role IS NULL OR actor_role IN ('agent', 'approver', 'system')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Defense-in-depth: block accidental persistence of obvious raw PII keys.
  CONSTRAINT audit_events_no_raw_pii_keys CHECK (
    NOT (
      metadata ?| ARRAY[
        'raw_text',
        'raw_prompt',
        'raw_response',
        'aadhaar',
        'aadhaar_number',
        'pan',
        'pan_number',
        'upi_id',
        'phone'
      ]
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_audit_events_tenant_ts
  ON public.audit_events(tenant_id, ts DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_request_id
  ON public.audit_events(tenant_id, request_id);
