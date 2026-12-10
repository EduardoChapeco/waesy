-- =============================================================================
-- Migration: 20270802000000_force_rls_all_2027_tables.sql
-- Garante FORCE ROW LEVEL SECURITY em todas as tabelas do schema public que já
-- possuem ROW LEVEL SECURITY habilitado (relrowsecurity = true), eliminando
-- bypass acidental por roles privilegiadas sem quebrar tabelas sem políticas.
-- 100% Idempotente.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN
    SELECT c.relname AS table_name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND c.relrowsecurity = true
      AND c.relforcerowsecurity = false
    ORDER BY c.relname
  LOOP
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', rec.table_name);
  END LOOP;
END $$;

COMMIT;
