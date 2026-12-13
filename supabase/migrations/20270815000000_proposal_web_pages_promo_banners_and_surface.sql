-- Migration aditiva: colunas de banners promocionais centralizados e card_surface_style canônico em proposal_web_pages
ALTER TABLE public.proposal_web_pages
  ADD COLUMN IF NOT EXISTS promo_banner_layout TEXT DEFAULT 'card_split',
  ADD COLUMN IF NOT EXISTS promo_banner_title TEXT,
  ADD COLUMN IF NOT EXISTS promo_banner_subtitle TEXT,
  ADD COLUMN IF NOT EXISTS promo_banner_cta_label TEXT,
  ADD COLUMN IF NOT EXISTS promo_banner_badge TEXT,
  ADD COLUMN IF NOT EXISTS show_agency_promo_banners BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.proposal_web_pages
  ALTER COLUMN card_surface_style SET DEFAULT 'borderless';
