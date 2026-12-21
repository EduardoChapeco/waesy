-- ============================================================================
-- WAESY SPONSORS SUPERPANEL MIGRATION
-- Cadastro completo de patrocinadores, dados comerciais/ROI e múltiplos
-- criativos por canal com isolamento multi-tenant estrito.
-- ============================================================================

-- 1. EXTENSÃO ADITIVA DE public.sponsors
ALTER TABLE public.sponsors ADD COLUMN IF NOT EXISTS legal_name TEXT;
ALTER TABLE public.sponsors ADD COLUMN IF NOT EXISTS document_id TEXT;
ALTER TABLE public.sponsors ADD COLUMN IF NOT EXISTS contact_name TEXT;
ALTER TABLE public.sponsors ADD COLUMN IF NOT EXISTS contact_email TEXT;
ALTER TABLE public.sponsors ADD COLUMN IF NOT EXISTS contact_phone TEXT;
ALTER TABLE public.sponsors ADD COLUMN IF NOT EXISTS whatsapp_number TEXT;
ALTER TABLE public.sponsors ADD COLUMN IF NOT EXISTS industry_category TEXT;
ALTER TABLE public.sponsors ADD COLUMN IF NOT EXISTS internal_notes TEXT;
ALTER TABLE public.sponsors ADD COLUMN IF NOT EXISTS contract_reference TEXT;
ALTER TABLE public.sponsors ADD COLUMN IF NOT EXISTS investment_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.sponsors ADD COLUMN IF NOT EXISTS billing_model TEXT NOT NULL DEFAULT 'fixed_monthly'
  CHECK (billing_model IN ('fixed_monthly', 'fixed_campaign', 'cpm', 'cpc', 'barter', 'courtesy'));
ALTER TABLE public.sponsors ADD COLUMN IF NOT EXISTS billing_cycle TEXT NOT NULL DEFAULT 'monthly'
  CHECK (billing_cycle IN ('monthly', 'quarterly', 'semiannual', 'annual', 'one_time'));
ALTER TABLE public.sponsors ADD COLUMN IF NOT EXISTS contract_status TEXT NOT NULL DEFAULT 'active'
  CHECK (contract_status IN ('prospect', 'negotiating', 'active', 'paused', 'completed', 'cancelled'));
ALTER TABLE public.sponsors ADD COLUMN IF NOT EXISTS target_leads_goal INTEGER;
ALTER TABLE public.sponsors ADD COLUMN IF NOT EXISTS show_investment_on_report BOOLEAN NOT NULL DEFAULT false;

-- Garante que tier suporte 'diamond' caso constraint antiga restrinja valores
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'sponsors_tier_check' AND conrelid = 'public.sponsors'::regclass
  ) THEN
    ALTER TABLE public.sponsors DROP CONSTRAINT sponsors_tier_check;
  END IF;
  ALTER TABLE public.sponsors
    ADD CONSTRAINT sponsors_tier_check
    CHECK (tier IN ('diamond', 'gold', 'silver', 'standard', 'supporter'));
END $$;

CREATE INDEX IF NOT EXISTS idx_sponsors_contract_status ON public.sponsors(store_id, contract_status);
CREATE INDEX IF NOT EXISTS idx_sponsors_category ON public.sponsors(store_id, industry_category);

-- 2. TABELA DE MÚLTIPLOS CRIATIVOS / BANNERS POR PATROCINADOR
CREATE TABLE IF NOT EXISTS public.sponsor_creatives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  sponsor_id UUID NOT NULL REFERENCES public.sponsors(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  placement_zone TEXT NOT NULL DEFAULT 'feed_in_stream',
  media_type TEXT NOT NULL DEFAULT 'image' CHECK (media_type IN ('image', 'video')),
  aspect_ratio TEXT NOT NULL DEFAULT '16:9' CHECK (aspect_ratio IN ('16:9', '1:1', '9:16', '4:3', 'banner')),
  image_url TEXT,
  video_url TEXT,
  headline TEXT,
  cta_label TEXT NOT NULL DEFAULT 'Saiba Mais',
  target_url TEXT,
  utm_campaign TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT true,
  views_count INTEGER NOT NULL DEFAULT 0,
  clicks_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sponsor_creatives_sponsor ON public.sponsor_creatives(sponsor_id, active, sort_order);
CREATE INDEX IF NOT EXISTS idx_sponsor_creatives_store_zone ON public.sponsor_creatives(store_id, placement_zone, active);

ALTER TABLE public.sponsor_creatives ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sponsor_creatives_public_read" ON public.sponsor_creatives;
CREATE POLICY "sponsor_creatives_public_read" ON public.sponsor_creatives
  FOR SELECT USING (active = true OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS "sponsor_creatives_staff_all" ON public.sponsor_creatives;
CREATE POLICY "sponsor_creatives_staff_all" ON public.sponsor_creatives
  FOR ALL USING (public.is_store_staff(store_id))
  WITH CHECK (public.is_store_staff(store_id));
