-- ============================================================================
-- MIGRATION: 20270715000000_security_revoke_backend_rpc_and_close_audit_forgery.sql
-- SPEC: docs/audits/SECURITY_FINDINGS_RLS_RPC_2026-11-30.md
-- Objetivo:
--   1. Remover EXECUTE de anon/authenticated/PUBLIC nas funcoes SECURITY DEFINER
--      de backend (todas chamadas somente por getServerClient() = service_role
--      ou por pg_cron como postgres). Supabase concede EXECUTE a anon e
--      authenticated por privilegio padrao; REVOKE FROM PUBLIC nao os atinge.
--   2. Fechar INSERT aberto em trilhas de auditoria (system_audit_logs,
--      forensic_audit_events): todos os escritores sao server-side (service_role
--      ignora RLS), portanto nenhuma capacidade util e perdida.
-- Idempotente: ignora funcoes inexistentes e reaplica sem erro.
-- Reversivel: GRANT EXECUTE ... TO anon, authenticated restaura o estado anterior.
-- ============================================================================

DO $$
DECLARE
  fn_name text;
  r record;
  backend_fns text[] := ARRAY[
    'dispatch_copilot_cron',
    'get_whatsapp_operations_metrics',
    'match_copilot_semantic_memory',
    'get_next_commercial_invoice_number',
    'claim_ai_async_job',
    'finalize_ai_async_job',
    'retry_ai_async_job',
    'request_cancel_ai_async_job',
    'increment_ticket_sold',
    'decrement_ticket_sold',
    'increment_lot_sold_count',
    'increment_sponsor_impressions',
    'close_due_card_invoices',
    'enqueue_due_recurring_billing',
    'claim_crawl_queue_batch',
    'reserve_resource_15min_atomic',
    'log_security_attack_incident',
    'purge_expired_travel_snapshots_and_telemetry',
    'expire_abandoned_classified_boost_payments',
    'get_threads_latest_public_messages'
  ];
BEGIN
  FOREACH fn_name IN ARRAY backend_fns LOOP
    FOR r IN
      SELECT p.oid::regprocedure AS sig
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = fn_name AND p.prokind = 'f'
    LOOP
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', r.sig);
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', r.sig);
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', r.sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
    END LOOP;
  END LOOP;
END $$;

-- 2. Trilhas de auditoria: remover politicas de INSERT abertas (WITH CHECK true)
DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('system_audit_logs', 'forensic_audit_events')
      AND cmd = 'INSERT'
      AND lower(regexp_replace(coalesce(with_check, ''), '[()\s]', '', 'g')) = 'true'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
