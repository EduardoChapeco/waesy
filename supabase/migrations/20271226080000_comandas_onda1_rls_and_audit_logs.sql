-- ============================================================================
-- Migration: 20271226080000_comandas_onda1_rls_and_audit_logs.sql
-- Spec: docs/specs/SPEC-20261226-COMANDAS-ONDA1-INTEGRIDADE.md
-- Governança: AGENTS.md B.4, B.8, B.31 & Supabase Postgres Best Practices
-- Aditiva, idempotente e segura. NÃO remove colunas nem dados existentes.
-- ============================================================================

-- 1. Hardening RLS em public.booking_appointments (COM-P0-05)
ALTER TABLE public.booking_appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_appointments FORCE ROW LEVEL SECURITY;

-- Remove policy permissiva antiga (WITH CHECK (true) aberto a anon/public)
DROP POLICY IF EXISTS "Customers can create appointments" ON public.booking_appointments;
CREATE POLICY "Customers can create own appointments"
  ON public.booking_appointments FOR INSERT
  TO authenticated
  WITH CHECK (
    customer_id = (SELECT auth.uid())
  );

-- Leitura própria preservada (usando (SELECT auth.uid()) para initPlan caching)
DROP POLICY IF EXISTS "Customers can read own appointments" ON public.booking_appointments;
CREATE POLICY "Customers can read own appointments"
  ON public.booking_appointments FOR SELECT
  TO authenticated
  USING (
    customer_id = (SELECT auth.uid())
  );

-- Alinha gestão de staff com workspace_members via has_workspace_role
DROP POLICY IF EXISTS "Store staff can manage appointments" ON public.booking_appointments;
CREATE POLICY "Store staff can manage appointments"
  ON public.booking_appointments FOR ALL
  TO authenticated
  USING (
    public.has_workspace_role(
      store_id,
      ARRAY['owner', 'admin', 'manager', 'professional', 'cashier', 'seller']
    )
  )
  WITH CHECK (
    public.has_workspace_role(
      store_id,
      ARRAY['owner', 'admin', 'manager', 'professional', 'cashier', 'seller']
    )
  );

-- 2. Trilha imutável (append-only) de auditoria de comandas
CREATE TABLE IF NOT EXISTS public.comanda_audit_logs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id            UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  appointment_id      UUID REFERENCES public.booking_appointments(id) ON DELETE SET NULL,
  order_id            UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  action              TEXT NOT NULL CHECK (
                        action IN (
                          'open',
                          'add_item',
                          'void_item',
                          'discount',
                          'clear_ticket',
                          'checkout',
                          'cancel',
                          'reopen',
                          'refund',
                          'manager_override',
                          'reprint'
                        )
                      ),
  actor_id            UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_role          TEXT,
  override_manager_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reason              TEXT,
  amount_cents        INTEGER CHECK (amount_cents IS NULL OR amount_cents >= 0),
  metadata            JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comanda_audit_logs_store_created
  ON public.comanda_audit_logs (store_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_comanda_audit_logs_appointment
  ON public.comanda_audit_logs (store_id, appointment_id)
  WHERE appointment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_comanda_audit_logs_order
  ON public.comanda_audit_logs (store_id, order_id)
  WHERE order_id IS NOT NULL;

ALTER TABLE public.comanda_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comanda_audit_logs FORCE ROW LEVEL SECURITY;

-- Somente gestores/financeiro/contábil leem a auditoria da própria loja.
-- Sem policies de UPDATE/DELETE para authenticated (append-only imutável).
DROP POLICY IF EXISTS "comanda_audit_logs_manager_read" ON public.comanda_audit_logs;
CREATE POLICY "comanda_audit_logs_manager_read"
  ON public.comanda_audit_logs FOR SELECT
  TO authenticated
  USING (
    public.has_workspace_role(
      store_id,
      ARRAY['owner', 'admin', 'manager', 'finance', 'accounting']
    )
  );

DROP POLICY IF EXISTS "comanda_audit_logs_staff_insert" ON public.comanda_audit_logs;
CREATE POLICY "comanda_audit_logs_staff_insert"
  ON public.comanda_audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_workspace_role(
      store_id,
      ARRAY['owner', 'admin', 'manager', 'professional', 'cashier', 'seller']
    )
    AND actor_id = (SELECT auth.uid())
  );

REVOKE UPDATE, DELETE ON public.comanda_audit_logs FROM anon, authenticated;
REVOKE ALL ON public.comanda_audit_logs FROM anon;
