-- Migration: 20270905000000_branded_app_cms_source.sql
-- Onda 2 (M02): Integra public.cms_collections como fonte nativa (source_type='cms_collection')
-- e adiciona section_type='cms_collection_view' em public.store_page_sections.
-- Forward-only, idempotente, FORCE RLS verificado.

BEGIN;

-- 1. Atualizar source_type CHECK (17 -> 18)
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
      'jobs',
      'news',
      'magazine',
      'reviews',
      'cms_collection'
    )
  );

-- 2. Atualizar section_type CHECK (88 -> 89, inclui cms_collection_view)
ALTER TABLE public.store_page_sections
  DROP CONSTRAINT IF EXISTS store_page_sections_section_type_check;

ALTER TABLE public.store_page_sections
  ADD CONSTRAINT store_page_sections_section_type_check
  CHECK (
    section_type IN (
      'announcement_bar',
      'banner_carousel',
      'before_after_slider',
      'bento_tetris_grid',
      'booking_calendar',
      'brand_story',
      'buttons_dock',
      'category_icon_grid',
      'category_items',
      'chef_special_banner',
      'classifieds_rail',
      'cms_collection_view',
      'collection_items',
      'community_feed',
      'contact_form',
      'contact_hours',
      'corporate_travel_cta',
      'countdown_timer',
      'coupons_grid',
      'curated_hits_rail',
      'custom_domain_cta',
      'custom_text_block',
      'customer_travel_portal',
      'delivery_menu',
      'editorial_ad_banner',
      'editorial_slider',
      'events_rail',
      'faq_accordion',
      'featured_services',
      'flash_sale_hero',
      'food_menu_streamlined',
      'food_menu_tabs',
      'gallery_grid',
      'gift_cards',
      'hero_carousel',
      'highlight_cards',
      'hotpages',
      'infinite_feed',
      'jobs_board',
      'landing_checklist_illustration',
      'landing_conversion_banner',
      'landing_hero_immersive',
      'landing_intro_carousel',
      'landing_platform_tabs',
      'landing_process_timeline',
      'landing_split_highlight_stack',
      'landing_wave_dual_cards',
      'lead_form',
      'location_map_card',
      'magazine_issues_rail',
      'magazine_next_issue_promo',
      'magazine_subscription_cta',
      'media_gallery_carousel',
      'metamorphic_banner',
      'mixed_media_spotlight',
      'mosaic_banners',
      'news_feed',
      'newsletter_capture',
      'product_grid',
      'product_rail',
      'promotional_flyers',
      'property_features_grid',
      'reputation_score_header',
      'restaurant_hours_delivery',
      'reviews_showcase',
      'search_explore_bar',
      'service_pricing_table',
      'shop_the_look_hotspots',
      'size_guide_table',
      'social_stream',
      'specialist_team_grid',
      'split_banner',
      'stories_ring',
      'subcategory_pills',
      'survey_form',
      'table_booking_card',
      'table_order_comanda',
      'testimonial_carousel',
      'tourism_cvc_dock',
      'tourism_destinations_carousel',
      'tourism_quote_hero',
      'tourism_services_grid',
      'travel_api_quoter',
      'travel_hotel_slider',
      'travel_itinerary_timeline',
      'travel_package_hero',
      'trust_badges',
      'video_section',
      'video_story_reel'
    )
  );

-- 3. Indice composto para leitura publica rapida de itens publicados em janelas ativas
CREATE INDEX IF NOT EXISTS idx_cms_items_public_lookup
  ON public.cms_collection_items (store_id, collection_id, status, sort_order ASC, created_at DESC)
  WHERE status = 'published';

-- 4. Reafirmar FORCE ROW LEVEL SECURITY nas tabelas CMS e store_page_sections
ALTER TABLE public.cms_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_collections FORCE ROW LEVEL SECURITY;
ALTER TABLE public.cms_collection_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_collection_fields FORCE ROW LEVEL SECURITY;
ALTER TABLE public.cms_collection_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_collection_items FORCE ROW LEVEL SECURITY;
ALTER TABLE public.store_page_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_page_sections FORCE ROW LEVEL SECURITY;

NOTIFY pgrst, 'reload schema';

COMMIT;
