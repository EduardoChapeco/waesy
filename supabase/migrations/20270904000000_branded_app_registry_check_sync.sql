-- Migration: 20270904000000_branded_app_registry_check_sync.sql
-- Onda 0B (M00): Sincronizacao P0 do CHECK constraint de public.store_page_sections
-- com 100% de BRANDED_APP_SECTION_TYPE_LIST (88 tipos canonicos).
-- Reconcilia os 11 tipos ausentes desde 20270802000000_branded_app_native_sections_and_buckets.sql:
--   landing_split_highlight_stack, landing_wave_dual_cards, landing_process_timeline,
--   landing_platform_tabs, landing_intro_carousel, landing_checklist_illustration,
--   landing_conversion_banner, media_gallery_carousel, mixed_media_spotlight,
--   editorial_slider, video_story_reel.
-- Forward-only, idempotente, preserva dados e contratos legados.

BEGIN;

-- 1. Auditoria defensiva: falhar explicitamente se existir section_type desconhecido em dados reais
DO $$
DECLARE
  v_unknown TEXT;
BEGIN
  SELECT string_agg(DISTINCT section_type, ', ' ORDER BY section_type)
    INTO v_unknown
  FROM public.store_page_sections
  WHERE section_type IS NOT NULL
    AND section_type NOT IN (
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
    );

  IF v_unknown IS NOT NULL THEN
    RAISE EXCEPTION '[M00] Valores desconhecidos em public.store_page_sections.section_type: %', v_unknown;
  END IF;
END $$;

-- 2. Atualizar constraint store_page_sections_section_type_check (88 tipos canonicos ordenados)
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

-- 3. Garantir FORCE ROW LEVEL SECURITY (idempotente)
ALTER TABLE public.store_page_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_page_sections FORCE ROW LEVEL SECURITY;

NOTIFY pgrst, 'reload schema';

COMMIT;
