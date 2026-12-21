-- ============================================================================
-- MIGRATION: 20270929000000_booking_services_enterprise_editor.sql
-- Evolui public.booking_services para paridade completa com Editor de Produtos
-- e Classificados de Serviços: mídia/galeria, sinal, domicílio, garantia/seguro,
-- contratos, adicionais pagos, produtos vinculados, checklists e canais/SEO.
-- 100% aditiva e idempotente (IF NOT EXISTS).
-- ============================================================================

ALTER TABLE public.booking_services
  ADD COLUMN IF NOT EXISTS gallery_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS video_url TEXT,
  ADD COLUMN IF NOT EXISTS compare_at_cents INTEGER CHECK (compare_at_cents IS NULL OR compare_at_cents >= 0),
  ADD COLUMN IF NOT EXISTS requires_deposit BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deposit_cents INTEGER CHECK (deposit_cents IS NULL OR deposit_cents >= 0),
  ADD COLUMN IF NOT EXISTS deposit_percent NUMERIC(5,2) CHECK (deposit_percent IS NULL OR (deposit_percent >= 0 AND deposit_percent <= 100)),
  ADD COLUMN IF NOT EXISTS travel_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (travel_fee_cents >= 0),
  ADD COLUMN IF NOT EXISTS travel_fee_per_km_cents INTEGER NOT NULL DEFAULT 0 CHECK (travel_fee_per_km_cents >= 0),
  ADD COLUMN IF NOT EXISTS travel_radius_km INTEGER CHECK (travel_radius_km IS NULL OR travel_radius_km >= 0),
  ADD COLUMN IF NOT EXISTS home_service_notes TEXT,
  ADD COLUMN IF NOT EXISTS warranty_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS warranty_days INTEGER CHECK (warranty_days IS NULL OR warranty_days >= 0),
  ADD COLUMN IF NOT EXISTS warranty_terms TEXT,
  ADD COLUMN IF NOT EXISTS insurance_included BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS insurance_details TEXT,
  ADD COLUMN IF NOT EXISTS contract_template_id UUID REFERENCES public.contract_templates(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS requires_contract_signature BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS consent_required BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS addons JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS linked_product_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS is_composite BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pre_service_checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS post_service_checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS return_cycle_days INTEGER CHECK (return_cycle_days IS NULL OR return_cycle_days >= 0),
  ADD COLUMN IF NOT EXISTS publish_to_storefront BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS publish_to_marketplace BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS publish_to_app BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS seo_title TEXT,
  ADD COLUMN IF NOT EXISTS seo_description TEXT,
  ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_booking_services_contract_template
  ON public.booking_services (contract_template_id)
  WHERE contract_template_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_booking_services_marketplace_pub
  ON public.booking_services (store_id, status, publish_to_marketplace);

NOTIFY pgrst, 'reload schema';
