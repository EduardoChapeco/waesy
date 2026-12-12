-- Migration: 20270727000000_viability_v3_columns_and_radar_sync.sql
-- Adiciona colunas nativas v3 em market_viability_studies, store_viability_studies
-- e market_competitors para alinhamento 100% entre schema SQL e ViabilityStudyDTO.

BEGIN;

ALTER TABLE IF EXISTS public.market_viability_studies
  ADD COLUMN IF NOT EXISTS geocode_precision TEXT,
  ADD COLUMN IF NOT EXISTS geocode_source TEXT,
  ADD COLUMN IF NOT EXISTS ibge_microregion JSONB,
  ADD COLUMN IF NOT EXISTS ibge_macroregion JSONB,
  ADD COLUMN IF NOT EXISTS macro_indicators JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS company_cnpj_profile JSONB,
  ADD COLUMN IF NOT EXISTS data_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS report_pdf_url TEXT;

ALTER TABLE IF EXISTS public.store_viability_studies
  ADD COLUMN IF NOT EXISTS geocode_precision TEXT,
  ADD COLUMN IF NOT EXISTS geocode_source TEXT,
  ADD COLUMN IF NOT EXISTS ibge_microregion JSONB,
  ADD COLUMN IF NOT EXISTS ibge_macroregion JSONB,
  ADD COLUMN IF NOT EXISTS macro_indicators JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS company_cnpj_profile JSONB,
  ADD COLUMN IF NOT EXISTS data_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS report_pdf_url TEXT;

ALTER TABLE IF EXISTS public.market_competitors
  ADD COLUMN IF NOT EXISTS source_label TEXT,
  ADD COLUMN IF NOT EXISTS source_url TEXT;

COMMIT;
