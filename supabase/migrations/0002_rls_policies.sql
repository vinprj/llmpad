-- =============================================================================
-- 0002_rls_policies.sql
-- Strict Row-Level Security (ENABLE + FORCE) for all tenant-scoped tables.
--
-- Security model:
--   1. Every tenant-scoped table enables AND forces RLS.
--   2. Production Supabase requests identify callers via `auth.uid()` and
--      `public.memberships`.
--   3. For controlled server-side transaction pooling or SQL verification
--      scripts ONLY (when `auth.uid()` is NULL), helpers safely fall back to
--      `SET LOCAL app.tenant_id = '<uuid>'` and `SET LOCAL app.user_role = '...'`.
--      If neither is set, helpers fail CLOSED (return empty set / false).
--   4. Write restrictions:
--      - Refund approval/rejection/processing (`refunds` UPDATE/DELETE)
--      - Order fraud flagging / status updates (`orders` INSERT/UPDATE/DELETE)
--      - Customer creation & UPI updates (`customers` INSERT/UPDATE/DELETE)
--      ALL strictly require the `approver` role within the same tenant.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Auth / Tenant Helper Functions
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auth_tenant_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  -- Primary path: authenticated Supabase JWT user via memberships table.
  SELECT m.tenant_id
  FROM public.memberships AS m
  WHERE auth.uid() IS NOT NULL
    AND m.user_id = auth.uid()

  UNION

  -- Controlled transaction-local fallback (SQL tests / pooled backend only).
  -- Ignored whenever `auth.uid()` is present so a JWT caller can never widen
  -- access via session GUCs.
  SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid
  WHERE auth.uid() IS NULL
    AND NULLIF(current_setting('app.tenant_id', true), '') IS NOT NULL;
$$;

CREATE OR REPLACE FUNCTION public.auth_has_role(
  p_tenant_id uuid,
  p_role text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid;
  v_local_tenant text;
  v_local_role text;
BEGIN
  IF p_tenant_id IS NULL OR p_role NOT IN ('agent', 'approver') THEN
    RETURN false;
  END IF;

  v_uid := auth.uid();

  IF v_uid IS NOT NULL THEN
    IF p_role = 'approver' THEN
      RETURN EXISTS (
        SELECT 1
        FROM public.memberships AS m
        WHERE m.user_id = v_uid
          AND m.tenant_id = p_tenant_id
          AND m.role = 'approver'
      );
    ELSE
      -- Any member ('agent' or 'approver') satisfies 'agent' level access.
      RETURN EXISTS (
        SELECT 1
        FROM public.memberships AS m
        WHERE m.user_id = v_uid
          AND m.tenant_id = p_tenant_id
          AND m.role IN ('agent', 'approver')
      );
    END IF;
  END IF;

  -- Controlled transaction-local fallback (ONLY when auth.uid() IS NULL).
  v_local_tenant := NULLIF(current_setting('app.tenant_id', true), '');
  v_local_role := NULLIF(current_setting('app.user_role', true), '');

  IF v_local_tenant IS NULL OR v_local_role IS NULL THEN
    RETURN false;
  END IF;

  IF v_local_tenant::uuid <> p_tenant_id THEN
    RETURN false;
  END IF;

  IF p_role = 'approver' THEN
    RETURN v_local_role = 'approver';
  END IF;

  RETURN v_local_role IN ('agent', 'approver');
END;
$$;

-- -----------------------------------------------------------------------------
-- Defense-in-depth Triggers for Sensitive Columns
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_customers_upi_approver()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.upi_id IS DISTINCT FROM OLD.upi_id THEN
    -- Allow privileged maintenance/migrations with no caller context; enforce
    -- approver role whenever a JWT or transaction-local tenant context exists.
    IF auth.uid() IS NOT NULL OR NULLIF(current_setting('app.tenant_id', true), '') IS NOT NULL THEN
      IF NOT public.auth_has_role(NEW.tenant_id, 'approver') THEN
        RAISE EXCEPTION 'policy_denied: updating customers.upi_id requires approver role'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_customers_upi_approver ON public.customers;
CREATE TRIGGER trg_customers_upi_approver
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.enforce_customers_upi_approver();

CREATE OR REPLACE FUNCTION public.enforce_orders_fraud_approver()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.risk_flag IS DISTINCT FROM OLD.risk_flag
     OR NEW.risk_reason IS DISTINCT FROM OLD.risk_reason THEN
    IF auth.uid() IS NOT NULL OR NULLIF(current_setting('app.tenant_id', true), '') IS NOT NULL THEN
      IF NOT public.auth_has_role(NEW.tenant_id, 'approver') THEN
        RAISE EXCEPTION 'policy_denied: flagging order fraud requires approver role'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_fraud_approver ON public.orders;
CREATE TRIGGER trg_orders_fraud_approver
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.enforce_orders_fraud_approver();

-- -----------------------------------------------------------------------------
-- Enable AND Force Row-Level Security on ALL Tenant-Scoped Tables
-- -----------------------------------------------------------------------------
ALTER TABLE public.orgs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orgs FORCE ROW LEVEL SECURITY;

ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memberships FORCE ROW LEVEL SECURITY;

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers FORCE ROW LEVEL SECURITY;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;

ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tickets FORCE ROW LEVEL SECURITY;

ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds FORCE ROW LEVEL SECURITY;

ALTER TABLE public.policy_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.policy_chunks FORCE ROW LEVEL SECURITY;

ALTER TABLE public.agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_runs FORCE ROW LEVEL SECURITY;

ALTER TABLE public.langgraph_thread_index ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.langgraph_thread_index FORCE ROW LEVEL SECURITY;

ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events FORCE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- Policies: orgs
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS orgs_select ON public.orgs;
CREATE POLICY orgs_select ON public.orgs
  FOR SELECT
  USING (id IN (SELECT public.auth_tenant_ids()));

DROP POLICY IF EXISTS orgs_insert ON public.orgs;
CREATE POLICY orgs_insert ON public.orgs
  FOR INSERT
  WITH CHECK (false);

DROP POLICY IF EXISTS orgs_update ON public.orgs;
CREATE POLICY orgs_update ON public.orgs
  FOR UPDATE
  USING (id IN (SELECT public.auth_tenant_ids()) AND public.auth_has_role(id, 'approver'))
  WITH CHECK (id IN (SELECT public.auth_tenant_ids()) AND public.auth_has_role(id, 'approver'));

DROP POLICY IF EXISTS orgs_delete ON public.orgs;
CREATE POLICY orgs_delete ON public.orgs
  FOR DELETE
  USING (false);

-- -----------------------------------------------------------------------------
-- Policies: memberships
-- (SELECT avoids calling auth_tenant_ids() to prevent recursive evaluation.)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS memberships_select ON public.memberships;
CREATE POLICY memberships_select ON public.memberships
  FOR SELECT
  USING (
    (auth.uid() IS NOT NULL AND user_id = auth.uid())
    OR (
      auth.uid() IS NULL
      AND NULLIF(current_setting('app.tenant_id', true), '') IS NOT NULL
      AND tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
    )
  );

DROP POLICY IF EXISTS memberships_insert ON public.memberships;
CREATE POLICY memberships_insert ON public.memberships
  FOR INSERT
  WITH CHECK (public.auth_has_role(tenant_id, 'approver'));

DROP POLICY IF EXISTS memberships_update ON public.memberships;
CREATE POLICY memberships_update ON public.memberships
  FOR UPDATE
  USING (public.auth_has_role(tenant_id, 'approver'))
  WITH CHECK (public.auth_has_role(tenant_id, 'approver'));

DROP POLICY IF EXISTS memberships_delete ON public.memberships;
CREATE POLICY memberships_delete ON public.memberships
  FOR DELETE
  USING (public.auth_has_role(tenant_id, 'approver'));

-- -----------------------------------------------------------------------------
-- Policies: customers (UPI / KYC writes require approver)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS customers_select ON public.customers;
CREATE POLICY customers_select ON public.customers
  FOR SELECT
  USING (tenant_id IN (SELECT public.auth_tenant_ids()));

DROP POLICY IF EXISTS customers_insert ON public.customers;
CREATE POLICY customers_insert ON public.customers
  FOR INSERT
  WITH CHECK (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  );

DROP POLICY IF EXISTS customers_update ON public.customers;
CREATE POLICY customers_update ON public.customers
  FOR UPDATE
  USING (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  )
  WITH CHECK (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  );

DROP POLICY IF EXISTS customers_delete ON public.customers;
CREATE POLICY customers_delete ON public.customers
  FOR DELETE
  USING (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  );

-- -----------------------------------------------------------------------------
-- Policies: orders (fraud flagging / payout holds / mutations require approver)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS orders_select ON public.orders;
CREATE POLICY orders_select ON public.orders
  FOR SELECT
  USING (tenant_id IN (SELECT public.auth_tenant_ids()));

DROP POLICY IF EXISTS orders_insert ON public.orders;
CREATE POLICY orders_insert ON public.orders
  FOR INSERT
  WITH CHECK (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  );

DROP POLICY IF EXISTS orders_update ON public.orders;
CREATE POLICY orders_update ON public.orders
  FOR UPDATE
  USING (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  )
  WITH CHECK (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  );

DROP POLICY IF EXISTS orders_delete ON public.orders;
CREATE POLICY orders_delete ON public.orders
  FOR DELETE
  USING (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  );

-- -----------------------------------------------------------------------------
-- Policies: tickets (agents may read/ingest/triage; approvers may delete)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS tickets_select ON public.tickets;
CREATE POLICY tickets_select ON public.tickets
  FOR SELECT
  USING (tenant_id IN (SELECT public.auth_tenant_ids()));

DROP POLICY IF EXISTS tickets_insert ON public.tickets;
CREATE POLICY tickets_insert ON public.tickets
  FOR INSERT
  WITH CHECK (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'agent')
  );

DROP POLICY IF EXISTS tickets_update ON public.tickets;
CREATE POLICY tickets_update ON public.tickets
  FOR UPDATE
  USING (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'agent')
  )
  WITH CHECK (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'agent')
  );

DROP POLICY IF EXISTS tickets_delete ON public.tickets;
CREATE POLICY tickets_delete ON public.tickets
  FOR DELETE
  USING (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  );

-- -----------------------------------------------------------------------------
-- Policies: refunds (agents may ONLY propose pending refunds; approver approves)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS refunds_select ON public.refunds;
CREATE POLICY refunds_select ON public.refunds
  FOR SELECT
  USING (tenant_id IN (SELECT public.auth_tenant_ids()));

DROP POLICY IF EXISTS refunds_insert ON public.refunds;
CREATE POLICY refunds_insert ON public.refunds
  FOR INSERT
  WITH CHECK (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND (
      public.auth_has_role(tenant_id, 'approver')
      OR (
        public.auth_has_role(tenant_id, 'agent')
        AND status IN ('proposed', 'pending_approval')
        AND approved_by IS NULL
        AND decided_at IS NULL
      )
    )
  );

DROP POLICY IF EXISTS refunds_update ON public.refunds;
CREATE POLICY refunds_update ON public.refunds
  FOR UPDATE
  USING (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  )
  WITH CHECK (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  );

DROP POLICY IF EXISTS refunds_delete ON public.refunds;
CREATE POLICY refunds_delete ON public.refunds
  FOR DELETE
  USING (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  );

-- -----------------------------------------------------------------------------
-- Policies: policy_chunks (read for all tenant members; mutate for approvers)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS policy_chunks_select ON public.policy_chunks;
CREATE POLICY policy_chunks_select ON public.policy_chunks
  FOR SELECT
  USING (tenant_id IN (SELECT public.auth_tenant_ids()));

DROP POLICY IF EXISTS policy_chunks_insert ON public.policy_chunks;
CREATE POLICY policy_chunks_insert ON public.policy_chunks
  FOR INSERT
  WITH CHECK (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  );

DROP POLICY IF EXISTS policy_chunks_update ON public.policy_chunks;
CREATE POLICY policy_chunks_update ON public.policy_chunks
  FOR UPDATE
  USING (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  )
  WITH CHECK (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  );

DROP POLICY IF EXISTS policy_chunks_delete ON public.policy_chunks;
CREATE POLICY policy_chunks_delete ON public.policy_chunks
  FOR DELETE
  USING (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  );

-- -----------------------------------------------------------------------------
-- Policies: agent_runs (agents run/interrupt; only approvers record decisions)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS agent_runs_select ON public.agent_runs;
CREATE POLICY agent_runs_select ON public.agent_runs
  FOR SELECT
  USING (tenant_id IN (SELECT public.auth_tenant_ids()));

DROP POLICY IF EXISTS agent_runs_insert ON public.agent_runs;
CREATE POLICY agent_runs_insert ON public.agent_runs
  FOR INSERT
  WITH CHECK (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'agent')
    AND (
      public.auth_has_role(tenant_id, 'approver')
      OR (decided_by IS NULL AND status IN ('running', 'interrupted', 'completed', 'blocked', 'failed'))
    )
  );

DROP POLICY IF EXISTS agent_runs_update ON public.agent_runs;
CREATE POLICY agent_runs_update ON public.agent_runs
  FOR UPDATE
  USING (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'agent')
  )
  WITH CHECK (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND (
      public.auth_has_role(tenant_id, 'approver')
      OR (
        public.auth_has_role(tenant_id, 'agent')
        AND decided_by IS NULL
        AND status IN ('running', 'interrupted', 'completed', 'blocked', 'failed')
      )
    )
  );

DROP POLICY IF EXISTS agent_runs_delete ON public.agent_runs;
CREATE POLICY agent_runs_delete ON public.agent_runs
  FOR DELETE
  USING (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  );

-- -----------------------------------------------------------------------------
-- Policies: langgraph_thread_index
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS langgraph_thread_index_select ON public.langgraph_thread_index;
CREATE POLICY langgraph_thread_index_select ON public.langgraph_thread_index
  FOR SELECT
  USING (tenant_id IN (SELECT public.auth_tenant_ids()));

DROP POLICY IF EXISTS langgraph_thread_index_insert ON public.langgraph_thread_index;
CREATE POLICY langgraph_thread_index_insert ON public.langgraph_thread_index
  FOR INSERT
  WITH CHECK (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'agent')
  );

DROP POLICY IF EXISTS langgraph_thread_index_update ON public.langgraph_thread_index;
CREATE POLICY langgraph_thread_index_update ON public.langgraph_thread_index
  FOR UPDATE
  USING (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  )
  WITH CHECK (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  );

DROP POLICY IF EXISTS langgraph_thread_index_delete ON public.langgraph_thread_index;
CREATE POLICY langgraph_thread_index_delete ON public.langgraph_thread_index
  FOR DELETE
  USING (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'approver')
  );

-- -----------------------------------------------------------------------------
-- Policies: audit_events (append-only metadata log scoped per tenant)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS audit_events_select ON public.audit_events;
CREATE POLICY audit_events_select ON public.audit_events
  FOR SELECT
  USING (tenant_id IN (SELECT public.auth_tenant_ids()));

DROP POLICY IF EXISTS audit_events_insert ON public.audit_events;
CREATE POLICY audit_events_insert ON public.audit_events
  FOR INSERT
  WITH CHECK (
    tenant_id IN (SELECT public.auth_tenant_ids())
    AND public.auth_has_role(tenant_id, 'agent')
  );

DROP POLICY IF EXISTS audit_events_update ON public.audit_events;
CREATE POLICY audit_events_update ON public.audit_events
  FOR UPDATE
  USING (false);

DROP POLICY IF EXISTS audit_events_delete ON public.audit_events;
CREATE POLICY audit_events_delete ON public.audit_events
  FOR DELETE
  USING (false);

-- -----------------------------------------------------------------------------
-- Least-privilege execution grants when Supabase roles exist
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.auth_tenant_ids() FROM anon;
    REVOKE ALL ON FUNCTION public.auth_has_role(uuid, text) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION public.auth_tenant_ids() TO authenticated;
    GRANT EXECUTE ON FUNCTION public.auth_has_role(uuid, text) TO authenticated;
  END IF;
END;
$$;
