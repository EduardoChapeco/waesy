-- =============================================================================
-- Migration: 20270705000000_branded_app_news_sections_check.sql
-- REQ-05: Adiciona 'news_feed' em store_page_sections_section_type_check e
--         'news' em store_page_sections_source_type_check preservando todos os
--         valores anteriores de forma idempotente.
-- =============================================================================

BEGIN;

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
      'news_feed'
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
      'news'
    )
  );

COMMIT;
