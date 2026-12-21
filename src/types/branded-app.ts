/**
 * branded-app.ts — Fonte Única da Verdade (SSOT) para o App Padronizado da Empresa,
 * Catálogo Digital, Templates Engessados por Nicho, Seções Configuráveis e Portal do Cliente.
 */

export type BrandedAppTemplateId =
  | "standard_catalog"
  | "tourism_cvc"
  | "delivery_ifood"
  | "events_sympla"
  | "services_agenda"
  | "ecommerce_retail"
  | "news_portal"
  | "digital_magazine";

export type AppSectionLayoutMode = "carousel" | "grid" | "list" | "bento" | "dock" | "infinite";

export type AppSectionSourceType =
  | "all"
  | "category"
  | "collection"
  | "featured"
  | "offers"
  | "tourism"
  | "events"
  | "services"
  | "classifieds"
  | "form"
  | "custom"
  | "api_quoter"
  | "corporate_cta"
  | "jobs"
  | "news"
  | "magazine"
  | "reviews"
  | "cms_collection";

export type BrandedAppSectionType =
  // 1. Heros & Destaques
  | "banner_carousel"
  | "hero_carousel"
  | "split_banner"
  | "flash_sale_hero"
  | "announcement_bar"
  | "metamorphic_banner"
  | "landing_hero_immersive"
  | "landing_split_highlight_stack"
  | "landing_wave_dual_cards"
  | "landing_process_timeline"
  | "landing_platform_tabs"
  | "landing_intro_carousel"
  | "landing_checklist_illustration"
  | "landing_conversion_banner"
  | "video_section"
  // 2. Navegação & Descoberta de App
  | "buttons_dock"
  | "category_icon_grid"
  | "subcategory_pills"
  | "bento_tetris_grid"
  | "mosaic_banners"
  | "search_explore_bar"
  // 3. Comércio, Catálogo & Conversão
  | "product_rail"
  | "product_grid"
  | "curated_hits_rail"
  | "category_items"
  | "collection_items"
  | "infinite_feed"
  | "delivery_menu"
  | "food_menu_tabs"
  | "food_menu_streamlined"
  | "chef_special_banner"
  | "table_order_comanda"
  | "table_booking_card"
  | "restaurant_hours_delivery"
  | "coupons_grid"
  | "gift_cards"
  | "promotional_flyers"
  | "countdown_timer"
  | "hotpages"
  // 4. Turismo & Mobilidade
  | "tourism_cvc_dock"
  | "travel_api_quoter"
  | "corporate_travel_cta"
  | "tourism_destinations_carousel"
  | "tourism_quote_hero"
  | "tourism_services_grid"
  | "travel_hotel_slider"
  | "travel_itinerary_timeline"
  | "travel_package_hero"
  | "customer_travel_portal"
  // 5. Serviços, Clínicas, Moda & Imóveis
  | "featured_services"
  | "booking_calendar"
  | "service_pricing_table"
  | "specialist_team_grid"
  | "shop_the_look_hotspots"
  | "size_guide_table"
  | "before_after_slider"
  | "property_features_grid"
  | "classifieds_rail"
  | "events_rail"
  // 6. Editorial, Mídia, Social & Autoridade
  | "stories_ring"
  | "social_stream"
  | "community_feed"
  | "gallery_grid"
  | "media_gallery_carousel"
  | "mixed_media_spotlight"
  | "editorial_slider"
  | "video_story_reel"
  | "news_feed"
  | "magazine_issues_rail"
  | "magazine_next_issue_promo"
  | "magazine_subscription_cta"
  | "editorial_ad_banner"
  | "jobs_board"
  | "reviews_showcase"
  | "testimonial_carousel"
  | "trust_badges"
  | "reputation_score_header"
  | "faq_accordion"
  // 7. Captação & Institucional
  | "lead_form"
  | "survey_form"
  | "contact_form"
  | "newsletter_capture"
  | "contact_hours"
  | "brand_story"
  | "location_map_card"
  | "custom_text_block"
  | "highlight_cards"
  | "custom_domain_cta"
  | "cms_collection_view"
  // Onda 7
  | "tinted_channel_rail"
  | "price_benchmark_meter"
  | "offer_ribbon_countdown"
  // Onda 8
  | "schedule_capacity_list"
  | "calendar_dots_view"
  | "membership_pricing_cards"
  | "programs_challenges_grid"
  | "on_demand_video_library"
  // Onda 9
  | "quick_shopping_list"
  | "installment_radio_list"
  // Onda 10
  | "map_split_results"
  // Onda 11
  | "qr_pin_pass_card"
  // Onda 12
  | "two_line_color_buttons"
  | "invite_code_qr_row"
  | "coupon_hero_copy"
  | "web_to_app_sms_qr"
  // Onda 14
  | "ai_prompt_bar_footer";

export type BrandedAppSectionCategory =
  | "hero"
  | "discovery"
  | "commerce"
  | "tourism"
  | "services"
  | "editorial"
  | "institutional"
  | "conversion";

export interface BrandedAppSectionStyleConfig {
  aspectRatio?: "16:9" | "4:3" | "1:1" | "4:5" | "auto";
  columnsMobile?: 1 | 2 | 3 | 4;
  columnsDesktop?: 1 | 2 | 3 | 4;
  spacing?: "compact" | "default" | "spacious";
  surface?: "clean" | "flat" | "elevated";
  radius?: "none" | "md" | "xl" | "2xl";
  showHeader?: boolean;
  accentTone?: "theme" | "neutral" | "muted" | "primary";
}

export interface BrandedAppSectionScheduleConfig {
  starts_at?: string | null;
  ends_at?: string | null;
  show_on_mobile?: boolean;
  show_on_desktop?: boolean;
}

export type AppHeaderStyle =
  | "immersive"
  | "superapp"
  | "editorial"
  | "classic"
  | "discovery_greeting"
  | "cover_profile"
  | "immersive_bleed"
  | "editorial_typo"
  | "compact"
  | "minimal_detail";
export const APP_BOTTOM_NAV_STYLE_LIST = [
  "floating_pill",
  "solid",
  "minimal",
  "chatgpt_dock",
  "instagram_bar",
  "center_fab",
  "glass_morphism",
  "pill_indicator",
  "split_island",
  "underline_modern",
  "vertical_notch",
  "compact_icons",
] as const;
export type AppBottomNavStyle = (typeof APP_BOTTOM_NAV_STYLE_LIST)[number];

export type BrandedAppSelectedTarget =
  | { kind: "section"; id: string; childNodeId?: string | null }
  | { kind: "header" }
  | { kind: "bottom_nav" }
  | null;

export interface BrandedAppReusableVitrineTemplateDTO {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  source: "marketplace_surface" | "vertical_preset" | "home_template";
  badge: string;
  niche: string;
  baseTemplateId?: BrandedAppTemplateId;
  headerStyle?: AppHeaderStyle;
  bottomNavStyle?: AppBottomNavStyle;
  tags: string[];
  theme?: {
    primaryColor?: string;
    backgroundColor?: string;
    textColor?: string;
    fontFamily?: string;
    headingFont?: string;
    bodyFont?: string;
    borderRadius?: string;
    surfaceStyle?: "clean" | "flat" | "outlined" | "elevated" | "editorial" | "dark_luxury";
  };
  sections: Array<
    Omit<BrandedAppSectionDTO, "id" | "store_id" | "section_order" | "tab_id">
  >;
}

export type AppEntryAnimation = "none" | "pulse" | "bounce" | "fade" | "slide_up";

export type AppNavTabKind =
  | "home"
  | "catalog"
  | "quoter"
  | "corporate"
  | "forms"
  | "client_portal"
  | "profile"
  | "jobs"
  | "news"
  | "magazine"
  | "about"
  | "field_rep"
  | "omni_match"
  | "custom_section"
  | "external_url";

export interface AppNavTabConfig {
  id: string;
  label: string;
  icon: string;
  icon_url?: string | null;
  badge_text?: string | null;
  kind: AppNavTabKind;
  enabled: boolean;
  order: number;
  target_form_id?: string | null;
  target_category_id?: string | null;
  target_url?: string | null;
  show_in_bottom_nav?: boolean;
}

export interface BrandedAppChromeOverrides {
  greetingText?: string | null;
  titleText?: string | null;
  taglineText?: string | null;
  primaryCtaLabel?: string | null;
  showSearchTrigger?: boolean;
  showShareAction?: boolean;
  showBottomNavLabels?: boolean;
  bottomNavCenterAction?: "tab" | "ai_assistant" | "search" | "whatsapp" | "cart" | "account";
}

export interface BrandedAppCustomCard {
  id: string;
  title: string;
  subtitle?: string | null;
  imageUrl?: string | null;
  afterImageUrl?: string | null;
  tag?: string | null;
  linkUrl?: string | null;
  priceLabel?: string | null;
  meta?: string | null;
  highlighted?: boolean;
  features?: string[];
  rating?: number | null;
  xPercent?: number;
  yPercent?: number;
  icon?: string | null;
  presentation?:
    | "text_only"
    | "icon_text"
    | "image_text"
    | "image_only"
    | "thumbnail_card"
    | "background_overlay";
  imageFit?: "contain" | "cover";
  imageSize?: "sm" | "md" | "lg" | "full";
  orientation?: "top" | "bottom" | "left" | "right";
  surfaceStyle?: "flat" | "outlined" | "filled" | "soft_pill" | "squircle";
}

export interface BrandedAppSectionDTO {
  id: string;
  store_id: string;
  section_type: BrandedAppSectionType;
  section_order: number;
  title: string | null;
  subtitle?: string | null;
  is_active: boolean;
  layout_mode: AppSectionLayoutMode;
  source_type: AppSectionSourceType;
  source_id?: string | null;
  tab_id: string;
  city_filter?: string | null;
  items_limit: number;
  config: {
    subtitle?: string | null;
    badge?: string | null;
    cards?: BrandedAppCustomCard[];
    ctaLabel?: string | null;
    ctaUrl?: string | null;
    formSlug?: string | null;
    showSearch?: boolean;
    style?: BrandedAppSectionStyleConfig;
    visibility?: BrandedAppSectionScheduleConfig;
    preset_key?: string | null;
    [key: string]: any;
  };
}

export interface BrandedAppNicheFeatures {
  // Turismo
  enablePackages?: boolean;
  enableFlights?: boolean;
  enableHotels?: boolean;
  enableBus?: boolean;
  enableCars?: boolean;
  enableCruises?: boolean;
  enableOtaSearch?: boolean;
  enableApiQuoter?: boolean;
  enableCorporateTravel?: boolean;
  corporateAppLabel?: string | null;
  corporateAppUrl?: string | null;
  // Delivery / Gastronomia
  enableDelivery?: boolean;
  enablePickup?: boolean;
  enableTableOrder?: boolean;
  // Eventos
  enableTicketing?: boolean;
  enableSurveys?: boolean;
  // Serviços / Agendamento
  enableScheduling?: boolean;
  // Portal do Cliente
  enableClientPortal?: boolean;
  enableInstallPrompt?: boolean;
}

export interface BrandedAppConfigDTO {
  id?: string;
  store_id: string;
  app_name: string;
  short_name: string;
  description?: string | null;
  template_id: BrandedAppTemplateId;
  is_app_enabled: boolean;
  is_published: boolean;
  theme_color: string;
  background_color: string;
  logo_square_url?: string | null;
  icon_192_url?: string | null;
  icon_512_url?: string | null;
  maskable_icon_512_url?: string | null;
  cover_url?: string | null;
  splash_image_url?: string | null;
  entry_animation: AppEntryAnimation;
  display_mode: "standalone" | "fullscreen" | "minimal-ui" | "browser";
  orientation: "portrait" | "landscape" | "any";
  start_url: string;
  custom_domain?: string | null;
  custom_domain_status?: string | null;
  omni_page_id?: string | null;
  allow_customer_self_signup?: boolean;
  city_targeting_enabled?: boolean;
  cache_version: number;
  navigation_tabs: AppNavTabConfig[];
  niche_features: BrandedAppNicheFeatures;
  settings: Record<string, any>;
  updated_at?: string | null;
}

export interface BrandedAppCollectionDTO {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  cover_url?: string | null;
  product_ids: string[];
}

export interface BrandedAppBrandKitSummaryDTO {
  archetype?: string | null;
  toneOfVoice?: string | null;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  accentColor?: string | null;
  backgroundColor?: string | null;
  textColor?: string | null;
  palette?: string[];
  headingFont?: string | null;
  bodyFont?: string | null;
  mainLogoUrl?: string | null;
  iconUrl?: string | null;
  coverUrl?: string | null;
  contentPillars?: string[];
}

export interface PublishedOmniDocumentDTO {
  id: string;
  slug: string;
  title: string;
  document_type: string;
  is_active: boolean;
  snapshot: Record<string, any> | null;
}

export interface BrandedAppRuntimeBundleDTO {
  store: {
    id: string;
    name: string;
    slug: string;
    description?: string | null;
    phone?: string | null;
    whatsapp?: string | null;
    email?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    logo_url?: string | null;
    banner_url?: string | null;
    category?: string | null;
    primary_niche_id?: string | null;
    is_verified?: boolean;
    verified_badge_url?: string | null;
    waesy_marketplace_enabled?: boolean;
    publish_to_marketplace?: boolean;
    custom_domain?: string | null;
    cnpj?: string | null;
    website?: string | null;
    instagram?: string | null;
    ai_knowledge_base?: string | null;
    ai_sales_agent_enabled?: boolean;
    payment_instructions?: string | null;
    has_pix_key?: boolean;
    seo_title?: string | null;
    seo_description?: string | null;
    seo_keywords?: string | null;
    settings?: Record<string, any>;
  };
  brandKit?: BrandedAppBrandKitSummaryDTO | null;
  appConfig: BrandedAppConfigDTO;
  sections: BrandedAppSectionDTO[];
  categories: Array<{ id: string; name: string; slug: string; image_url?: string | null }>;
  collections: BrandedAppCollectionDTO[];
  products: any[];
  services: any[];
  bookingResources: any[];
  classifieds: any[];
  tourismItems: any[];
  events: any[];
  banners: any[];
  flyers: any[];
  jobs: any[];
  reviews: any[];
  posts: any[];
  newsArticles?: any[];
  magazineIssues?: any[];
  nextMagazineIssue?: any | null;
  subscriptionPlans?: any[];
  sponsors?: any[];
  cmsCollections?: any[];
  leadForms: any[];
  stories?: any[];
  hotOffers?: any[];
  coupons?: Array<{
    id: string;
    code: string;
    discount_type: string;
    discount_value: number;
    min_order_cents?: number | null;
    expires_at?: string | null;
  }>;
  giftCardProducts?: Array<{
    id: string;
    store_id: string | null;
    name: string;
    slug: string;
    headline?: string | null;
    description?: string | null;
    min_amount_wz: number;
    max_amount_wz: number;
    fixed_denominations_wz: number[];
    allow_custom_amount?: boolean;
  }>;
  units?: BrandedAppUnitSummaryDTO[];
  unitOverrides?: Record<
    string,
    Record<
      string,
      {
        is_available: boolean;
        paused_until?: string | null;
        price_override_cents?: number | null;
        prep_time_minutes?: number | null;
      }
    >
  >;
  unitInventories?: Record<string, Record<string, number>>;
}

export interface BrandedAppUnitSummaryDTO {
  id: string;
  label: string;
  slug: string;
  is_primary: boolean;
  store_id?: string | null;
  store_slug?: string | null;
  is_franchise?: boolean;
  city?: string | null;
  state?: string | null;
  street?: string | null;
  number?: string | null;
  neighborhood?: string | null;
  logo_url?: string | null;
  cover_url?: string | null;
  description?: string | null;
  whatsapp_number?: string | null;
  min_order_cents?: number | null;
  operational_status: string;
  accepts_delivery?: boolean;
  accepts_pickup?: boolean;
  inventory_location_id?: string | null;
  working_hours?: Record<string, any> | null;
}

export interface CustomerAppMagicAccessDTO {
  app_url: string;
  portal_url: string;
  client_code: string | null;
  magic_token: string | null;
  expires_at: string | null;
  has_active_token: boolean;
  last_accessed_at?: string | null;
  access_count?: number;
}

export interface ClientStorePortalSummaryDTO {
  authenticated: boolean;
  authMode?: "account" | "magic_link";
  tokenInvalid?: boolean;
  clientCode?: string | null;
  userId?: string | null;
  userEmail?: string | null;
  userName?: string | null;
  staffRole?: string | null;
  support_tickets_count?: number;
  assignedPriceTable?: {
    id: string;
    name: string;
    base_discount_percentage: number;
  } | null;
  storeId: string;
  orders: Array<{
    id: string;
    order_number?: string | null;
    public_token?: string | null;
    status: string;
    total_cents: number;
    created_at: string;
    shipping_method?: string | null;
    items_count: number;
    first_item_title?: string | null;
    is_rental?: boolean;
    items?: Array<{ id: string; product_title: string; item_type?: string | null }>;
  }>;
  appointments: Array<{
    id: string;
    service_title: string;
    professional_name?: string | null;
    scheduled_at: string;
    status: string;
    price_cents?: number | null;
    notes?: string | null;
  }>;
  trips: Array<{
    id: string;
    title: string;
    destination?: string | null;
    locator_code?: string | null;
    departure_date?: string | null;
    return_date?: string | null;
    status: string;
    voucher_url?: string | null;
    total_cents?: number | null;
    cover_image_url?: string | null;
  }>;
  proposals?: Array<{
    id: string;
    title: string;
    destination?: string | null;
    total_cents: number;
    status: string;
    public_token?: string | null;
    created_at: string;
  }>;
  tickets: Array<{
    id: string;
    event_id: string;
    event_title: string;
    event_date?: string | null;
    location?: string | null;
    lot_name?: string | null;
    qr_code_token?: string | null;
    status: string;
  }>;
  contracts: Array<{
    id: string;
    title: string;
    status: string;
    public_token?: string | null;
    signed_at?: string | null;
    created_at: string;
    verification_code?: string | null;
  }>;
  receivables: Array<{
    id: string;
    title: string;
    total_amount_cents: number;
    remaining_cents: number;
    status: string;
    created_at: string;
    installments: Array<{
      id: string;
      installment_number: number;
      due_date: string;
      amount_cents: number;
      status: string;
      pix_copy_paste?: string | null;
    }>;
  }>;
  profile?: {
    id?: string | null;
    full_name?: string | null;
    email?: string | null;
    phone?: string | null;
    cpf?: string | null;
    birth_date?: string | null;
    city?: string | null;
    state?: string | null;
    avatar_url?: string | null;
    passport_number?: string | null;
    passport_expiry?: string | null;
    address_zip?: string | null;
    address_street?: string | null;
    address_number?: string | null;
    address_neighborhood?: string | null;
    documents?: Array<{
      id: string;
      title: string;
      doc_type: string;
      file_url: string;
      status: string;
      created_at: string;
    }>;
  } | null;
  corporateAgencyApproved?: boolean;
  corporateAccount?: {
    id: string;
    company_id?: string | null;
    company_name: string;
    cnpj?: string | null;
    status: string;
    role?: string | null;
  } | null;
}
