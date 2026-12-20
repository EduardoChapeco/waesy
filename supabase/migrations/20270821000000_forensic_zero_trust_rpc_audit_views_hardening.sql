-- ============================================================================
-- MIGRATION: 20270821000000_forensic_zero_trust_rpc_audit_views_hardening.sql
-- SPEC: docs/specs/SPEC-FORENSIC-ZERO-TRUST-25-LAYERS.md (DEC-661)
-- Objetivo:
--   1. (F2-P0-01) Revogar EXECUTE de PUBLIC, anon e authenticated nas 19 RPCs
--      SECURITY DEFINER de backend (Pedidos, Payout, Estoque, Checkout, OCR,
--      Wallet, Creditos) que nao validam auth.uid(), restringindo a service_role.
--      + ALTER DEFAULT PRIVILEGES revogando EXECUTE de authenticated em novas funcoes.
--   2. (F2-P0-02) Fechar regressao de forgery em system_audit_logs e
--      forensic_audit_events reaberta em 20270723000000 (escrita apenas via service_role).
--   3. (F2-P2-02) Garantir security_invoker = true em views de dados de tenant.
-- Idempotente e segura (nao destrutiva; reversivel por GRANT/CREATE POLICY).
-- ============================================================================

BEGIN;

-- 1. Revogacao Zero-Trust de 19 RPCs SECURITY DEFINER backend (somente service_role)
DO $$
DECLARE
  fn_name TEXT;
  r RECORD;
  backend_secdef_fns TEXT[] := ARRAY[
    'process_checkout_atomic',
    'process_checkout_transaction_v2',
    'reserve_stock_for_cart',
    'release_stock_for_cart_item',
    'confirm_order_and_deduct_stock',
    'add_to_cart_atomic_v6',
    'add_to_cart_atomic_v7',
    'record_whatsapp_lead',
    'verify_travel_certificate',
    'apply_travel_ocr_to_draft',
    'consume_pass_credit_atomic',
    'accept_deal_proposal_atomic',
    'transition_order_status_atomic',
    'settle_order_payout_atomic',
    'record_order_customer_view',
    'calculate_order_delivery_fee',
    'finalize_order_and_dispatch_motolink_atomic',
    'get_or_create_wallet_account',
    'adjust_service_pass_credits',
    'process_abandoned_carts'
  ];
BEGIN
  FOREACH fn_name IN ARRAY backend_secdef_fns LOOP
    FOR r IN
      SELECT p.oid::regprocedure AS sig
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname = fn_name
        AND p.prokind = 'f'
    LOOP
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', r.sig);
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', r.sig);
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', r.sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
    END LOOP;
  END LOOP;
END $$;

-- Prevenir exposicao futura de novas funcoes a authenticated por padrao
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON ROUTINES FROM PUBLIC, anon, authenticated;

-- 2. Fechar regressao de Audit Log Forgery (20270723000000)
-- Escrita nas trilhas forenses ocorre exclusivamente via BFF (service_role ignora RLS)
DO $$
BEGIN
  IF to_regclass('public.system_audit_logs') IS NOT NULL THEN
    DROP POLICY IF EXISTS "system_audit_logs_insert" ON public.system_audit_logs;
    DROP POLICY IF EXISTS "system_audit_logs_insert_authenticated" ON public.system_audit_logs;
  END IF;

  IF to_regclass('public.forensic_audit_events') IS NOT NULL THEN
    DROP POLICY IF EXISTS "forensic_audit_events_insert_authenticated" ON public.forensic_audit_events;
    DROP POLICY IF EXISTS "Anyone can insert forensic audit events" ON public.forensic_audit_events;
  END IF;
END $$;

-- 3. Garantir security_invoker = true em views de dados multi-tenant/privados
DO $$
DECLARE
  v_name TEXT;
  target_views TEXT[] := ARRAY[
    'store_members',
    'store_memberships',
    'vw_catalog_option_groups',
    'eventos_tarefas_view',
    'produtos_evento',
    'ai_conversations',
    'classified_listings',
    'v_customer_phones'
  ];
BEGIN
  FOREACH v_name IN ARRAY target_views LOOP
    IF EXISTS (
      SELECT 1
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = v_name
        AND c.relkind = 'v'
    ) THEN
      EXECUTE format('ALTER VIEW public.%I SET (security_invoker = true)', v_name);
    END IF;
  END LOOP;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';
