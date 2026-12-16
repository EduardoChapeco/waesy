-- ==============================================================================
-- Migration: CMS Multi-Seção para Pacotes/Combos e Vínculo com Stories
-- ==============================================================================

ALTER TABLE public.service_packages
  ADD COLUMN IF NOT EXISTS faq_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS rules_summary TEXT,
  ADD COLUMN IF NOT EXISTS cms_sections JSONB NOT NULL DEFAULT '[]'::jsonb;
