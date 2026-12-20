-- ==============================================================================
-- MIGRATION: 20270610000001_crm_sales_routes_external_and_justification.sql
-- DESCRIÇÃO: Habilita clientes de customers_crm e clientes/reuniões externas em
--            sales_route_stops e sales_visit_logs, além de canais de atendimento
--            remoto e justificativa de não-visita com propagação ao CRM.
-- GOVERNANÇA: docs/specs/SPEC-CRM-ROTAS-GPS-E2E-V2.md
-- ==============================================================================

-- 1. sales_route_stops: suporte a crm_customer_id, clientes externos, coordenadas e justificativas
ALTER TABLE public.sales_route_stops
  ALTER COLUMN customer_id DROP NOT NULL;

ALTER TABLE public.sales_route_stops
  ADD COLUMN IF NOT EXISTS crm_customer_id UUID REFERENCES public.customers_crm(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS external_name TEXT,
  ADD COLUMN IF NOT EXISTS external_phone TEXT,
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS lat NUMERIC(10, 7),
  ADD COLUMN IF NOT EXISTS lng NUMERIC(10, 7),
  ADD COLUMN IF NOT EXISTS attention_channel TEXT NOT NULL DEFAULT 'presencial',
  ADD COLUMN IF NOT EXISTS skip_reason TEXT,
  ADD COLUMN IF NOT EXISTS resolution_notes TEXT,
  ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_srs_target_present'
      AND conrelid = 'public.sales_route_stops'::regclass
  ) THEN
    ALTER TABLE public.sales_route_stops
      ADD CONSTRAINT chk_srs_target_present
      CHECK (customer_id IS NOT NULL OR crm_customer_id IS NOT NULL OR external_name IS NOT NULL);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_srs_attention_channel'
      AND conrelid = 'public.sales_route_stops'::regclass
  ) THEN
    ALTER TABLE public.sales_route_stops
      ADD CONSTRAINT chk_srs_attention_channel
      CHECK (attention_channel IN ('presencial', 'whatsapp', 'site', 'telefone', 'reagendado', 'nao_visitado'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_sales_route_stops_crm_customer
  ON public.sales_route_stops(crm_customer_id)
  WHERE crm_customer_id IS NOT NULL;

-- 2. sales_visit_logs: suporte a crm_customer_id e external_name em check-ins de clientes externos
ALTER TABLE public.sales_visit_logs
  ADD COLUMN IF NOT EXISTS crm_customer_id UUID REFERENCES public.customers_crm(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS external_name TEXT;

ALTER TABLE public.sales_visit_logs
  DROP CONSTRAINT IF EXISTS chk_svl_customer_or_crm,
  DROP CONSTRAINT IF EXISTS chk_svl_target_present;

ALTER TABLE public.sales_visit_logs
  ADD CONSTRAINT chk_svl_target_present
  CHECK (customer_id IS NOT NULL OR crm_customer_id IS NOT NULL OR external_name IS NOT NULL);
