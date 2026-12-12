-- =============================================================================
-- Migration: 20270721000000_magazine_editor_enhancements_and_app_sections.sql
-- Evolui magazine_issues (contracapa, agendamento, pré-lançamento/teaser,
-- páginas customizadas), magazine_issue_articles (page_badge, show_ad_after) e
-- expande constraints de store_page_sections para blocos oficiais da Revista
-- Digital no Criador de App/Site (BrandedAppWorkspaceEditor).
-- =============================================================================

BEGIN;

-- 1. Evolução de public.magazine_issues
ALTER TABLE public.magazine_issues
  ADD COLUMN IF NOT EXISTS back_cover_image_url TEXT,
  ADD COLUMN IF NOT EXISTS scheduled_publish_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS teaser_headline TEXT,
  ADD COLUMN IF NOT EXISTS teaser_description TEXT,
  ADD COLUMN IF NOT EXISTS is_next_issue_promo BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS custom_pages JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_magazine_issues_next_promo
  ON public.magazine_issues (store_id, is_next_issue_promo, scheduled_publish_at DESC);

-- Permitir leitura pública de metadados de pré-lançamento da próxima edição
DROP POLICY IF EXISTS magazine_issues_public_next_promo_read ON public.magazine_issues;
CREATE POLICY magazine_issues_public_next_promo_read
  ON public.magazine_issues
  FOR SELECT
  TO anon, authenticated
  USING (is_next_issue_promo = true AND status IN ('draft', 'published'));

-- 2. Evolução de public.magazine_issue_articles
ALTER TABLE public.magazine_issue_articles
  ADD COLUMN IF NOT EXISTS page_badge TEXT,
  ADD COLUMN IF NOT EXISTS show_ad_after BOOLEAN NOT NULL DEFAULT false;

-- 3. Expandir constraints de public.store_page_sections
ALTER TABLE public.store_page_sections
  DROP CONSTRAINT IF EXISTS store_page_sections_section_type_check;

ALTER TABLE public.store_page_sections
  ADD CONSTRAINT store_page_sections_section_type_check
  CHECK (
    section_type IN (
      'banner_carousel',
      'highlight_cards',
      'featured_services',
      'custom_text_block',
      'infinite_feed',
      'contact_hours',
      'coupons_grid',
      'product_rail',
      'category_items',
      'collection_items',
      'promotional_flyers',
      'lead_form',
      'survey_form',
      'travel_api_quoter',
      'corporate_travel_cta',
      'tourism_cvc_dock',
      'events_rail',
      'delivery_menu',
      'brand_story',
      'hotpages',
      'omni_block',
      'omni_document',
      'custom_domain_cta',
      'jobs_board',
      'reviews_showcase',
      'news_feed',
      'gift_cards',
      'magazine_issues_rail',
      'magazine_subscription_cta',
      'magazine_next_issue_promo'
    )
  );

ALTER TABLE public.store_page_sections
  DROP CONSTRAINT IF EXISTS store_page_sections_source_type_check;

ALTER TABLE public.store_page_sections
  ADD CONSTRAINT store_page_sections_source_type_check
  CHECK (
    source_type IN (
      'all',
      'category',
      'collection',
      'featured',
      'offers',
      'tourism',
      'events',
      'services',
      'classifieds',
      'form',
      'custom',
      'api_quoter',
      'corporate_cta',
      'omni',
      'jobs',
      'reviews',
      'news',
      'magazine'
    )
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
