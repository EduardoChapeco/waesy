-- Migration: Paridade de Regime Tarifário (net/gross/gross_plus_over), Descontos Auditáveis e Política Comercial
-- Idempotente e não-destrutiva (ADD COLUMN IF NOT EXISTS)

ALTER TABLE public.travel_suppliers
  ADD COLUMN IF NOT EXISTS over_markup_percent NUMERIC(5,2) DEFAULT 0;

ALTER TABLE public.travel_sale_financial_sheets
  ADD COLUMN IF NOT EXISTS pricing_source TEXT DEFAULT 'manual_net',
  ADD COLUMN IF NOT EXISTS fare_pricing_mode TEXT DEFAULT 'net',
  ADD COLUMN IF NOT EXISTS embedded_commission_pct NUMERIC(5,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS embedded_commission_cents BIGINT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_from_table_cents BIGINT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS supplier_funded_discount_cents BIGINT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS agency_funded_discount_cents BIGINT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS agent_funded_discount_cents BIGINT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS commercial_policy_status TEXT DEFAULT 'within_policy',
  ADD COLUMN IF NOT EXISTS discount_breakdown JSONB DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_travel_sale_sheets_policy_status
  ON public.travel_sale_financial_sheets (store_id, commercial_policy_status);
