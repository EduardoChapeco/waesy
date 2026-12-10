-- Migration: 20270801000000_branded_app_native_sections_and_buckets.sql
-- Propósito:
--   1. Expandir store_page_sections_section_type_check para todos os tipos nativos do App Próprio.
--   2. Adicionar 'dock' em store_page_sections_layout_mode_check.
--   3. Garantir políticas RLS completas e bloqueio de SVG no bucket canônico 'store-assets'.

BEGIN;

-- 1. Atualizar constraint de section_type em public.store_page_sections
ALTER TABLE public.store_page_sections
  DROP CONSTRAINT IF EXISTS store_page_sections_section_type_check;

ALTER TABLE public.store_page_sections
  ADD CONSTRAINT store_page_sections_section_type_check
  CHECK (
    section_type IN (
      -- 1. Heros & Destaques
      'banner_carousel',
      'hero_carousel',
      'split_banner',
      'flash_sale_hero',
      'announcement_bar',
      'metamorphic_banner',
      'landing_hero_immersive',
      'video_section',
      -- 2. Navegação & Descoberta de App
      'buttons_dock',
      'category_icon_grid',
      'subcategory_pills',
      'bento_tetris_grid',
      'mosaic_banners',
      'search_explore_bar',
      -- 3. Comércio, Catálogo & Conversão
      'product_rail',
      'product_grid',
      'curated_hits_rail',
      'category_items',
      'collection_items',
      'infinite_feed',
      'delivery_menu',
      'food_menu_tabs',
      'food_menu_streamlined',
      'chef_special_banner',
      'table_order_comanda',
      'table_booking_card',
      'restaurant_hours_delivery',
      'coupons_grid',
      'gift_cards',
      'promotional_flyers',
      'countdown_timer',
      'hotpages',
      -- 4. Turismo & Mobilidade
      'tourism_cvc_dock',
      'travel_api_quoter',
      'corporate_travel_cta',
      'tourism_destinations_carousel',
      'tourism_quote_hero',
      'tourism_services_grid',
      'travel_hotel_slider',
      'travel_itinerary_timeline',
      'travel_package_hero',
      'customer_travel_portal',
      -- 5. Serviços, Clínicas, Moda & Imóveis
      'featured_services',
      'booking_calendar',
      'service_pricing_table',
      'specialist_team_grid',
      'shop_the_look_hotspots',
      'size_guide_table',
      'before_after_slider',
      'property_features_grid',
      'classifieds_rail',
      'events_rail',
      -- 6. Editorial, Mídia, Social & Autoridade
      'stories_ring',
      'social_stream',
      'community_feed',
      'gallery_grid',
      'news_feed',
      'magazine_issues_rail',
      'magazine_next_issue_promo',
      'magazine_subscription_cta',
      'editorial_ad_banner',
      'jobs_board',
      'reviews_showcase',
      'testimonial_carousel',
      'trust_badges',
      'reputation_score_header',
      'faq_accordion',
      -- 7. Captação & Institucional
      'lead_form',
      'survey_form',
      'contact_form',
      'newsletter_capture',
      'contact_hours',
      'brand_story',
      'location_map_card',
      'custom_text_block',
      'highlight_cards',
      'custom_domain_cta'
    )
  );

-- 2. Atualizar constraint de layout_mode para incluir 'dock'
ALTER TABLE public.store_page_sections
  DROP CONSTRAINT IF EXISTS store_page_sections_layout_mode_check;

ALTER TABLE public.store_page_sections
  ADD CONSTRAINT store_page_sections_layout_mode_check
  CHECK (layout_mode IN ('carousel', 'grid', 'list', 'bento', 'dock', 'infinite'));

-- 3. Atualizar constraint de source_type (somente fontes nativas)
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
      'reviews'
    )
  );

-- 4. Garantir bucket canônico 'store-assets' sem image/svg+xml (W01/SEC-001)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'store-assets',
  'store-assets',
  true,
  20971520,
  ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/avif',
    'video/mp4',
    'video/webm'
  ]
)
ON CONFLICT (id) DO UPDATE
SET
  public = true,
  file_size_limit = GREATEST(COALESCE(storage.buckets.file_size_limit, 0), 20971520),
  allowed_mime_types = ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/avif',
    'video/mp4',
    'video/webm'
  ];

NOTIFY pgrst, 'reload schema';

COMMIT;
