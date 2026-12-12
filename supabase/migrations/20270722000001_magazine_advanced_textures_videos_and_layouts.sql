-- =============================================================================
-- Migration: 20270722000001_magazine_advanced_textures_videos_and_layouts.sql
-- Texturas avançadas de papel na Revista Digital (classic_paper, coated_gloss,
-- warm_cream, newsprint, dark_ink, modern_editorial), layouts de vídeo e página
-- patrocinada, video_url em magazine_issue_articles e seção editorial_ad_banner
-- em store_page_sections.
-- =============================================================================

BEGIN;

-- 1. Expandir texturas de papel em public.magazine_issues
ALTER TABLE public.magazine_issues
  DROP CONSTRAINT IF EXISTS magazine_issues_theme_preset_check;

ALTER TABLE public.magazine_issues
  ADD CONSTRAINT magazine_issues_theme_preset_check
  CHECK (theme_preset IN (
    'classic_paper',
    'coated_gloss',
    'warm_cream',
    'newsprint',
    'dark_ink',
    'modern_editorial'
  ));

-- 2. Expandir layouts de diagramação e suporte nativo a vídeo em magazine_issue_articles
ALTER TABLE public.magazine_issue_articles
  ADD COLUMN IF NOT EXISTS video_url TEXT;

ALTER TABLE public.magazine_issue_articles
  DROP CONSTRAINT IF EXISTS magazine_issue_articles_layout_variant_check;

ALTER TABLE public.magazine_issue_articles
  ADD CONSTRAINT magazine_issue_articles_layout_variant_check
  CHECK (layout_variant IN (
    'cover_story',
    'double_spread',
    'column',
    'brief',
    'photo_essay',
    'video_feature',
    'full_bleed_editorial',
    'sponsored_full_page'
  ));

-- 3. Adicionar editorial_ad_banner em store_page_sections_section_type_check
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
      'magazine_next_issue_promo',
      'editorial_ad_banner'
    )
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
