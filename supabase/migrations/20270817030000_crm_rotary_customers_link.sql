-- ==============================================================================
-- MIGRATION: 20270610000000_crm_rotary_customers_link.sql
-- DESCRIÇÃO: Habilita vínculo de clientes de public.customers_crm na carteira
--            rotativa (seller_portfolio_assignments) e logs de visita (sales_visit_logs),
--            mantendo retrocompatibilidade integral com public.profiles.
-- GOVERNANÇA: docs/specs/SPEC-CRM-DIA-A-DIA-ROTARY-V2.md
-- ==============================================================================

-- 1. seller_portfolio_assignments: suporte a crm_customer_id
ALTER TABLE public.seller_portfolio_assignments
  ALTER COLUMN customer_id DROP NOT NULL;

ALTER TABLE public.seller_portfolio_assignments
  ADD COLUMN IF NOT EXISTS crm_customer_id UUID REFERENCES public.customers_crm(id) ON DELETE CASCADE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_spa_customer_or_crm'
      AND conrelid = 'public.seller_portfolio_assignments'::regclass
  ) THEN
    ALTER TABLE public.seller_portfolio_assignments
      ADD CONSTRAINT chk_spa_customer_or_crm
      CHECK (customer_id IS NOT NULL OR crm_customer_id IS NOT NULL);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_seller_portfolio_crm_customer
  ON public.seller_portfolio_assignments(crm_customer_id)
  WHERE crm_customer_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_store_crm_customer_seller
  ON public.seller_portfolio_assignments(store_id, crm_customer_id, seller_profile_id)
  WHERE crm_customer_id IS NOT NULL;

-- 2. sales_visit_logs: suporte a crm_customer_id para check-ins e visitas rápidas
ALTER TABLE public.sales_visit_logs
  ALTER COLUMN customer_id DROP NOT NULL;

ALTER TABLE public.sales_visit_logs
  ADD COLUMN IF NOT EXISTS crm_customer_id UUID REFERENCES public.customers_crm(id) ON DELETE CASCADE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_svl_customer_or_crm'
      AND conrelid = 'public.sales_visit_logs'::regclass
  ) THEN
    ALTER TABLE public.sales_visit_logs
      ADD CONSTRAINT chk_svl_customer_or_crm
      CHECK (customer_id IS NOT NULL OR crm_customer_id IS NOT NULL);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_sales_visit_logs_crm_customer
  ON public.sales_visit_logs(crm_customer_id)
  WHERE crm_customer_id IS NOT NULL;
