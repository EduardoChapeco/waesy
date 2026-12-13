-- ============================================================================
-- Migration: 20270807000000_tourism_commercial_parity_ssot.sql
-- Propósito: Paridade integral de origem de leads, benchmarks de metas por
--            canal e atribuição de vendedor em propostas e fichas financeiras.
-- ============================================================================

-- 1. Origem do lead na Ficha Financeira Soberana (SSOT)
ALTER TABLE public.travel_sale_financial_sheets
  ADD COLUMN IF NOT EXISTS lead_origin_channel TEXT;

CREATE INDEX IF NOT EXISTS idx_travel_sale_sheets_lead_origin
  ON public.travel_sale_financial_sheets (store_id, competence_month, lead_origin_channel);

-- 2. Benchmarks e funil de aquisição por canal em agency_goal_targets
ALTER TABLE public.agency_goal_targets
  ADD COLUMN IF NOT EXISTS leads_goal INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ad_spend_budget_cents BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS benchmark_cpl_cents BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS benchmark_conversion_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS benchmark_roas NUMERIC(6,2) NOT NULL DEFAULT 0;

-- 3. Atribuição explícita de vendedor e origem de lead em travel_proposals
ALTER TABLE public.travel_proposals
  ADD COLUMN IF NOT EXISTS seller_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS lead_origin_channel TEXT;

CREATE INDEX IF NOT EXISTS idx_travel_proposals_seller_origin
  ON public.travel_proposals (store_id, seller_profile_id, lead_origin_channel);
