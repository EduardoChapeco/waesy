-- DEC-620: Hardening RLS deny-by-default e search_path em SECURITY DEFINER.
-- Idempotente. Acesso publico por token passa exclusivamente pelo BFF (service_role) / RPC dedicada.

-- 1. Leitura anonima irrestrita em tabelas sensiveis
DO $$
BEGIN
  IF to_regclass('public.customer_loyalty_cards') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Public create or view loyalty cards by token" ON public.customer_loyalty_cards;
  END IF;
  IF to_regclass('public.travel_contract_certificates') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Public access contract by token" ON public.travel_contract_certificates;
  END IF;
  IF to_regclass('public.contract_envelopes') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Contract envelopes public read via token" ON public.contract_envelopes;
  END IF;
END $$;

-- 2. Escrita irrestrita em trilhas de auditoria: somente usuarios autenticados (insercao anonima via service_role)
DO $$
BEGIN
  IF to_regclass('public.system_audit_logs') IS NOT NULL THEN
    DROP POLICY IF EXISTS "system_audit_logs_insert" ON public.system_audit_logs;
    CREATE POLICY "system_audit_logs_insert" ON public.system_audit_logs
      FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) IS NOT NULL);
  END IF;
  IF to_regclass('public.forensic_audit_events') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Anyone can insert forensic audit events" ON public.forensic_audit_events;
    CREATE POLICY "forensic_audit_events_insert_authenticated" ON public.forensic_audit_events
      FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) IS NOT NULL);
  END IF;
END $$;

-- 3. search_path fixo em funcoes SECURITY DEFINER sem configuracao (previne hijack via schema temporario)
DO $$
DECLARE
  fn RECORD;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND p.prokind = 'f'
      AND (p.proconfig IS NULL OR NOT EXISTS (
        SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%'
      ))
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, extensions, pg_temp', fn.sig);
  END LOOP;
END $$;
