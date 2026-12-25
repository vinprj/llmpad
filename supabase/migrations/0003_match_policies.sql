-- =============================================================================
-- 0003_match_policies.sql
-- Tenant-isolated pgvector similarity search RPC for `policy_chunks`.
--
-- Runs as SECURITY INVOKER so Postgres Row-Level Security on
-- `public.policy_chunks` is ALWAYS enforced for the caller, AND additionally
-- verifies `match_tenant_id IN (SELECT public.auth_tenant_ids())`.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.match_policy_chunks(
  query_embedding vector(384),
  match_tenant_id uuid,
  match_count int DEFAULT 4
)
RETURNS TABLE (
  id uuid,
  tenant_id uuid,
  doc_title text,
  section text,
  content text,
  similarity double precision
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT
    pc.id,
    pc.tenant_id,
    pc.doc_title,
    pc.section,
    pc.content,
    1 - (pc.embedding <=> query_embedding) AS similarity
  FROM public.policy_chunks AS pc
  WHERE pc.tenant_id = match_tenant_id
    AND match_tenant_id IN (SELECT public.auth_tenant_ids())
  ORDER BY pc.embedding <=> query_embedding ASC
  LIMIT LEAST(GREATEST(COALESCE(match_count, 4), 1), 20);
$$;

REVOKE ALL ON FUNCTION public.match_policy_chunks(vector, uuid, int) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION public.match_policy_chunks(vector, uuid, int) TO authenticated;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.match_policy_chunks(vector, uuid, int) TO service_role;
  END IF;
END;
$$;
