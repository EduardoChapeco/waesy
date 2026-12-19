-- =============================================================================
-- Migration: 20270910000000_forensic_force_rls_and_invoker_views.sql
-- Purpose:   Onda 30-42 Forensic DB Hardening (F-002 & F-003)
--            1. Enable FORCE ROW LEVEL SECURITY on the 5 remaining public tables
--               missing relforcerowsecurity (905/905 coverage).
--            2. Set security_invoker = true on the 2 remaining public views
--               (20/20 coverage).
-- Safety:    Idempotent, forward-only, zero destructive DDL.
-- =============================================================================

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'corporate_travel_requests',
    'service_package_items',
    'store_commercial_channels',
    'store_commercial_policies',
    'store_team_members'
  ]
  LOOP
    IF EXISTS (
      SELECT 1
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname = tbl
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
    END IF;
  END LOOP;
END $$;

DO $$
DECLARE
  vw text;
BEGIN
  FOREACH vw IN ARRAY ARRAY[
    'v_public_employer_reviews',
    'v_verified_marketplace_stores'
  ]
  LOOP
    IF EXISTS (
      SELECT 1
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'v' AND c.relname = vw
    ) THEN
      EXECUTE format('ALTER VIEW public.%I SET (security_invoker = true)', vw);
    END IF;
  END LOOP;
END $$;
