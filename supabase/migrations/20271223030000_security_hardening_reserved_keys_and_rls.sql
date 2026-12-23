-- Migration: 20271223030000_security_hardening_reserved_keys_and_rls.sql
-- Purpose: Revoke public/anon execution on SECURITY DEFINER helper trigger functions
--          and ensure PostgREST schema reload. Idempotent & safe.

BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'sync_leads_crm_assignees'
  ) THEN
    REVOKE ALL ON FUNCTION public.sync_leads_crm_assignees() FROM PUBLIC, anon;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'enforce_workspace_project_child_store_match'
  ) THEN
    REVOKE ALL ON FUNCTION public.enforce_workspace_project_child_store_match() FROM PUBLIC, anon;
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
