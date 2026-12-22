-- ============================================================================
-- Migration: 20271002000000_mcp_usage_daily_atomic_rpc.sql
-- Objetivo: Incremento atômico de cota diária MCP (impede perda de contagem
--           sob concorrência e bypass de daily_calls_limit).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.increment_mcp_usage_daily(
  p_store_id uuid,
  p_usage_date date,
  p_external integer DEFAULT 0,
  p_internal integer DEFAULT 0,
  p_write integer DEFAULT 0,
  p_blocked integer DEFAULT 0
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.mcp_usage_daily (
    store_id,
    usage_date,
    external_calls,
    internal_calls,
    write_calls,
    blocked_calls,
    updated_at
  )
  VALUES (
    p_store_id,
    p_usage_date,
    GREATEST(0, COALESCE(p_external, 0)),
    GREATEST(0, COALESCE(p_internal, 0)),
    GREATEST(0, COALESCE(p_write, 0)),
    GREATEST(0, COALESCE(p_blocked, 0)),
    now()
  )
  ON CONFLICT (store_id, usage_date) DO UPDATE SET
    external_calls = public.mcp_usage_daily.external_calls + GREATEST(0, COALESCE(p_external, 0)),
    internal_calls = public.mcp_usage_daily.internal_calls + GREATEST(0, COALESCE(p_internal, 0)),
    write_calls = public.mcp_usage_daily.write_calls + GREATEST(0, COALESCE(p_write, 0)),
    blocked_calls = public.mcp_usage_daily.blocked_calls + GREATEST(0, COALESCE(p_blocked, 0)),
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.increment_mcp_usage_daily(uuid, date, integer, integer, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.increment_mcp_usage_daily(uuid, date, integer, integer, integer, integer) FROM anon;
REVOKE ALL ON FUNCTION public.increment_mcp_usage_daily(uuid, date, integer, integer, integer, integer) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.increment_mcp_usage_daily(uuid, date, integer, integer, integer, integer) TO service_role;
