/**
 * registry.ts — Catálogo Central de Blocos do Omni-Builder (Wix-Style Architecture)
 * 
 * Unifica os blocos canônicos minimalistas do Omni e as seções dinâmicas ricas
 * do builder clássico (Gastronomia, E-commerce, Mídia, Serviços, Turismo, BioLink).
 */

import { HeroMinimalSplit } from "./blocks/HeroMinimalSplit";
import { HeroInteractiveCarousel } from "./blocks/HeroInteractiveCarousel";
import { BentoAsymmetricGrid } from "./blocks/BentoAsymmetricGrid";
import { PricingTablesClean } from "./blocks/PricingTablesClean";
import { MediaGalleryMosaic } from "./blocks/MediaGalleryMosaic";
import { TestimonialsSocialProof } from "./blocks/TestimonialsSocialProof";
import { ContactFormDirect } from "./blocks/ContactFormDirect";
import { FaqCleanAccordion } from "./blocks/FaqCleanAccordion";
import { InteractiveQuoteCalculator } from "./blocks/InteractiveQuoteCalculator";
import { InfiniteMarqueeRibbon } from "./blocks/InfiniteMarqueeRibbon";
import { InteractiveComparisonSlider } from "./blocks/InteractiveComparisonSlider";
import { InteractiveLeadQuizFlow } from "./blocks/InteractiveLeadQuizFlow";
import { SoftwareFeatureShowcase } from "./blocks/SoftwareFeatureShowcase";
import { PrometheeNewsPortalBlock } from "./blocks/PrometheeNewsPortalBlock";
import { PrometheeNewsHeaderBlock } from "./blocks/PrometheeNewsHeaderBlock";
import { PrometheeNewsNavBlock } from "./blocks/PrometheeNewsNavBlock";
import { PrometheeNewsBreakingBlock } from "./blocks/PrometheeNewsBreakingBlock";
import { PrometheeNewsFeedBlock } from "./blocks/PrometheeNewsFeedBlock";
import { PrometheeNewsAdSlotBlock } from "./blocks/PrometheeNewsAdSlotBlock";
import { PrometheeNewsArticleReaderBlock } from "./blocks/PrometheeNewsArticleReaderBlock";
import { PrometheeNewsFooterBlock } from "./blocks/PrometheeNewsFooterBlock";
import { SiteHeaderBlock } from "./blocks/SiteHeaderBlock";
import { SiteFooterBlock } from "./blocks/SiteFooterBlock";
import { CmsCollectionGridBlock } from "./blocks/CmsCollectionGridBlock";
import { LandingHeroImmersive } from "./blocks/LandingHeroImmersive";
import { LandingSplitHighlightStack } from "./blocks/LandingSplitHighlightStack";
import { LandingWaveDualCards } from "./blocks/LandingWaveDualCards";
import { LandingProcessTimeline } from "./blocks/LandingProcessTimeline";
import { LandingPlatformTabsShowcase } from "./blocks/LandingPlatformTabsShowcase";
import { LandingIntroCarouselSplit } from "./blocks/LandingIntroCarouselSplit";
import { LandingChecklistIllustration } from "./blocks/LandingChecklistIllustration";
import { LandingConversionBanner } from "./blocks/LandingConversionBanner";
import { LandingInlineStatement } from "./blocks/LandingInlineStatement";
import { LandingAlertModal } from "./blocks/LandingAlertModal";
import {
  VitrineMetamorphicBannerBlock,
  VitrineBentoTetrisBlock,
  VitrineCouponStripBlock,
  VitrineButtonsDockBlock,
  VitrineVerticalCarouselBlock,
  VitrineProductShelfBlock,
  VitrineClassifiedsRailBlock,
  VitrineSocialStreamBlock,
  VitrineEcosystemRailBlock,
  VitrineLateralDrawerBlock,
  VitrineVisualSpotlightRailBlock,
  VitrineIFoodHeaderBlock,
  VitrineSubcategoryPillsBlock,
  VitrineRecentStoresRailBlock,
  VitrineFeatureMiniBannersBlock,
  VitrineStoresFeedListBlock,
} from "./blocks/vitrine-app-blocks";

import { createClassicOmniBlock } from "./ClassicBlockAdapter";

// Seções dinâmicas do acervo clássico
import { FoodMenuTabsSection } from "@/components/commerce/dynamic-sections/food-menu-tabs";
import { FoodMenuStreamlinedSection } from "@/components/commerce/dynamic-sections/food-menu-streamlined";
import { TableOrderComandaSection } from "@/components/commerce/dynamic-sections/table-order-comanda";
import { TableBookingSection } from "@/components/commerce/dynamic-sections/table-booking-card";
import { ChefSpecialBannerSection } from "@/components/commerce/dynamic-sections/chef-special-banner";
import { RestaurantHoursDeliverySection } from "@/components/commerce/dynamic-sections/restaurant-hours-delivery";

import { ProductGrid } from "@/components/commerce/dynamic-sections/product-grid";
import { ProductRail } from "@/components/commerce/dynamic-sections/product-rail";
import { CuratedHitsRailSection } from "@/components/commerce/dynamic-sections/curated-hits-rail";
import { FlashSaleHero } from "@/components/commerce/dynamic-sections/flash-sale-hero";
import { SplitBanner } from "@/components/commerce/dynamic-sections/split-banner";

import { GalleryGrid } from "@/components/commerce/dynamic-sections/gallery-grid";
import { BeforeAfterSlider } from "@/components/commerce/dynamic-sections/before-after-slider";
import { VideoSection } from "@/components/commerce/dynamic-sections/video-section";
import { StoriesRing } from "@/components/commerce/dynamic-sections/stories-ring";

import { ServicePricingTable } from "@/components/commerce/dynamic-sections/service-pricing-table";
import { BookingCalendar } from "@/components/commerce/dynamic-sections/booking-calendar";
import { SpecialistTeamGridSection } from "@/components/commerce/dynamic-sections/specialist-team-grid";
import { RoutineSteps } from "@/components/commerce/dynamic-sections/routine-steps";

import { TourismQuoteHero } from "@/components/commerce/dynamic-sections/tourism-quote-hero";
import { TourismDestinationsCarouselSection } from "@/components/commerce/dynamic-sections/tourism-destinations-carousel";
import { TourismServicesGrid } from "@/components/commerce/dynamic-sections/tourism-services-grid";
import { DynamicBookingHero } from "@/components/commerce/dynamic-sections/dynamic-booking-hero";
import { CategoryIconGrid } from "@/components/commerce/dynamic-sections/category-icon-grid";
import { DynamicProductCarousel } from "@/components/commerce/dynamic-sections/dynamic-product-carousel";
import { TravelProductDetail } from "@/components/commerce/dynamic-sections/travel-product-detail";
import { CustomerTravelPortal } from "@/components/commerce/dynamic-sections/customer-travel-portal";
import { CarRentalShowcaseRail } from "@/components/tourism/CarRentalOfferCard";

import {
  BiolinkProfileSection,
  BiolinkActionButtonsSection,
  BiolinkPixCardSection,
} from "@/components/commerce/dynamic-sections/biolink-sections";
import { LocationMapCardSection } from "@/components/commerce/dynamic-sections/location-map-card";
import { StoreHours } from "@/components/commerce/dynamic-sections/store-hours";
import { StoreContact } from "@/components/commerce/dynamic-sections/store-contact";
import { TrustBadges } from "@/components/commerce/dynamic-sections/trust-badges";
import { TimelineHistory } from "@/components/commerce/dynamic-sections/timeline-history";

import { CountdownTimer } from "@/components/commerce/dynamic-sections/countdown-timer";
import { AnnouncementBar } from "@/components/commerce/dynamic-sections/announcement-bar";
import { NewsletterCaptureSection } from "@/components/commerce/dynamic-sections/newsletter-capture";
import { CareersHeroBanner } from "@/components/commerce/dynamic-sections/careers-hero-banner";
import { CareersJobGrid } from "@/components/commerce/dynamic-sections/careers-job-grid";
import { CareersJobFilters } from "@/components/commerce/dynamic-sections/careers-job-filters";
import { TravelPackageHero } from "@/components/commerce/dynamic-sections/travel-package-hero";
import { TravelItineraryTimeline } from "@/components/commerce/dynamic-sections/travel-itinerary-timeline";
import { TravelHotelSlider } from "@/components/commerce/dynamic-sections/travel-hotel-slider";
import { SizeGuideTableSection } from "@/components/commerce/dynamic-sections/size-guide-table";

import { PropertyFeaturesGridSection } from "@/components/commerce/dynamic-sections/property-features-grid";
import { StoreProfileHero } from "@/components/commerce/dynamic-sections/store-profile-hero";
import { IngredientSpotlight } from "@/components/commerce/dynamic-sections/ingredient-spotlight";
import { ShopTheLookSection } from "@/components/commerce/dynamic-sections/shop-the-look-hotspots";
import { MosaicBanners } from "@/components/commerce/dynamic-sections/mosaic-banners";
import { CommunityFeed } from "@/components/commerce/dynamic-sections/community-feed";
import { EventRail } from "@/components/commerce/dynamic-sections/event-rail";
import { SocialGrid } from "@/components/commerce/dynamic-sections/social-grid";
import { InfoCards } from "@/components/commerce/dynamic-sections/info-cards";
import { RichText } from "@/components/commerce/dynamic-sections/rich-text";
import { ImageHotspots } from "@/components/commerce/dynamic-sections/image-hotspots";
import { ProductCarousel } from "@/components/commerce/dynamic-sections/product-carousel";
import { TestimonialCarousel } from "@/components/commerce/dynamic-sections/testimonial-carousel";

import { PortalContractsWidget } from "@/components/commerce/dynamic-sections/portal-contracts-widget";
import { PortalAppointmentsWidget } from "@/components/commerce/dynamic-sections/portal-appointments-widget";
import { PortalOrdersRentalsWidget } from "@/components/commerce/dynamic-sections/portal-orders-rentals-widget";
import { PortalCarnesBillsWidget } from "@/components/commerce/dynamic-sections/portal-carnes-bills-widget";
import { ReputationScoreHeader } from "@/components/commerce/dynamic-sections/reputation-score-header";
import { ReputationBadgesStrip } from "@/components/commerce/dynamic-sections/reputation-badges-strip";
import { ReputationTimelineFeed } from "@/components/commerce/dynamic-sections/reputation-timeline-feed";
import { OfficeContractViewer } from "@/components/commerce/dynamic-sections/office-contract-viewer";

import type {
  SiteBuilderBlockDefinition,
  HeroBlockData,
  HeroCarouselBlockData,
  BentoBlockData,
  PricingBlockData,
  MediaGalleryBlockData,
  TestimonialsBlockData,
  ContactFormBlockData,
  FaqBlockData,
  InteractiveCalculatorBlockData,
  InfiniteMarqueeBlockData,
  ComparisonSliderBlockData,
  LeadQuizBlockData,
  SoftwareFeatureShowcaseBlockData,
  PrometheeNewsPortalBlockData,
  PrometheeNewsHeaderBlockData,
  PrometheeNewsNavBlockData,
  PrometheeNewsBreakingBlockData,
  PrometheeNewsFeedBlockData,
  PrometheeNewsAdSlotBlockData,
  PrometheeNewsArticleReaderBlockData,
  PrometheeNewsFooterBlockData,
} from "./types";

/**
 * Matriz explícita de Data Binding (100% dos blocos registrados).
 * `true`: blocos conectados a coleções dinâmicas (catálogo, ofertas, pacotes, feeds, avaliações, eventos, vagas, CMS, portais).
 * `false`: blocos estruturais/identitários ou puramente manuais (ocultam a aba "Dados" no inspetor).
 */
export const BLOCK_DATA_BINDING_MATRIX: Record<string, boolean> = {
  // Portal de Notícias Prométhée
  news_promethee_portal: true,
  news_promethee_header: false,
  news_promethee_nav: false,
  news_promethee_breaking: true,
  news_promethee_feed: true,
  news_promethee_ad_slot: true,
  news_promethee_article_reader: true,
  news_promethee_footer: false,

  // Hero & Apresentação
  hero_minimal_split: false,
  hero_interactive_carousel: false,
  split_banner: false,
  announcement_bar: false,
  countdown_timer: false,
  store_profile_hero: false,
  rich_text: false,
  infinite_marquee_ribbon: false,

  // Gastronomia
  food_menu_streamlined: true,
  food_menu_tabs: true,
  chef_special_banner: false,
  table_order_comanda: false,
  table_booking_card: false,
  restaurant_hours_delivery: false,
  ingredient_spotlight: false,

  // Comércio & Catálogo
  product_grid: true,
  curated_hits_rail: true,
  product_rail: true,
  flash_sale_hero: true,
  size_guide_table: false,
  shop_the_look_hotspots: true,
  image_hotspots: true,
  product_carousel: true,

  // Mídia & Galeria
  media_gallery_mosaic: false,
  gallery_grid: false,
  before_after_slider: false,
  interactive_comparison_slider: false,
  video_section: false,
  stories_ring: true,
  mosaic_banners: true,

  // Serviços, Vagas, Eventos & Portais
  booking_calendar: true,
  service_pricing_table: true,
  specialist_team_grid: true,
  routine_steps: false,
  pricing_three_tiers: false,
  interactive_quote_calculator: false,
  careers_hero_banner: false,
  careers_job_grid: true,
  careers_job_filters: true,
  property_features_grid: false,
  event_rail: true,
  portal_contracts: true,
  portal_appointments: true,
  portal_orders_rentals: true,
  portal_carnes_bills: true,
  office_contract_viewer: false,
  software_feature_tabs: false,

  // Turismo
  dynamic_booking_hero: true,
  category_icon_grid: true,
  dynamic_product_carousel: true,
  travel_product_detail: true,
  customer_travel_portal: true,
  tourism_quote_hero: false,
  tourism_destinations_carousel: true,
  tourism_services_grid: false,
  tourism_car_rental_rail: true,
  travel_package_hero: true,
  travel_itinerary_timeline: false,
  travel_hotel_slider: true,

  // BioLink, Prova Social & Reputação
  biolink_profile_header: false,
  biolink_action_buttons: false,
  biolink_pix_card: false,
  bento_asymmetric_4: false,
  trust_badges: false,
  info_cards: false,
  reputation_badges_strip: false,
  timeline_history: false,
  testimonials_social_proof: true,
  testimonial_carousel: true,
  community_feed: true,
  social_grid: true,
  reputation_score_header: true,
  reputation_timeline_feed: true,

  // FAQ & Contato
  faq_clean_accordion: false,
  contact_form_direct: false,
  interactive_lead_quiz_flow: false,
  landing_hero_immersive: false,
  landing_split_highlight_stack: false,
  landing_wave_dual_cards: false,
  landing_process_timeline: false,
  landing_platform_tabs: false,
  landing_intro_carousel: false,
  landing_checklist_illustration: false,
  landing_conversion_banner: false,
  landing_inline_statement: false,
  landing_alert_modal: false,
  location_map_card: false,
  store_hours: false,
  store_contact: false,
  newsletter_capture: false,

  // Vitrine & App Waesy
  vitrine_metamorphic_banner: true,
  vitrine_buttons_dock: true,
  vitrine_coupon_strip: false,
  vitrine_bento_tetris: true,
  vitrine_vertical_carousel: true,
  vitrine_product_shelf: true,
  vitrine_classifieds_rail: true,
  vitrine_social_stream: true,
  vitrine_ecosystem_rail: true,
  vitrine_lateral_drawer: false,
  vitrine_visual_spotlight_rail: true,
  vitrine_ifood_header: false,
  vitrine_subcategory_pills: true,
  vitrine_recent_stores_rail: true,
  vitrine_feature_mini_banners: true,
  vitrine_stores_feed_list: true,

  // Navegação & CMS
  site_header: false,
  site_footer: false,
  cms_collection_grid: true,
};

const RAW_SITE_BUILDER_BLOCKS: SiteBuilderBlockDefinition[] = [
  // ── 0. PORTAL DE NOTÍCIAS PROMÉTHÉE (EDITORIAL / JORNAL REGIONAL) ──
  {
    id: "news_promethee_portal",
    name: "Portal de Notícias Prométhée",
    category: "media",
    description: "Portal jornalístico completo estilo Prométhée com masthead, filtro por cidades, abas editoriais, carrossel breaking news, feed vertical squircle, publicação cidadã (+) e espaços ADS.",
    capabilities: ["responsive", "cms", "media"],
    component: PrometheeNewsPortalBlock as any,
    defaultProps: {
      mastheadTitle: "Waesy News",
      mastheadSubtitle: "Jornalismo Regional & Curadoria Editorial",
      logoStyle: "promethee_dome",
      logoUrl: "",
      dataSource: "approved_mined_AND_custom",
      showCityFilter: true,
      showSearch: true,
      allowCitizenPosts: true,
      showBreakingCarousel: true,
      breakingSectionTitle: "Plantão & Destaques em Tempo Real",
      showAds: true,
      cities: [
        "Notícias do Vale",
        "São José dos Campos",
        "Taubaté",
        "Jacareí",
        "Pindamonhangaba",
        "Guaratinguetá",
        "Caraguatatuba",
        "Campos do Jordão",
      ],
      categories: [
        "Para você",
        "Urgente",
        "Segurança",
        "Economia",
        "Esportes",
        "Tecnologia",
        "Cultura",
      ],
      articles: [
        {
          id: "prom_art_1",
          title: "Corredor tecnológico de São José dos Campos recebe novo centro de engenharia aeroespacial",
          lead: "Investimento consolida cadeia de fornecedores do Parque Tecnológico e abre vagas de alta qualificação para engenheiros e técnicos no Vale do Paraíba.",
          body: "O Parque Tecnológico de São José dos Campos confirmou a expansão de sua ala de sistemas autônomos e propulsão limpa. Mais de 35 empresas fornecedoras da cadeia aeronáutica já assinaram protocolo de integração.",
          category: "Economia",
          city: "São José dos Campos",
          publishedAgo: "15min",
          readingTime: "4 min",
          author: "Redação Regional",
          imageUrl: "",
          imageAlt: "Centro de engenharia no Parque Tecnológico",
          isBreaking: true,
          likesCount: 42,
          commentsCount: 14,
        },
        {
          id: "prom_art_2",
          title: "Monitoramento inteligente reduz tempo de resposta viária entre Taubaté e Jacareí",
          lead: "Integração de câmeras ópticas com central regional permite desvio preventivo de tráfego pesado e atendimento rápido em horários de pico.",
          body: "O novo protocolo de integração entre os centros de controle operacional das prefeituras do Vale reduziu em 28% o tempo médio de liberação de faixas urbanas e rodoviárias.",
          category: "Segurança",
          city: "Taubaté",
          publishedAgo: "32min",
          readingTime: "3 min",
          author: "Editoria Cidades",
          imageUrl: "",
          imageAlt: "Central de monitoramento viário regional",
          isBreaking: true,
          likesCount: 29,
          commentsCount: 12,
        },
      ],
      adSlots: [
        {
          id: "prom_ad_1",
          format: "banner",
          sponsorName: "Espaço Publicitário Regional · ADS",
          headline: "Posicione sua marca em destaque no feed editorial de maior leitura da região",
          description: "Formatos nativos Prométhée, banners horizontais e patrocínio de editorias por cidade.",
          ctaLabel: "Anunciar no Portal",
          ctaHref: "#anunciar",
          imageUrl: "",
        },
      ],
    } as PrometheeNewsPortalBlockData,
  },
  {
    id: "news_promethee_header",
    name: "Topo Editorial & Filtro GPS",
    category: "media",
    description: "Cabeçalho minimalista com marca editorial, seletor real de cidade via GPS, busca e alerta de plantão.",
    capabilities: ["responsive", "cms"],
    component: PrometheeNewsHeaderBlock as any,
    defaultProps: {
      mastheadTitle: "Waesy News",
      logoStyle: "promethee_dome",
      logoUrl: "",
      showCityFilter: true,
      allCitiesLabel: "Todas as Cidades",
      cities: [
        "Todas as Cidades",
        "São José dos Campos",
        "Taubaté",
        "Jacareí",
        "Pindamonhangaba",
        "Guaratinguetá",
        "Caraguatatuba",
        "Campos do Jordão",
      ],
      showSearch: true,
      showUrgentBell: true,
      actionLabel: "",
      actionHref: "",
    } as PrometheeNewsHeaderBlockData,
  },
  {
    id: "news_promethee_nav",
    name: "Menu de Editorias & Botão +",
    category: "media",
    description: "Régua contínua de editorias com botão + fixo em ícone 44px para envio de pautas e relatos.",
    capabilities: ["responsive", "cms", "form"],
    component: PrometheeNewsNavBlock as any,
    defaultProps: {
      allowCitizenPosts: true,
      showSavedTab: true,
      categories: [
        "Para você",
        "Urgente",
        "Política",
        "Segurança",
        "Economia",
        "Esportes",
        "Tecnologia",
        "Cultura",
      ],
    } as PrometheeNewsNavBlockData,
  },
  {
    id: "news_promethee_breaking",
    name: "Carrossel Plantão Regional",
    category: "media",
    description: "Trilho horizontal de plantão alimentado automaticamente pelas notícias reais aprovadas.",
    capabilities: ["responsive", "cms", "media"],
    component: PrometheeNewsBreakingBlock as any,
    defaultProps: {
      sectionTitle: "Plantão Regional",
      badgeLabel: "BREAKING NEWS",
      maxItems: 6,
      articlePageHref: "",
      articles: [],
    } as PrometheeNewsBreakingBlockData,
  },
  {
    id: "news_promethee_feed",
    name: "Feed de Notícias Reais",
    category: "media",
    description: "Stream editorial estilo Threads/Prométhée com capas fotográficas reais, estúdio PNG e compartilhamento no domínio próprio.",
    capabilities: ["responsive", "cms", "media"],
    component: PrometheeNewsFeedBlock as any,
    defaultProps: {
      sectionTitle: "Destaques",
      layoutMode: "feed_stream",
      dataSource: "approved_mined_AND_custom",
      maxItems: 12,
      readMoreLabel: "Ler mais",
      articlePageHref: "",
      showInFeedAd: true,
      articles: [],
    } as PrometheeNewsFeedBlockData,
  },
  {
    id: "news_promethee_ad_slot",
    name: "Espaço Publicitário ADS",
    category: "media",
    description: "Bloco nativo de publicidade regional com segmentação por cidade e patrocinadores reais.",
    capabilities: ["responsive", "cms"],
    component: PrometheeNewsAdSlotBlock as any,
    defaultProps: {
      format: "banner",
      sponsorName: "Publicidade Regional",
      headline: "Destaque sua marca para leitores da sua cidade",
      description: "Formatos integrados com segmentação geográfica por município.",
      ctaLabel: "Anunciar",
      ctaHref: "/paginas/anuncie",
      imageUrl: "",
      targetCity: "",
    } as PrometheeNewsAdSlotBlockData,
  },
  {
    id: "news_promethee_article_reader",
    name: "Leitor de Reportagem & Comentários",
    category: "media",
    description: "Visualizador minimalista de matéria completa com síntese executiva, estúdio PNG e comentários reais.",
    capabilities: ["responsive", "cms", "media"],
    component: PrometheeNewsArticleReaderBlock as any,
    defaultProps: {
      backLabel: "Voltar",
      backHref: "/paginas/noticias",
      showExecutiveSummary: true,
      showComments: true,
      showInArticleAd: true,
    } as PrometheeNewsArticleReaderBlockData,
  },
  {
    id: "news_promethee_footer",
    name: "Rodapé Editorial do Portal",
    category: "cta_footer",
    description: "Rodapé limpo com links institucionais personalizáveis e assinatura discreta Feito com Waesy.",
    capabilities: ["responsive", "cms"],
    component: PrometheeNewsFooterBlock as any,
    defaultProps: {
      brandName: "Waesy News",
      tagline: "Jornalismo regional independente",
      links: [
        { id: "f1", label: "Início", href: "/paginas/noticias" },
        { id: "f2", label: "Enviar Pauta", href: "/paginas/enviar-pauta" },
        { id: "f3", label: "Anuncie", href: "/paginas/anuncie" },
      ],
      showWaesySignature: true,
    } as PrometheeNewsFooterBlockData,
  },
  // ── 1. APRESENTAÇÃO & HERO ──
  {
    id: "hero_minimal_split",
    name: "Apresentação",
    category: "hero",
    description: "Cabeçalho com título, subtítulo e chamadas para ação.",
    component: HeroMinimalSplit as any,
    defaultProps: {
      badgeText: "ECOSSISTEMA 2027 • DISPONÍVEL AGORA",
      title: "Construa e escale sua presença digital com tecnologia nativa.",
      subtitle: "Unifique seu catálogo físico, vitrine online, PDV e automações de atendimento em uma única plataforma silenciosa e sem fricção.",
      primaryCta: {
        label: "Começar Agora",
        href: "#contato",
      },
      secondaryCta: {
        label: "Ver Demonstração",
        href: "#planos",
      },
      floatingStat: {
        label: "OPERAÇÃO AO VIVO",
        value: "99.98% SLA",
        statusDot: true,
      },
    } as HeroBlockData,
  },

  {
    id: "hero_interactive_carousel",
    name: "Carrossel de Destaques",
    category: "hero",
    description: "Carrossel rotativo multi-slides com indicadores, imagem contextual e chamadas para ação.",
    component: HeroInteractiveCarousel as any,
    defaultProps: {
      autoPlay: true,
      intervalSeconds: 5,
      slides: [
        {
          id: "slide-1",
          badgeText: "NOVIDADE • LANÇAMENTO",
          title: "Experiências visuais dinâmicas com conversão acelerada.",
          subtitle: "Apresente suas principais ofertas, novidades e diferenciais em um slider fluido com controle manual e automático.",
          primaryCta: {
            label: "Explorar Ofertas",
            href: "#destaques",
          },
          secondaryCta: {
            label: "Saiba Mais",
            href: "#sobre",
          },
          highlightTag: "Lançamento",
          floatingStat: {
            label: "CONVERSÃO MÉDIA",
            value: "+42% ROI",
            statusDot: true,
          },
        },
        {
          id: "slide-2",
          badgeText: "TECNOLOGIA NATIVA",
          title: "Performance instantânea em qualquer dispositivo móvel.",
          subtitle: "Carregamento sub-100ms e arquitetura otimizada para o varejo moderno e serviços sob demanda.",
          primaryCta: {
            label: "Ver Catálogo",
            href: "#produtos",
          },
          highlightTag: "Performance",
          floatingStat: {
            label: "VELOCIDADE",
            value: "< 85ms",
            statusDot: true,
          },
        },
      ],
    } as HeroCarouselBlockData,
  },

  createClassicOmniBlock({
    id: "split_banner",
    name: "Banner Editorial Dividido",
    category: "hero",
    description: "Layout editorial com foto de alta resolução e chamada para ação.",
    component: SplitBanner,
    defaultProps: {
      title: "Nova Coleção Exclusiva",
      subtitle: "Peças desenvolvidas com tecidos nobres e acabamento impecável.",
      buttonText: "Explorar Coleção",
      buttonLink: "#produtos",
      imageUrl: "",
      imagePosition: "right",
    },
  }),

  // ── 2. GASTRONOMIA & RESTAURANTES ──
  createClassicOmniBlock({
    id: "food_menu_streamlined",
    name: "Cardápio com Adição Rápida",
    category: "gastronomy",
    description: "Cardápio direto com miniaturas, adição em 1 toque e barra de sacola.",
    component: FoodMenuStreamlinedSection,
    defaultProps: {
      storeName: "Cardápio do Restaurante",
      openingHoursText: "Aberto agora para pedidos e retirada",
      isOpenNow: true,
      categories: ["Todos", "Entradas", "Pratos Principais", "Sobremesas", "Bebidas"],
    },
  }),

  createClassicOmniBlock({
    id: "food_menu_tabs",
    name: "Cardápio Organizado por Abas",
    category: "gastronomy",
    description: "Cardápio navegável com abas superiores de categorias e fotos dos pratos.",
    component: FoodMenuTabsSection,
    defaultProps: {
      title: "Cardápio do Restaurante",
      subtitle: "Ingredientes frescos selecionados diariamente pelo nosso chef.",
    },
  }),

  createClassicOmniBlock({
    id: "chef_special_banner",
    name: "Prato Especial do Chef",
    category: "gastronomy",
    description: "Destaque do prato estrela com lista de ingredientes, tempo e preço.",
    component: ChefSpecialBannerSection,
    defaultProps: {
      title: "Sugestão do Chef",
      dishName: "Prato Especial da Casa",
      description: "Preparado com ingredientes selecionados e técnica autoral exclusiva.",
      priceCents: 8900,
      prepTimeMinutes: 25,
    },
  }),

  createClassicOmniBlock({
    id: "table_order_comanda",
    name: "Comanda & QR Code de Mesa",
    category: "gastronomy",
    description: "Cartão de mesa para autoatendimento no salão com QR Code integrado.",
    component: TableOrderComandaSection,
    defaultProps: {
      tableNumber: "01",
      storeName: "Restaurante & Gastronomia",
      wifiName: "Wi-Fi Clientes",
    },
  }),

  createClassicOmniBlock({
    id: "table_booking_card",
    name: "Reserva de Mesas",
    category: "gastronomy",
    description: "Formulário de reserva de mesa com data, horário e pessoas.",
    component: TableBookingSection,
    defaultProps: {
      title: "Reserve sua Mesa",
      subtitle: "Garanta seu lugar sem filas com confirmação ágil.",
    },
  }),

  createClassicOmniBlock({
    id: "restaurant_hours_delivery",
    name: "Horários de Cozinha & Entrega",
    category: "gastronomy",
    description: "Quadro informativo de expediente da cozinha, taxas e retirada.",
    component: RestaurantHoursDeliverySection,
    defaultProps: {
      title: "Horários de Atendimento e Entrega",
    },
  }),

  // ── 3. CATÁLOGO & PRODUTOS ──
  createClassicOmniBlock({
    id: "product_grid",
    name: "Grade de Produtos do Catálogo",
    category: "commerce",
    description: "Grid responsivo sincronizado com o estoque e produtos da sua loja.",
    component: ProductGrid,
    defaultProps: {
      title: "Produtos em Destaque",
      subtitle: "Confira as últimas novidades disponíveis em nossa vitrine.",
      columns: 4,
    },
  }),

  createClassicOmniBlock({
    id: "curated_hits_rail",
    name: "Trilho Mais Vendidos (Hits)",
    category: "commerce",
    description: "Carrossel com ranking (#1, #2), selos de desconto e compra rápida.",
    component: CuratedHitsRailSection,
    defaultProps: {
      title: "Top Mais Pedidos da Região",
      subtitle: "Os itens favoritos dos nossos clientes com disponibilidade imediata.",
      savingsText: "Confira as condições especiais deste mês.",
    },
  }),

  createClassicOmniBlock({
    id: "product_rail",
    name: "Carrossel de Produtos",
    category: "commerce",
    description: "Trilho deslizante horizontal para navegação tátil por produtos.",
    component: ProductRail,
    defaultProps: {
      title: "Lançamentos e Destaques",
      subtitle: "Navegue pelas novidades selecionadas para você.",
    },
  }),

  createClassicOmniBlock({
    id: "flash_sale_hero",
    name: "Oferta Relâmpago com Cronômetro",
    category: "commerce",
    description: "Faixa de contagem regressiva para queimas de estoque e campanhas.",
    component: FlashSaleHero,
    defaultProps: {
      title: "Oferta Especial por Tempo Limitado",
      subtitle: "Condições exclusivas válidas enquanto durarem os estoques.",
      discountPercentage: "30% OFF",
      couponCode: "ESPECIAL30",
      buttonText: "Aproveitar Oferta",
      targetLink: "#produtos",
      targetDate: "2026-12-31T23:59:59",
    },
  }),

  // ── 4. MÍDIA & GALERIA ──
  {
    id: "media_gallery_mosaic",
    name: "Galeria em Mosaico",
    category: "gallery",
    description: "Mosaico fotográfico responsivo com visualização ampliada.",
    component: MediaGalleryMosaic as any,
    defaultProps: {
      title: "Portfólio & Galeria Visual",
      subtitle: "Conheça de perto a atmosfera, produtos e experiências exclusivas.",
      layout: "mosaic",
      items: [],
    } as MediaGalleryBlockData,
  },

  createClassicOmniBlock({
    id: "gallery_grid",
    name: "Grade de Fotos (Mural)",
    category: "gallery",
    description: "Mural limpo para fotos de produtos, espaço físico e clientes.",
    component: GalleryGrid,
    defaultProps: {
      title: "Nossa Galeria",
      images: [
        { url: "", alt: "Ambiente" },
        { url: "", alt: "Detalhes" },
        { url: "", alt: "Experiência" },
      ],
    },
  }),

  createClassicOmniBlock({
    id: "before_after_slider",
    name: "Comparador Antes & Depois",
    category: "media",
    description: "Controle deslizante interativo para procedimentos, reformas ou estética.",
    component: BeforeAfterSlider,
    defaultProps: {
      title: "Resultados Reais",
      beforeImageUrl: "",
      afterImageUrl: "",
    },
  }),

  createClassicOmniBlock({
    id: "video_section",
    name: "Vídeo em Destaque",
    category: "media",
    description: "Apresentação em vídeo (YouTube, Vimeo ou MP4) com moldura de alta definição.",
    component: VideoSection,
    defaultProps: {
      badge: "VÍDEO",
      title: "Experiência Imersiva",
      subtitle: "Conheça mais sobre nossa proposta e bastidores.",
      video_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    },
  }),

  createClassicOmniBlock({
    id: "stories_ring",
    name: "Destaques Visuais Circulares",
    category: "media",
    description: "Círculos de novidades no topo para stories e novidades curtas.",
    component: StoriesRing,
    defaultProps: {
      stories: [
        { title: "Novidades", image_url: "" },
        { title: "Destaques", image_url: "" },
        { title: "Bastidores", image_url: "" },
      ],
    },
  }),

  // ── 5. SERVIÇOS & AGENDAMENTOS ──
  createClassicOmniBlock({
    id: "booking_calendar",
    name: "Agendamento Online",
    category: "services",
    description: "Calendário interativo para seleção de serviços, data e horários disponíveis.",
    component: BookingCalendar,
    defaultProps: {
      title: "Agende Seu Horário",
      subtitle: "Escolha o serviço desejado e reserve em poucos segundos.",
    },
  }),

  createClassicOmniBlock({
    id: "service_pricing_table",
    name: "Tabela de Procedimentos & Serviços",
    category: "services",
    description: "Tabela comparativa com valores, duração e detalhes dos procedimentos.",
    component: ServicePricingTable,
    defaultProps: {
      title: "Tabela de Procedimentos e Serviços",
      subtitle: "Atendimento especializado com tecnologia de ponta.",
    },
  }),

  createClassicOmniBlock({
    id: "specialist_team_grid",
    name: "Equipe & Especialistas",
    category: "services",
    description: "Apresentação de profissionais, registros técnicos e especialidades.",
    component: SpecialistTeamGridSection,
    defaultProps: {
      title: "Corpo Clínico e Especialistas",
      subtitle: "Profissionais certificados com vasta experiência técnica.",
    },
  }),

  createClassicOmniBlock({
    id: "routine_steps",
    name: "Passo a Passo / Como Funciona",
    category: "services",
    description: "Guia em 3 etapas sequenciais explicando o fluxo de atendimento.",
    component: RoutineSteps,
    defaultProps: {
      title: "Como Funciona o Atendimento",
      steps: [
        { step: "1", title: "Escolha o Serviço", description: "Selecione o plano ou procedimento adequado." },
        { step: "2", title: "Confirme a Data", description: "Escolha o melhor dia e horário na agenda." },
        { step: "3", title: "Atendimento VIP", description: "Compareça ou receba a equipe no local agendado." },
      ],
    },
  }),

  // ── 6. TURISMO & VIAGENS ──
  createClassicOmniBlock({
    id: "dynamic_booking_hero",
    name: "Motor de Busca & Reserva de Viagens",
    category: "tourism",
    description: "Hero com abas (Pacotes, Hospedagens, Voos, Carros), busca de origem/destino e micro-cards de benefícios.",
    component: DynamicBookingHero,
    defaultProps: {
      headline: "Encontre sua próxima viagem dos sonhos",
      subheadline: "Pacotes completos com passagens aéreas, hospedagem e passeios exclusivos.",
      badgeText: "Tarifas Especiais 2026/2027",
      defaultTab: "packages",
      destinationsList: ["Gramado & Canela", "Maceió All Inclusive", "Porto Seguro", "Mendoza & Vinhedos", "Cancún", "Cruzeiro Costa"],
    },
  }),

  createClassicOmniBlock({
    id: "category_icon_grid",
    name: "Bento Grid de Serviços de Viagem",
    category: "tourism",
    description: "Grade de botões em pílula/card para atalhos rápidos com badges promocionais estilo aplicativo nativo.",
    component: CategoryIconGrid,
    defaultProps: {
      title: "Explore por Categoria",
      subtitle: "Serviços e comodidades sob medida para a sua jornada",
      columns: 6,
    },
  }),

  createClassicOmniBlock({
    id: "dynamic_product_carousel",
    name: "Carrossel de Pacotes Imperdíveis",
    category: "tourism",
    description: "Carrossel snap scroll com cards verticais, badge de economia real, datas e parcelamento destacado.",
    component: DynamicProductCarousel,
    defaultProps: {
      title: "Pacotes Imperdíveis em Destaque",
      subtitle: "Os destinos mais desejados com os melhores preços e condições de pagamento.",
      filterCategory: "Pacotes",
    },
  }),

  createClassicOmniBlock({
    id: "travel_product_detail",
    name: "Página de Detalhes do Pacote/Hotel (70/30)",
    category: "tourism",
    description: "Galeria Masonry, sumário de comodidades e barra lateral fixa (Sticky Sidebar) com cálculo e reserva.",
    component: TravelProductDetail,
    defaultProps: {
      title: "Resort All Inclusive & Praia Privativa",
      location: "Porto de Galinhas, PE",
    },
  }),

  createClassicOmniBlock({
    id: "customer_travel_portal",
    name: "Portal do Viajante",
    category: "tourism",
    description: "Reservas ativas, bilhetes, vouchers e suporte.",
    component: CustomerTravelPortal,
    defaultProps: {
      title: "Viagens",
      subtitle: "Reservas confirmadas, vouchers e embarques.",
    },
  }),

  createClassicOmniBlock({
    id: "tourism_quote_hero",
    name: "Cotação de Viagens",
    category: "tourism",
    description: "Solicitação de cotação direta para atendimento.",
    component: TourismQuoteHero,
    defaultProps: {
      title: "Solicitar Cotação de Viagem",
      subtitle: "Roteiros exclusivos, passagens aéreas e pacotes completos com assessoria especializada.",
      badge: "Agência Especializada em Turismo",
      bgImageUrl: "",
      destinationPresets: ["Gramado & Canela", "Nordeste All Inclusive", "Mendoza & Vinhos", "Cruzeiro Costa"],
    },
  }),

  createClassicOmniBlock({
    id: "tourism_destinations_carousel",
    name: "Carrossel de Destinos",
    category: "tourism",
    description: "Cards visuais de pacotes de viagem com fotos e valores a partir de.",
    component: TourismDestinationsCarouselSection,
    defaultProps: {
      title: "Destinos em Destaque",
      subtitle: "Pacotes completos com voos, hospedagem e assessoria personalizada.",
    },
  }),

  createClassicOmniBlock({
    id: "tourism_services_grid",
    name: "Especialidades de Turismo",
    category: "tourism",
    description: "Grade com os principais serviços da agência (passagens, hotéis, cruzeiros).",
    component: TourismServicesGrid,
    defaultProps: {
      title: "Nossas Especialidades em Viagens",
      subtitle: "Assessoria completa para você viajar com tranquilidade e conforto.",
    },
  }),

  createClassicOmniBlock({
    id: "tourism_car_rental_rail",
    name: "Aluguel de Carros 3 Dias (InfoTravel / Wooba)",
    category: "tourism",
    description: "Trilho de locação de veículos padrão Decolar com cálculo dinâmico de 3 dias, KM livre, proteção inclusa e pagamento na retirada.",
    component: CarRentalShowcaseRail as any,
    defaultProps: {
      title: "Precisa de um carro?",
      subtitle: "Tarifas especiais para 3 dias com quilometragem livre e cancelamento flexível",
      rentalDays: 3,
      audience: "b2c",
    },
  }),

  // ── 7. BIOLINK & SOCIAL ──
  createClassicOmniBlock({
    id: "biolink_profile_header",
    name: "Perfil BioLink com Verificação",
    category: "biolink",
    description: "Avatar configurável (redondo, squircle ou quadrado), capa, @handle, verificação, bio e ícones sociais.",
    component: BiolinkProfileSection,
    supportsDataBinding: false,
    defaultProps: {
      name: "Sua Marca & Co.",
      handle: "@suamarca",
      bio: "Presença oficial, novidades e canais de contato direto.",
      isVerified: true,
      avatarUrl: "",
      avatarShape: "circle",
      avatarObjectFit: "cover",
      coverUrl: "",
      socialLinks: {
        instagram: "",
        whatsapp: "",
        tiktok: "",
        youtube: "",
        website: "",
      },
    },
  }),

  createClassicOmniBlock({
    id: "biolink_action_buttons",
    name: "Botões de Links em Pílula",
    category: "biolink",
    description: "Lista de botões táteis personalizáveis com ícone, subtítulo, mídia de fundo e bordas.",
    component: BiolinkActionButtonsSection,
    supportsDataBinding: false,
    defaultProps: {
      links: [
        {
          id: "l1",
          title: "Falar no WhatsApp",
          subtitle: "Atendimento rápido",
          url: "#contato",
          actionType: "whatsapp",
          icon: "whatsapp",
          buttonStyle: "solid",
          borderRadius: "pill",
          isHighlight: true,
        },
        {
          id: "l2",
          title: "Acessar Loja Online",
          subtitle: "Produtos e novidades",
          url: "/catalogo",
          actionType: "catalog",
          icon: "catalog",
          buttonStyle: "outline",
          borderRadius: "squircle",
        },
        {
          id: "l3",
          title: "Localização & Endereço",
          subtitle: "Como chegar",
          url: "#mapa",
          actionType: "url",
          icon: "location",
          buttonStyle: "outline",
          borderRadius: "squircle",
        },
      ],
    },
  }),

  createClassicOmniBlock({
    id: "biolink_pix_card",
    name: "Chave Pix com Copiar em 1 Clique",
    category: "biolink",
    description: "Card seguro com chave Pix para pagamentos instantâneos sem atrito.",
    component: BiolinkPixCardSection,
    supportsDataBinding: false,
    defaultProps: {
      pixKey: "contato@suamarca.com.br",
      pixKeyType: "Chave E-mail",
      beneficiaryName: "Sua Loja Oficial LTDA",
      bankName: "Waesy Pay",
    },
  }),

  // ── 8. LAYOUT & DIFERENCIAIS ──
  {
    id: "bento_asymmetric_4",
    name: "Grade de Destaques Bento",
    category: "bento",
    description: "Grade modular assimétrica com métricas e diferenciais.",
    component: BentoAsymmetricGrid as any,
    defaultProps: {
      sectionTitle: "Tudo o que seu negócio precisa para crescer",
      sectionSubtitle: "Uma plataforma completa para vender, atender e fidelizar clientes todos os dias com máxima velocidade.",
      cells: [
        {
          id: "cell-1",
          tag: "VELOCIDADE NATIVA",
          title: "Tempo de resposta instantâneo",
          description: "Navegação sem recarregamento de página e carregamento sub-100ms em redes móveis.",
          statNumber: "< 85ms",
          statLabel: "Latência Média",
          colSpan: 2,
        },
        {
          id: "cell-2",
          tag: "OMNICHANNEL",
          title: "Vendas integradas no balcão e online",
          description: "Estoque sincronizado em tempo real entre o PDV físico e o site.",
          colSpan: 1,
        },
        {
          id: "cell-3",
          tag: "SEGURANÇA",
          title: "Conformidade LGPD & Criptografia",
          description: "Pagamentos protegidos e dados criptografados de ponta a ponta.",
          colSpan: 1,
        },
        {
          id: "cell-4",
          tag: "AUTOMATIZAÇÃO",
          title: "Gatilhos inteligentes e mensagens",
          description: "Notificações automáticas de status de pedido e agendamentos via WhatsApp.",
          colSpan: 2,
        },
      ],
    } as BentoBlockData,
  },

  createClassicOmniBlock({
    id: "trust_badges",
    name: "Faixa de Selos, Logos & Parceiros",
    category: "social_proof",
    description: "Upload de logos, selos, parceiros e certificados com link, recorte, borda, monocromático e selos auditados opcionais.",
    component: TrustBadges,
    supportsDataBinding: false,
    defaultProps: {
      title: "Selos, Certificações & Parceiros",
      subtitle: "Credenciais oficiais, marcas atendidas e garantias reais da operação.",
      layout: "grid",
      desktopColumns: 4,
      showVerifiedCnpj: false,
      showVerifiedWaesy: false,
      badges: [
        {
          id: "tb-1",
          icon: "truck",
          imageUrl: "",
          alt: "Entrega Expressa",
          href: "",
          title: "Entrega Expressa",
          description: "Rastreio em tempo real",
        },
        {
          id: "tb-2",
          icon: "shield",
          imageUrl: "",
          alt: "Pagamento Protegido",
          href: "",
          title: "Pagamento Protegido",
          description: "Criptografia de ponta a ponta",
        },
        {
          id: "tb-3",
          icon: "return",
          imageUrl: "",
          alt: "Troca Facilitada",
          href: "",
          title: "Troca Facilitada",
          description: "Sem burocracia",
        },
      ],
    },
  }),

  createClassicOmniBlock({
    id: "timeline_history",
    name: "Linha do Tempo & Trajetória",
    category: "social_proof",
    description: "Histórico cronológico de marcos importantes ou fundação da empresa.",
    component: TimelineHistory,
    defaultProps: {
      title: "Nossa Trajetória",
      subtitle: "Construindo relações de confiança e excelência ao longo dos anos.",
      events: [
        { year: "2020", title: "Fundação", description: "Início das atividades com foco em atendimento próximo." },
        { year: "2023", title: "Expansão", description: "Inauguração da nova sede e ampliação do catálogo." },
        { year: "2026", title: "Presença Digital", description: "Plataforma nativa e integração total com nossos clientes." },
      ],
    },
  }),

  // ── 9. PLANOS & PREÇOS ──
  {
    id: "pricing_three_tiers",
    name: "Planos & Preços",
    category: "pricing",
    description: "Tabela comparativa de preços com períodos mensal e anual.",
    component: PricingTablesClean as any,
    defaultProps: {
      title: "Planos simples e transparentes para cada estágio",
      subtitle: "Sem taxas ocultas. Cancele ou alterne de plano a qualquer momento diretamente no painel.",
      tiers: [
        {
          id: "starter",
          name: "Iniciante",
          priceMonthlyCents: 4900,
          priceAnnualCents: 3900,
          description: "Ideal para profissionais autônomos e pequenos comércios locais.",
          features: ["1 Loja / Vitrine Ativa", "Até 100 Produtos no Catálogo", "PDV Integrado Básico", "Suporte via WhatsApp"],
          ctaLabel: "Começar com Iniciante",
        },
        {
          id: "pro",
          name: "Profissional",
          badge: "Recomendado",
          priceMonthlyCents: 12900,
          priceAnnualCents: 9900,
          isPopular: true,
          description: "Para empresas que demandam omnichannel, controle de caixa e múltiplos atendentes.",
          features: ["Tudo do plano Iniciante", "Produtos Ilimitados", "PDV Fiscal & Controle de Caixa", "Gestão de Entregadores & Motolink", "Integração Bancária PIX Direta"],
          ctaLabel: "Garantir Plano Pro",
        },
        {
          id: "scale",
          name: "Escala & Franquia",
          priceMonthlyCents: 29900,
          priceAnnualCents: 24900,
          description: "Estruturas multi-lojas, cooperativas e grandes redes comerciais.",
          features: ["Tudo do plano Pro", "Multi-Tenancy Avançado", "Acesso à API & Webhooks Exclusivos", "Gerente de Contas Dedicado", "Relatórios Financeiros Avançados"],
          ctaLabel: "Falar com Consultor",
        },
      ],
    } as PricingBlockData,
  },

  {
    id: "interactive_quote_calculator",
    name: "Calculadora de Cotação Interativa",
    category: "pricing",
    description: "Simulador de valores em tempo real com controle de quantidades, opcionais e envio para WhatsApp/CRM.",
    component: InteractiveQuoteCalculator as any,
    defaultProps: {
      title: "Simule e Solicite sua Cotação",
      subtitle: "Ajuste os parâmetros abaixo para calcular uma estimativa instantânea.",
      basePriceCents: 15000,
      unitLabel: "Pessoa",
      unitPluralLabel: "Pessoas",
      minUnits: 1,
      maxUnits: 30,
      defaultUnits: 4,
      unitPriceCents: 4500,
      options: [
        {
          id: "opt-1",
          label: "Assessoria VIP Dedicada",
          description: "Atendimento prioritário com especialista exclusivo.",
          priceCents: 12000,
          isDefault: true,
        },
        {
          id: "opt-2",
          label: "Seguro Garantia Estendido",
          description: "Cobertura completa contra imprevistos ou cancelamento.",
          priceCents: 8500,
          isDefault: false,
        },
      ],
      whatsappNumber: "5511999998888",
      submitButtonText: "Solicitar Proposta Oficial",
      successMessage: "Cotação registrada com sucesso! Entraremos em contato.",
      disclaimer: "Estimativa inicial em tempo real. Valores finais sujeitos à confirmação de disponibilidade.",
    } as InteractiveCalculatorBlockData,
  },

  // ── 10. DEPOIMENTOS & AVALIAÇÕES ──
  {
    id: "testimonials_social_proof",
    name: "Depoimentos & Avaliações",
    category: "social_proof",
    description: "Avaliações com fotos, notas e comentários em Grade, Carrossel, Mosaico ou Lista (manual ou conectado a avaliações reais).",
    supportsDataBinding: true,
    component: TestimonialsSocialProof as any,
    defaultProps: {
      title: "O Que Nossos Clientes Dizem",
      subtitle: "Histórias reais de quem confia em nossa excelência de atendimento.",
      layout: "grid",
      testimonials: [
        {
          id: "t-1",
          name: "Carolina Mendes",
          role: "Mendes & Associados",
          avatarUrl: "",
          rating: 5,
          comment: "A plataforma transformou nossa presença digital. O site transmite sobriedade e segurança, e a captação de novos clientes aumentou significativamente.",
          verified: true,
        },
        {
          id: "t-2",
          name: "Rodrigo Silveira",
          role: "NeoLog",
          avatarUrl: "",
          rating: 5,
          comment: "A velocidade e o design limpo superaram qualquer ferramenta que usamos antes. Sem poluição visual, direto ao ponto.",
          verified: true,
        },
        {
          id: "t-3",
          name: "Mariana Vasconcelos",
          role: "Viva Turismo",
          avatarUrl: "",
          rating: 5,
          comment: "Nossas lâminas de roteiros ficaram impecáveis. Os viajantes elogiam a clareza e facilidade de fechar contratos diretamente pelo celular.",
          verified: true,
        },
      ],
    } as TestimonialsBlockData,
  },

  // ── 11. CONTATO & LOCALIZAÇÃO ──
  {
    id: "contact_form_direct",
    name: "Formulário de Contato",
    category: "contact",
    description: "Formulário direto para captação de mensagens com envio para WhatsApp.",
    component: ContactFormDirect as any,
    defaultProps: {
      title: "Solicite um Orçamento ou Tire Dúvidas",
      subtitle: "Preencha o formulário abaixo e nossa equipe responderá em menos de 15 minutos.",
      submitButtonText: "Enviar Mensagem",
      whatsappNumber: "5511999998888",
      showPhoneField: true,
      showMessageField: true,
      successMessage: "Recebemos sua mensagem! Entraremos em contato imediatamente.",
    } as ContactFormBlockData,
  },

  createClassicOmniBlock({
    id: "location_map_card",
    name: "Endereço & Mapa de Localização",
    category: "contact",
    description: "Endereço físico, mapa e rota de acesso para estabelecimentos locais.",
    component: LocationMapCardSection,
    defaultProps: {
      title: "Venha nos Visitar",
      address: "Av. Brasil, 1420 - Centro",
      cityState: "São Miguel do Oeste - SC",
    },
  }),

  createClassicOmniBlock({
    id: "store_hours",
    name: "Quadro de Horários de Funcionamento",
    category: "contact",
    description: "Horários diários com indicador de aberto/fechado em tempo real.",
    component: StoreHours,
    defaultProps: {
      title: "Horários de Funcionamento",
    },
  }),

  createClassicOmniBlock({
    id: "store_contact",
    name: "Canais Oficiais de Contato",
    category: "contact",
    description: "Cards de WhatsApp, e-mail, telefone e redes sociais oficiais.",
    component: StoreContact,
    defaultProps: {
      title: "Canais de Atendimento",
    },
  }),

  createClassicOmniBlock({
    id: "announcement_bar",
    name: "Barra Superior de Aviso",
    category: "hero",
    description: "Faixa de topo compacta com mensagem promocional ou comunicado de urgência.",
    component: AnnouncementBar,
    defaultProps: {
      text: "Frete grátis em compras acima de R$ 150 para toda a região!",
      link: "/produtos",
      bg_color: "var(--primary)",
      text_color: "var(--primary-foreground)",
    },
  }),

  createClassicOmniBlock({
    id: "countdown_timer",
    name: "Contador Regressivo de Urgência",
    category: "hero",
    description: "Cronômetro regressivo com dias, horas e minutos para ofertas limitadas.",
    component: CountdownTimer,
    defaultProps: {
      title: "Condição Especial por Tempo Limitado",
      target_date: new Date(Date.now() + 86400000 * 3).toISOString(),
      expired_message: "Promoção encerrada",
    },
  }),

  createClassicOmniBlock({
    id: "newsletter_capture",
    name: "Captura de Contatos & Novidades",
    category: "contact",
    description: "Formulário de captação de e-mail ou WhatsApp para campanhas e ofertas.",
    component: NewsletterCaptureSection,
    defaultProps: {
      title: "Receba Novidades e Ofertas",
      subtitle: "Cadastre seu e-mail ou WhatsApp para receber lançamentos e condições exclusivas.",
      placeholder: "Digite seu e-mail ou WhatsApp",
      buttonLabel: "Cadastrar",
    },
  }),

  createClassicOmniBlock({
    id: "careers_hero_banner",
    name: "Trabalhe Conosco (Apresentação)",
    category: "services",
    description: "Apresentação da cultura, benefícios e proposta de valor para candidatos.",
    component: CareersHeroBanner,
    defaultProps: {
      title: "Faça Parte da Nossa Equipe",
      subtitle: "Construímos soluções com autonomia, impacto real e valorização contínua.",
      company_name: "Waesy",
    },
  }),

  createClassicOmniBlock({
    id: "careers_job_grid",
    name: "Quadro de Vagas Abertas",
    category: "services",
    description: "Mural com listagem de oportunidades, modelo de trabalho e formulário de inscrição.",
    component: CareersJobGrid,
    defaultProps: {
      title: "Vagas Abertas",
      subtitle: "Confira as oportunidades ativas e candidate-se diretamente.",
      emptyTitle: "Nenhuma vaga aberta no momento",
      jobs: [],
    },
  }),

  createClassicOmniBlock({
    id: "travel_package_hero",
    name: "Pacote de Viagem em Destaque",
    category: "tourism",
    description: "Hero imersivo com destino, hotel, parcelamento e botão direto de reserva.",
    component: TravelPackageHero,
    defaultProps: {
      title: "Fim de Semana nas Termas",
      destination: "Piratuba - SC",
      durationText: "3 Dias / 2 Noites",
      priceCents: 89000,
      installmentsCount: 10,
    },
  }),

  createClassicOmniBlock({
    id: "travel_itinerary_timeline",
    name: "Roteiro Dia a Dia de Roteiros",
    category: "tourism",
    description: "Cronograma sanfonado detalhando passeios, paradas e horários diários.",
    component: TravelItineraryTimeline,
    defaultProps: {
      title: "Programação Completa",
      subtitle: "Confira o roteiro programado para cada dia da viagem.",
      days: [
        { day: 1, title: "Chegada e Check-in", description: "Recepção no hotel e noite livre no centro gastronômico." },
        { day: 2, title: "Passeio pelas Termas e Piscinas", description: "Acesso completo ao parque aquático e almoço típico." },
        { day: 3, title: "Retorno", description: "Café da manhã colonial e viagem de volta." },
      ],
    },
  }),

  createClassicOmniBlock({
    id: "travel_hotel_slider",
    name: "Trilho de Hospedagens Parceiras",
    category: "tourism",
    description: "Carrossel de hotéis conveniados com fotos, estrelas e diárias negociadas.",
    component: TravelHotelSlider,
    defaultProps: {
      title: "Hotéis e Pousadas Selecionados",
      subtitle: "Hospedagens avaliadas com condições exclusivas.",
    },
  }),

  createClassicOmniBlock({
    id: "size_guide_table",
    name: "Tabela de Medidas & Caimento",
    category: "commerce",
    description: "Guia técnico de tamanhos e proporções em centímetros para moda e calçados.",
    component: SizeGuideTableSection,
    defaultProps: {
      title: "Tabela de Medidas",
      subtitle: "Encontre o tamanho correto para o caimento ideal da sua peça.",
    },
  }),

  createClassicOmniBlock({
    id: "property_features_grid",
    name: "Ficha Técnica de Imóvel & Atributos",
    category: "services",
    description: "Especificações detalhadas de quartos, área, IPTU, condomínio e comodidades.",
    component: PropertyFeaturesGridSection,
    defaultProps: {
      title: "Ficha Técnica do Imóvel",
      subtitle: "Todos os detalhes estruturais e diferenciais de acabamento.",
    },
  }),

  createClassicOmniBlock({
    id: "store_profile_hero",
    name: "Perfil Monumental do Estabelecimento",
    category: "hero",
    description: "Capa, logotipo, bio e status ao vivo da loja ou prestador.",
    component: StoreProfileHero,
    defaultProps: {
      show_description: true,
      show_logo: true,
      show_cover: true,
      layout: "centered",
    },
  }),

  createClassicOmniBlock({
    id: "ingredient_spotlight",
    name: "Destaque de Ingredientes & Pureza",
    category: "gastronomy",
    description: "Cards explicativos destacando matéria-prima, pureza e diferenciais.",
    component: IngredientSpotlight,
    defaultProps: {
      title: "Matéria-Prima Selecionada",
      subtitle: "Fórmulas puras e insumos rigorosamente selecionados.",
      items: [
        { title: "Origem Controlada", benefit: "100% Rastreável", description: "Insumos certificados direto de produtores regionais." },
        { title: "Sem Conservantes Artificiais", benefit: "Natural & Puro", description: "Processamento artesanal preservando frescor e sabor." },
      ],
    },
  }),

  createClassicOmniBlock({
    id: "shop_the_look_hotspots",
    name: "Composição Visual (Shop the Look)",
    category: "commerce",
    description: "Foto editorial com marcadores interativos para compra direta das peças.",
    component: ShopTheLookSection,
    defaultProps: {
      title: "Look Completo",
      subtitle: "Toque nos pontos da composição para comprar os itens individuais.",
      lookImageUrl: "",
      hotspots: [],
    },
  }),

  createClassicOmniBlock({
    id: "mosaic_banners",
    name: "Mosaico Editorial de Banners",
    category: "gallery",
    description: "Grade de até 3 banners temáticos com proporção adaptável e links.",
    component: MosaicBanners,
    defaultProps: {
      banners: [
        { title: "Coleção Nova", link: "/produtos", image_url: "" },
        { title: "Mais Vendidos", link: "/produtos", image_url: "" },
      ],
    },
  }),

  createClassicOmniBlock({
    id: "community_feed",
    name: "Mural Social & Classificados",
    category: "biolink",
    description: "Feed comunitário com publicações, classificados e avisos da comunidade.",
    component: CommunityFeed,
    defaultProps: {
      title: "Comunidade ao Vivo",
      layout: "grid",
    },
  }),

  createClassicOmniBlock({
    id: "event_rail",
    name: "Trilho de Eventos & Agendamentos",
    category: "services",
    description: "Trilho de ingressos e eventos da cidade com data e local.",
    component: EventRail,
    defaultProps: {
      title: "Próximos Eventos & Shows",
      subtitle: "Garanta seu ingresso antecipado para as atrações confirmadas.",
      layout: "carousel",
    },
  }),

  createClassicOmniBlock({
    id: "social_grid",
    name: "Feed Social em Mosaico",
    category: "biolink",
    description: "Grade com fotos do feed do Instagram e link para o perfil oficial.",
    component: SocialGrid,
    defaultProps: {
      title: "Siga no Instagram",
      username: "waesy",
      posts: [],
    },
  }),

  createClassicOmniBlock({
    id: "info_cards",
    name: "Diferenciais & Garantias",
    category: "biolink",
    description: "Faixa de vantagens com ícones: entrega, garantia, segurança e suporte.",
    component: InfoCards,
    defaultProps: {
      cards: [
        { icon: "truck", title: "Entrega Rápida", description: "Despacho no mesmo dia para pedidos locais." },
        { icon: "shield", title: "Compra Segura", description: "Pagamento 100% protegido com garantia de entrega." },
        { icon: "rotate-ccw", title: "Troca Sem Burocracia", description: "Até 7 dias para devolução gratuita." },
      ],
    },
  }),

  createClassicOmniBlock({
    id: "rich_text",
    name: "Texto Editorial Formatado",
    category: "hero",
    description: "Bloco de conteúdo textual livre com suporte a markdown, títulos e alinhamentos.",
    component: RichText,
    defaultProps: {
      title: "Nossa Filosofia de Trabalho",
      content: "Acreditamos que a simplicidade operacional e a excelência no atendimento são os pilares indispensáveis para construir relações de longo prazo com nossos clientes e parceiros.",
      align: "center",
      max_width: "lg",
    },
  }),

  createClassicOmniBlock({
    id: "image_hotspots",
    name: "Pontos Marcados em Imagem",
    category: "commerce",
    description: "Imagem ampliada com marcadores interativos apontando para produtos e detalhes.",
    component: ImageHotspots,
    defaultProps: {
      title: "Explore os Detalhes",
      subtitle: "Toque nos pontos da foto para ver as especificações.",
      image_url: "",
      hotspots: [],
    },
  }),

  createClassicOmniBlock({
    id: "product_carousel",
    name: "Carrossel de Produtos em Destaque",
    category: "commerce",
    description: "Slider dinâmico de produtos com rolagem suave e navegação por setas.",
    component: ProductCarousel,
    defaultProps: {
      title: "Destaques do Catálogo",
      subtitle: "Os itens mais procurados e bem avaliados da semana.",
      itemsPerRowDesktop: "4",
      itemsPerRowMobile: "2",
      freeScroll: true,
    },
  }),

  createClassicOmniBlock({
    id: "testimonial_carousel",
    name: "Carrossel de Avaliações",
    category: "biolink",
    description: "Carrossel deslizante de depoimentos de clientes verificados com estrelas.",
    component: TestimonialCarousel,
    defaultProps: {
      title: "O que Nossos Clientes Dizem",
      subtitle: "Avaliações reais e espontâneas de quem já comprou.",
      testimonials: [
        { name: "Mariana Costa", text: "Excelente atendimento e os produtos superaram minhas expectativas!", rating: 5 },
        { name: "Rodrigo Almeida", text: "Entrega super rápida e embalagem perfeita. Comprarei novamente.", rating: 5 },
      ],
    },
  }),

  createClassicOmniBlock({
    id: "portal_contracts",
    name: "Central de Contratos do Cliente",
    category: "services",
    description: "Painel do cliente para visualização e assinatura digital com certificado.",
    component: PortalContractsWidget,
    defaultProps: {
      title: "Meus Contratos e Propostas",
      subtitle: "Consulte termos de adesão e assine documentos pendentes.",
    },
  }),

  createClassicOmniBlock({
    id: "portal_appointments",
    name: "Agendamentos",
    category: "services",
    description: "Horários agendados, profissional e local.",
    component: PortalAppointmentsWidget,
    defaultProps: {
      title: "Agendamentos",
      subtitle: "Horários e atendimentos confirmados.",
    },
  }),

  createClassicOmniBlock({
    id: "portal_orders_rentals",
    name: "Compras e Locações",
    category: "services",
    description: "Pedidos entregues e prazos de locação.",
    component: PortalOrdersRentalsWidget,
    defaultProps: {
      title: "Compras e Locações",
      subtitle: "Status de expedição e prazos ativos.",
    },
  }),

  createClassicOmniBlock({
    id: "portal_carnes_bills",
    name: "Carnê de Pagamentos & Boletos",
    category: "services",
    description: "Controle de parcelas com linha digitável, chave Pix e recibos de quitação.",
    component: PortalCarnesBillsWidget,
    defaultProps: {
      title: "Carnê de Mensalidades",
      subtitle: "Acesse as parcelas abertas e pague via Pix instantâneo.",
    },
  }),

  createClassicOmniBlock({
    id: "reputation_score_header",
    name: "Placar Oficial de Reputação",
    category: "biolink",
    description: "Nota de reputação auditada com índice de solução e botão para ocorrências.",
    component: ReputationScoreHeader,
    defaultProps: {
      company_name: "Empresa Auditada",
      reputation_score: 9.4,
      reputation_badge: "Excelente",
      total_complaints: 18,
      resolved_percentage: 98.2,
    },
  }),

  createClassicOmniBlock({
    id: "reputation_badges_strip",
    name: "Faixa de Selos e Certificações",
    category: "biolink",
    description: "Certificações auditadas, logos de parceiros e credenciais verificáveis.",
    component: ReputationBadgesStrip,
    supportsDataBinding: false,
    defaultProps: {
      title: "Selos & Certificações",
      subtitle: "Credenciais oficiais, parceiros e certificações da empresa.",
      layout: "grid",
      desktopColumns: 4,
      showVerifiedCnpj: false,
      showVerifiedWaesy: false,
      badges: [],
    },
  }),

  createClassicOmniBlock({
    id: "reputation_timeline_feed",
    name: "Mural Transparente de Ocorrências",
    category: "biolink",
    description: "Linha do tempo pública com atendimentos concluídos e respostas da empresa.",
    component: ReputationTimelineFeed,
    defaultProps: {
      title: "Manifestações públicas",
      subtitle: "Registros conectados ao perfil; ausência de itens não significa ausência de manifestações.",
      emptyMessage: "Nenhum registro de reclamação foi conectado a este bloco.",
      complaints: [],
    },
  }),

  createClassicOmniBlock({
    id: "office_contract_viewer",
    name: "Assinador Jurídico com Canvas",
    category: "services",
    description: "Visualizador de contrato completo com bloco de assinatura manuscrita em tela.",
    component: OfficeContractViewer,
    defaultProps: {
      title: "Contrato de Prestação de Serviços",
      documentNumber: "CTR-2027-001",
    },
  }),

  createClassicOmniBlock({
    id: "careers_job_filters",
    name: "Barra de Filtro de Vagas",
    category: "services",
    description: "Busca de oportunidades por setor e palavras-chave.",
    component: CareersJobFilters,
    defaultProps: {
      searchPlaceholder: "Buscar vaga por cargo ou palavra-chave...",
      departments: [
        "Todos os Setores",
        "Comercial & Vendas",
        "Engenharia & Produto",
        "Operações & Logística",
        "Atendimento & Suporte",
        "Financeiro & RH",
      ],
    },
  }),

  // ── 12. DÚVIDAS & FAQ ──
  {
    id: "faq_clean_accordion",
    name: "Dúvidas Frequentes",
    category: "faq",
    description: "Perguntas frequentes em formato sanfona interativo sem ruído visual.",
    component: FaqCleanAccordion as any,
    defaultProps: {
      title: "Perguntas Frequentes",
      subtitle: "Encontre respostas rápidas para as dúvidas mais comuns sobre nossos serviços.",
      items: [
        {
          id: "faq-1",
          question: "Como funciona a contratação e entrega dos serviços?",
          answer: "Todo o processo ocorre de forma digital e transparente. Após o primeiro contato ou contratação do plano, alinhamos os detalhes específicos e você acompanha o andamento em tempo real diretamente pelo portal.",
        },
        {
          id: "faq-2",
          question: "Quais são as formas de pagamento aceitas?",
          answer: "Aceitamos Pix instantâneo, boleto bancário e cartões de crédito em até 12x. Para contratos corporativos, disponibilizamos faturamento mediante análise cadastral.",
        },
        {
          id: "faq-3",
          question: "Existe suporte ou garantia pós-entrega?",
          answer: "Sim, oferecemos suporte técnico contínuo e canal de atendimento prioritário via WhatsApp para esclarecer qualquer dúvida operacional.",
        },
        {
          id: "faq-4",
          question: "Os documentos e contratos têm validade jurídica?",
          answer: "Sim. Nossos contratos são emitidos em conformidade com o Código Civil brasileiro e assinados com certificado digital que gera manifesto auditável e hash criptográfico SHA-256.",
        },
      ],
    } as FaqBlockData,
  },

  {
    id: "infinite_marquee_ribbon",
    name: "Letreiro Contínuo (Marquee)",
    category: "hero",
    description: "Faixa dinâmica contínua com rotação fluida, badges e pausa ao passar o cursor.",
    capabilities: ["responsive", "motion"],
    component: InfiniteMarqueeRibbon as any,
    defaultProps: {
      title: "Destaques e Vantagens Exclusivas",
      direction: "left",
      speedSeconds: 25,
      pauseOnHover: true,
      items: [
        { id: "m1", text: "Atendimento Especializado", badgeText: "SLA Rápido" },
        { id: "m2", text: "Condições Facilitadas", badgeText: "Flexibilidade" },
        { id: "m3", text: "Garantia e Segurança", badgeText: "Verificado" },
        { id: "m4", text: "Suporte Direto via WhatsApp", badgeText: "Humanizado" },
      ],
    } as InfiniteMarqueeBlockData,
  },

  {
    id: "interactive_comparison_slider",
    name: "Comparação Antes & Depois",
    category: "media",
    description: "Slider interativo com divisão ajustável por toque e arrasto para demonstrar resultados visuais.",
    capabilities: ["responsive", "media", "motion"],
    component: InteractiveComparisonSlider as any,
    defaultProps: {
      title: "Resultados Reais: Antes & Depois",
      subtitle: "Arraste o divisor para comparar as transformações e entregas do nosso serviço.",
      beforeImageUrl: "",
      afterImageUrl: "",
      beforeLabel: "Antes",
      afterLabel: "Depois",
      defaultSplitPercentage: 50,
    } as ComparisonSliderBlockData,
  },

  {
    id: "interactive_lead_quiz_flow",
    name: "Quiz de Qualificação de Leads",
    category: "contact",
    description: "Diagnóstico guiado em múltiplas etapas que qualifica o lead e registra a oportunidade diretamente no CRM.",
    capabilities: ["responsive", "form"],
    component: InteractiveLeadQuizFlow as any,
    defaultProps: {
      title: "Diagnóstico Rápido e Personalizado",
      subtitle: "Responda a perguntas simples e receba uma recomendação sob medida para o seu perfil.",
      steps: [
        {
          id: "step-1",
          question: "Qual é o seu principal objetivo?",
          subtitle: "Selecione o foco principal da sua busca.",
          options: [
            { id: "opt-1", label: "Consultoria e Assessoria", tag: "Especialista" },
            { id: "opt-2", label: "Contratação Imediata de Serviços", tag: "Rápido" },
            { id: "opt-3", label: "Orçamento Sob Medida", tag: "Cotação" },
          ],
        },
        {
          id: "step-2",
          question: "Qual o prazo desejado para início?",
          subtitle: "Para planejarmos o atendimento com prioridade.",
          options: [
            { id: "opt-4", label: "Nos próximos 7 dias", tag: "Urgente" },
            { id: "opt-5", label: "Neste mês", tag: "Planejado" },
            { id: "opt-6", label: "Apenas pesquisando opções", tag: "Pesquisa" },
          ],
        },
      ],
      formTitle: "Receba sua Proposta Personalizada",
      formSubtitle: "Informe seu contato para enviarmos o resumo do diagnóstico.",
      submitButtonText: "Concluir e Enviar Diagnóstico",
      whatsappNumber: "",
      successMessage: "Diagnóstico enviado com sucesso! Retornaremos em breve.",
    } as LeadQuizBlockData,
  },

  {
    id: "software_feature_tabs",
    name: "Módulos do Sistema (Abas)",
    category: "services",
    description: "Apresentação interativa dos recursos e módulos do software com abas selecionáveis, checklist de benefícios e mockup visual.",
    capabilities: ["responsive", "cms", "motion"],
    component: SoftwareFeatureShowcase as any,
    defaultProps: {
      title: "Recursos completos pensados para a sua rotina",
      subtitle: "Descubra como nossa plataforma simplifica sua operação e acelera suas vendas em cada etapa.",
      badgeText: "TECNOLOGIA DE PONTA",
      tabs: [
        {
          id: "mod-1",
          tabLabel: "Operação Central",
          tabIconName: "Laptop",
          title: "Controle total da sua operação em tempo real",
          description: "Painel intuitivo com indicadores ao vivo, sincronização instantânea e comandos rápidos para sua equipe.",
          badge: "Mais Usado",
          benefits: [
            "Painel de controle unificado e responsivo",
            "Sincronização em tempo real sem conflitos",
            "Relatórios analíticos de desempenho",
          ],
          ctaLabel: "Conhecer este Módulo",
          ctaHref: "#contato",
          statNumber: "99.98%",
          statLabel: "Disponibilidade contínua",
        },
        {
          id: "mod-2",
          tabLabel: "Vendas & Clientes",
          tabIconName: "Users",
          title: "Fidelização e atração contínua de clientes",
          description: "Ferramentas inteligentes de CRM, histórico de compras, campanhas automáticas e canais diretos de contato.",
          badge: "Crescimento",
          benefits: [
            "Cadastro unificado com histórico completo",
            "Automações de lembretes e mensagens",
            "Gestão de fidelidade e recorrência",
          ],
          ctaLabel: "Ver Demonstração",
          ctaHref: "#contato",
          statNumber: "+35%",
          statLabel: "Aumento médio em retenção",
        },
      ],
    } as SoftwareFeatureShowcaseBlockData,
  },

  // ── 11B. BLOCOS CANÔNICOS DE LANDING PAGE (ML + WEASY CLEAN, BIDIRECIONAIS) ──
  {
    id: "landing_hero_immersive",
    name: "Hero Imersivo (Wave ou Card)",
    category: "hero",
    description: "Hero bidirecional com upload de logo, imagem desktop/mobile, vídeo e divisor em onda ou card arredondado.",
    capabilities: ["responsive", "media"],
    component: LandingHeroImmersive,
    defaultProps: {
      variant: "full_bleed_wave",
      logoUrl: null,
      brandName: "Sua Marca",
      badgeText: "Plataforma Completa",
      title: "Seja referência no seu mercado com operação digital",
      subtitle: "Atenda, venda e gerencie pedidos em um único lugar com identidade própria.",
      desktopImageUrl: null,
      mobileImageUrl: null,
      videoUrl: null,
      primaryCtaLabel: "Começar agora",
      primaryCtaHref: "#contato",
      topActionLabel: "Ajuda",
      topActionHref: "#faq",
    },
  },
  {
    id: "landing_split_highlight_stack",
    name: "Destaque + Pilha de Benefícios",
    category: "services",
    description: "Card principal em destaque à esquerda e pilha de 3 cards com imagem à direita.",
    capabilities: ["responsive", "media"],
    component: LandingSplitHighlightStack,
    defaultProps: {
      title: "Como funciona?",
      subtitle: "Oferecemos suporte em toda a sua jornada.",
      highlightTitle: "Uma nova oportunidade para fazer seu negócio crescer",
      highlightImageUrl: null,
      highlightTone: "accent",
      items: [
        { title: "Ativação rápida", description: "Configure sua operação em minutos sem complexidade.", imageUrl: null },
        { title: "Operação integrada", description: "Centralize atendimento, catálogo e pedidos.", imageUrl: null },
        { title: "Resultados reais", description: "Acompanhe métricas e recebimentos em tempo real.", imageUrl: null },
      ],
    },
  },
  {
    id: "landing_wave_dual_cards",
    name: "Seção Ondulada + 2 Cards Split",
    category: "services",
    description: "Superfície escura ou clara com ondas SVG orgânicas e 2 cards divididos com imagem.",
    capabilities: ["responsive", "media"],
    component: LandingWaveDualCards,
    defaultProps: {
      surfaceTone: "dark",
      waveEnabled: true,
      title: "O que se encaixa melhor no seu negócio?",
      subtitle: "Escolha o formato ideal de acordo com a sua operação.",
      cards: [
        { title: "Operação de Loja Física", description: "Aumente o fluxo e atenda clientes locais com agilidade.", imageUrl: null },
        { title: "Operação Digital & Delivery", description: "Gerencie pedidos online, entregas e equipe em tempo real.", imageUrl: null },
      ],
      ctaLabel: "Quero começar",
      ctaHref: "#contato",
    },
  },
  {
    id: "landing_process_timeline",
    name: "Timeline de Processo (Passos)",
    category: "services",
    description: "Linha do tempo horizontal no desktop e vertical no mobile com ícones ou imagens por etapa.",
    capabilities: ["responsive", "media"],
    component: LandingProcessTimeline,
    defaultProps: {
      title: "Veja como é o processo",
      subtitle: "Etapas claras do início à operação ativa.",
      steps: [
        { title: "Cadastro", description: "Preencha seus dados iniciais.", imageUrl: null },
        { title: "Validação", description: "Conferimos seu perfil e região.", imageUrl: null },
        { title: "Configuração", description: "Personalize logo e catálogo.", imageUrl: null },
        { title: "Ativação", description: "Publique no seu domínio.", imageUrl: null },
        { title: "Operação", description: "Comece a receber clientes.", imageUrl: null },
      ],
    },
  },
  {
    id: "landing_platform_tabs",
    name: "Abas da Plataforma + Stage",
    category: "services",
    description: "Barra de abas em pílula com card de benefícios e área visual para print ou vídeo.",
    capabilities: ["responsive", "media"],
    component: LandingPlatformTabsShowcase,
    defaultProps: {
      surfaceTone: "dark",
      title: "Uma plataforma. Tudo para vender.",
      subtitle: "Menos tempo gerindo ferramentas soltas, mais tempo vendendo.",
      tabs: [
        {
          label: "Loja Online",
          title: "Sua loja com a sua marca, pronta hoje",
          description: "Catálogo completo, checkout ágil e gestão de pedidos em um único painel.",
          highlights: ["Domínio próprio", "Checkout rápido", "Catálogo ilimitado", "Cupons e ofertas"],
          linkLabel: "Ver recursos",
          linkHref: "#contato",
          imageUrl: null,
        },
        {
          label: "Atendimento",
          title: "Canais integrados com sua equipe",
          description: "Centralize conversas e acompanhe cada cliente do primeiro contato à entrega.",
          highlights: ["Filas por setor", "Histórico completo", "Respostas ágeis", "Notificações"],
          linkLabel: "Conhecer atendimento",
          linkHref: "#contato",
          imageUrl: null,
        },
      ],
    },
  },
  {
    id: "landing_intro_carousel",
    name: "Carrossel com Intro Lateral",
    category: "commerce",
    description: "Introdução fixa à esquerda (ou cabeçalho com setas) e trilha de cards deslizante.",
    capabilities: ["responsive", "media"],
    component: LandingIntroCarouselSplit,
    defaultProps: {
      layout: "sticky_left",
      title: "Explore todas as possibilidades",
      subtitle: "Recursos adaptados ao perfil da sua empresa.",
      ctaLabel: "Começar agora",
      ctaHref: "#contato",
      slides: [
        { title: "Atendimento no balcão", description: "Retirada rápida e controle de pedidos.", imageUrl: null },
        { title: "Gestão de entregas", description: "Rastreio em tempo real para o cliente.", imageUrl: null },
        { title: "Pagamentos integrados", description: "Pix e cartões com baixa automática.", imageUrl: null },
      ],
    },
  },
  {
    id: "landing_checklist_illustration",
    name: "Checklist 2 Colunas + Ilustração",
    category: "services",
    description: "Lista de requisitos em 2 colunas com ícones, CTA, aviso legal e ilustração lateral.",
    capabilities: ["responsive", "media"],
    component: LandingChecklistIllustration,
    defaultProps: {
      title: "Requisitos para começar",
      subtitle: "Confira o que você precisa para ativar sua operação.",
      items: [
        { title: "Cadastro comercial ou CNPJ ativo", imageUrl: null },
        { title: "Logo e identidade da sua marca", imageUrl: null },
        { title: "Catálogo ou serviços definidos", imageUrl: null },
        { title: "Acesso à internet no celular ou PC", imageUrl: null },
      ],
      ctaLabel: "Criar solicitação",
      ctaHref: "#contato",
      disclaimerText: "Atendimento sujeito à validação cadastral.",
      illustrationUrl: null,
    },
  },
  {
    id: "landing_conversion_banner",
    name: "Banner Final de Conversão",
    category: "cta_footer",
    description: "Chamada final de alta conversão em faixa de acento ou layout centralizado com 2 CTAs.",
    capabilities: ["responsive"],
    component: LandingConversionBanner,
    defaultProps: {
      variant: "brand_notch",
      badgeText: "Sem taxa de adesão",
      title: "Tudo pronto para começar?",
      subtitle: "Configure sua página e comece a operar hoje mesmo.",
      primaryCtaLabel: "Começar agora",
      primaryCtaHref: "#contato",
      secondaryCtaLabel: "Falar com consultor",
      secondaryCtaHref: "#faq",
    },
  },
  {
    id: "landing_inline_statement",
    name: "Declaração com Pílulas de Mídia",
    category: "services",
    description: "Frase editorial de alto impacto com pílulas de imagem uploadáveis inline e CTA.",
    capabilities: ["responsive", "media"],
    component: LandingInlineStatement,
    defaultProps: {
      segments: [
        { text: "Para", imageUrl: "" },
        { text: "vender mais ou", imageUrl: "" },
        { text: "ser encontrado na sua cidade.", imageUrl: "" },
      ],
      ctaLabel: "Conhecer recursos",
      ctaHref: "#contato",
    },
  },
  {
    id: "landing_alert_modal",
    name: "Modal de Aviso / Segurança",
    category: "faq",
    description: "Modal configurável de recomendações e avisos oficiais na abertura da página.",
    capabilities: ["responsive", "media"],
    component: LandingAlertModal,
    defaultProps: {
      enabled: true,
      iconUrl: "",
      title: "Cuidado com possíveis golpes!",
      subtitle: "Para sua segurança, considere as seguintes recomendações:",
      items: [
        { title: "Cadastre-se apenas pelos canais oficiais.", imageUrl: "" },
        { title: "Não compartilhe dados bancários por terceiros.", imageUrl: "" },
      ],
    },
  },

  // ── 12. VITRINE & APP WAESY (PARIDADE 100% BIDIRECIONAL MOBILE / DESKTOP) ──
  {
    id: "vitrine_metamorphic_banner",
    name: "Banner Metamórfico App (Mobile + Desktop)",
    category: "vitrine_app",
    description:
      "Slider e banner oficial das vitrines Waesy com artes separadas para Mobile e Desktop, proporções 28:9, 21:9, 16:9, Duo, 4:5 e 9:16, vídeo nativo e botão de ação.",
    capabilities: ["responsive", "media", "motion", "cms"],
    component: VitrineMetamorphicBannerBlock as any,
    defaultProps: {
      sectionTitle: "",
      sectionSubtitle: "",
      dataSource: "manual",
      desktopAspectRatio: "slim",
      mobileAspectRatio: "cinema",
      autoPlay: true,
      intervalSeconds: 5,
      showArrows: true,
      showDots: true,
      rounded: "lg",
      slides: [
        {
          id: "vb-1",
          badge: "Destaque Oficial",
          title: "Ofertas e novidades selecionadas para você",
          subtitle: "Envie artes dedicadas para celular e computador ou conecte seus banners ativos.",
          ctaLabel: "Explorar Catálogo",
          href: "#produtos",
          imageDesktopUrl: "",
          imageMobileUrl: "",
          imageAlt: "Banner principal da vitrine",
          showOverlay: true,
        },
      ],
    },
  },
  {
    id: "vitrine_buttons_dock",
    name: "Carrossel & Grade de Botões Editáveis",
    category: "vitrine_app",
    description:
      "Menu de botões e categorias 100% personalizáveis com modos independentes no celular e computador: Dock deslizante, Grade Compacta 4x2, Pílulas Duplas e Cartões de Ação.",
    capabilities: ["responsive", "cms", "commerce"],
    component: VitrineButtonsDockBlock as any,
    defaultProps: {
      sectionTitle: "",
      sectionSubtitle: "",
      dataSource: "manual",
      desktopLayout: "noor_dock",
      mobileLayout: "ifood_grid",
      desktopColumns: 8,
      mobileColumns: 4,
      defaultShape: "squircle",
      items: [
        { id: "btn-1", label: "Ofertas", iconName: "Tag", tone: "primary", href: "#ofertas" },
        { id: "btn-2", label: "Catálogo", iconName: "ShoppingBag", tone: "default", href: "#produtos" },
        { id: "btn-3", label: "Serviços", iconName: "Wrench", tone: "default", href: "#servicos" },
        { id: "btn-4", label: "Novidades", iconName: "Tag", badge: "Novo", tone: "default", href: "#novidades" },
        { id: "btn-5", label: "Agenda", iconName: "Calendar", tone: "default", href: "#agenda" },
        { id: "btn-6", label: "Localização", iconName: "MapPin", tone: "default", href: "#contato" },
        { id: "btn-7", label: "Cupons", iconName: "Ticket", tone: "accent", href: "#cupons" },
        { id: "btn-8", label: "WhatsApp", iconName: "MessageCircle", tone: "default", href: "#contato" },
      ],
    },
  },
  {
    id: "vitrine_coupon_strip",
    name: "Faixa de Cupom & Aviso Rápido",
    category: "vitrine_app",
    description:
      "Faixa promocional Waesy com código de cupom copiável em 1 clique, selo de campanha e botão de destino.",
    capabilities: ["responsive", "commerce"],
    component: VitrineCouponStripBlock as any,
    defaultProps: {
      variant: "coupon",
      badge: "Cupom Ativo",
      title: "Condição especial para pedidos na vitrine oficial",
      subtitle: "Copie o código abaixo e utilize no fechamento do pedido.",
      couponCode: "BEMVINDO",
      ctaLabel: "Ver Itens",
      href: "#produtos",
      dismissible: false,
    },
  },
  {
    id: "vitrine_bento_tetris",
    name: "Mosaico Bento & Tetris Bidirecional",
    category: "vitrine_app",
    description:
      "Grade densa inteligente estilo Apple e Waesy App com controle de colunas e linhas por card, imagens mobile/desktop e fechamento automático sem lacunas.",
    capabilities: ["responsive", "media"],
    component: VitrineBentoTetrisBlock as any,
    defaultProps: {
      sectionTitle: "Destaques da Semana",
      sectionSubtitle: "Acesso direto às principais coleções e experiências.",
      desktopColumns: 3,
      mobileColumns: 2,
      tiles: [
        {
          id: "tile-1",
          tag: "Coleção Principal",
          title: "Seleção especial com entrega rápida",
          subtitle: "Itens curados diretamente do estoque oficial.",
          ctaLabel: "Conferir Agora",
          href: "#produtos",
          spanX: 2,
          spanY: 2,
          mobileSpanX: 2,
        },
        {
          id: "tile-2",
          tag: "Atendimento",
          title: "Consultoria sob medida",
          subtitle: "Fale direto com nossa equipe.",
          ctaLabel: "Chamar",
          href: "#contato",
          spanX: 1,
          spanY: 1,
          mobileSpanX: 1,
        },
        {
          id: "tile-3",
          tag: "Retirada Expressa",
          title: "Compre online e retire na loja",
          subtitle: "Praticidade sem filas.",
          ctaLabel: "Como Funciona",
          href: "#contato",
          spanX: 1,
          spanY: 1,
          mobileSpanX: 1,
        },
      ],
    },
  },
  {
    id: "vitrine_vertical_carousel",
    name: "Carrossel Vertical (Stories, Reels & Encartes)",
    category: "vitrine_app",
    description:
      "Trilho vertical em proporção 9:16 (Reels/Stories), 4:5 (Retrato), 3:4 (Encartes e Tabloides), Anéis de Stories ou Grade 2x2 com suporte a vídeo nativo e lightbox.",
    capabilities: ["responsive", "media", "motion", "cms"],
    component: VitrineVerticalCarouselBlock as any,
    defaultProps: {
      sectionTitle: "Bastidores & Destaques em Vídeo",
      sectionSubtitle: "Toque para assistir em tela cheia ou conferir os detalhes.",
      dataSource: "manual",
      desktopFormat: "stories_9_16",
      mobileFormat: "stories_9_16",
      items: [
        {
          id: "v-1",
          badge: "Destaque",
          title: "Novidades da Semana",
          subtitle: "Confira os lançamentos recém-chegados",
          ctaLabel: "Ver Detalhes",
          href: "#produtos",
        },
        {
          id: "v-2",
          badge: "Oferta",
          title: "Seleção Promocional",
          subtitle: "Condições válidas enquanto durar o estoque",
          ctaLabel: "Conferir",
          href: "#produtos",
        },
        {
          id: "v-3",
          badge: "Atendimento",
          title: "Como Fazemos",
          subtitle: "Qualidade e cuidado em cada etapa",
          ctaLabel: "Saiba Mais",
          href: "#contato",
        },
      ],
    },
  },
  {
    id: "vitrine_product_shelf",
    name: "Carrossel de Produtos & Ofertas App",
    category: "vitrine_app",
    description:
      "Prateleira idêntica ao App Waesy com OfferCard padronizado, card líder opcional (HitsLeadCard), modo carrossel, grade 4 colunas ou lista compacta conectada ao catálogo real.",
    capabilities: ["responsive", "commerce", "cms"],
    component: VitrineProductShelfBlock as any,
    defaultProps: {
      sectionTitle: "Ofertas em Destaque",
      sectionSubtitle: "Produtos selecionados com compra rápida.",
      viewAllLabel: "Ver Catálogo",
      viewAllHref: "/mercado",
      dataSource: "store_products",
      categoryFilter: "all",
      onlyPromotions: false,
      maxItems: 8,
      cardAspect: "4_3",
      ctaLabel: "Ver Oferta",
      desktopLayout: "horizontal_rail",
      mobileLayout: "horizontal_rail",
      leadCard: {
        enabled: false,
        badge: "Top 10",
        title: "Mais Pedidos da Loja",
        subtitle: "Escolhidos pelos clientes nesta semana.",
        actionLabel: "Ver Todos",
        href: "#produtos",
      },
      items: [],
    },
  },
  {
    id: "vitrine_classifieds_rail",
    name: "Carrossel & Grade de Classificados e Anúncios",
    category: "vitrine_app",
    description:
      "Vitrine reutilizável de anúncios para veículos, imóveis, pacotes turísticos, serviços e oportunidades conectada aos classificados da loja ou curadoria manual.",
    capabilities: ["responsive", "commerce", "cms"],
    component: VitrineClassifiedsRailBlock as any,
    defaultProps: {
      sectionTitle: "Anúncios & Oportunidades",
      sectionSubtitle: "Confira veículos, imóveis, pacotes e serviços disponíveis.",
      viewAllLabel: "Ver Todos",
      viewAllHref: "/classificados",
      dataSource: "store_classifieds",
      nicheFilter: "all",
      maxItems: 8,
      ctaLabel: "Ver Anúncio",
      desktopLayout: "horizontal_rail",
      mobileLayout: "horizontal_rail",
      items: [],
    },
  },
  {
    id: "vitrine_social_stream",
    name: "Carrossel & Feed de Posts Sociais",
    category: "vitrine_app",
    description:
      "Mural social idêntico ao App Waesy em carrossel, grade 3 colunas ou stream contínuo, suportando vídeos nativos, fotos 3:4 e cartões tipográficos honestos.",
    capabilities: ["responsive", "media", "cms"],
    component: VitrineSocialStreamBlock as any,
    defaultProps: {
      sectionTitle: "Publicações & Mural Oficial",
      sectionSubtitle: "Acompanhe comunicados, fotos e atualizações recentes.",
      viewAllLabel: "Ver Mural",
      viewAllHref: "/feed",
      dataSource: "store_posts",
      maxItems: 6,
      desktopLayout: "carousel_3col",
      mobileLayout: "carousel",
      items: [],
    },
  },
  {
    id: "vitrine_lateral_drawer",
    name: "Menu Lateral",
    category: "vitrine_app",
    description:
      "Menu lateral de navegação com visualização em grade ou lista e atalhos.",
    capabilities: ["responsive", "cms", "commerce"],
    component: VitrineLateralDrawerBlock as any,
    defaultProps: {
      greetingTitle: "Menu",
      greetingSubtitle: "Atalhos",
      showViewModeToggle: true,
      defaultViewMode: "grid",
      sections: [
        {
          id: "sec-categorias",
          title: "Categorias",
          items: [
            { id: "it-1", label: "Restaurantes", href: "/gastronomia", cardVariant: "wide", icon: "Utensils", isActive: true },
            { id: "it-2", label: "Mercados", href: "/mercado", cardVariant: "wide", icon: "ShoppingCart", isActive: true },
            { id: "it-3", label: "Farmácias", href: "/farmacia", cardVariant: "wide", icon: "Cross", isActive: true },
          ],
        },
        {
          id: "sec-explorar",
          title: "Destaques para Explorar",
          items: [
            { id: "it-4", label: "Corridas", href: "/mobilidade", cardVariant: "squircle", badge: "Novo", icon: "Car", isActive: true },
            { id: "it-5", label: "Viagens", href: "/turismo", cardVariant: "squircle", icon: "Plane", isActive: true },
            { id: "it-6", label: "Eventos", href: "/eventos", cardVariant: "squircle", badge: "Novo", icon: "Ticket", isActive: true },
          ],
        },
      ],
    },
  },
    {
    id: "vitrine_visual_spotlight_rail",
    name: "Trilho Visual Spotlight (Cards Amplos)",
    category: "vitrine_app",
    description:
      "Carrossel horizontal de cards visuais amplos com fotos de comida/capa, nota com coroa, botão de favorito, dados de entrega e cupom (Restaurantes com Cupom).",
    capabilities: ["responsive", "cms", "commerce"],
    component: VitrineVisualSpotlightRailBlock as any,
    defaultProps: {
      title: "Restaurantes com Cupom",
      subtitle: "Destaques e promoções da sua região",
      isAd: true,
      viewMoreTo: "/gastronomia",
      viewMoreLabel: "Ver mais",
    },
  },
  {
    id: "vitrine_ecosystem_rail",
    name: "Conexão de Ecossistema (Eventos, Vagas, Lojas)",
    category: "vitrine_app",
    description:
      "Bloco dinâmico conectado à agenda de eventos e ingressos, vagas de emprego da empresa, diretório de lojas parceiras ou páginas especiais.",
    capabilities: ["responsive", "cms"],
    component: VitrineEcosystemRailBlock as any,
    defaultProps: {
      sectionTitle: "Agenda & Oportunidades",
      sectionSubtitle: "Conectado em tempo real aos módulos oficiais da plataforma.",
      viewAllLabel: "Explorar",
      viewAllHref: "/eventos",
      moduleType: "events",
      dataSource: "live",
      maxItems: 6,
      desktopLayout: "horizontal_rail",
      mobileLayout: "horizontal_rail",
      items: [],
    },
  },
  {
    id: "vitrine_ifood_header",
    name: "Cabeçalho SuperApp (Endereço + Notificações)",
    category: "vitrine_app",
    description:
      "Cabeçalho nativo padrão SuperApp com seletor de endereço centralizado, sino de notificações com badge e busca integrada opcional.",
    capabilities: ["responsive", "cms"],
    component: VitrineIFoodHeaderBlock as any,
    defaultProps: {
      showSearch: false,
      searchPlaceholder: "Buscar lojas, pratos ou produtos...",
    },
  },
  {
    id: "vitrine_subcategory_pills",
    name: "Pílulas de Subcategorias Visuais",
    category: "vitrine_app",
    description:
      "Trilho horizontal de subnichos com foto/ícone, selo de destaque e texto posicionado dentro ou abaixo do card.",
    capabilities: ["responsive", "cms", "commerce"],
    component: VitrineSubcategoryPillsBlock as any,
    defaultProps: {
      showText: true,
      textPosition: "below",
      items: [],
    },
  },
  {
    id: "vitrine_recent_stores_rail",
    name: "Trilho de Últimas Lojas (Avatares Circulares)",
    category: "vitrine_app",
    description:
      "Carrossel horizontal de estabelecimentos visitados ou comprados recentemente com avatares circulares e link Ver mais.",
    capabilities: ["responsive", "cms", "commerce"],
    component: VitrineRecentStoresRailBlock as any,
    defaultProps: {
      title: "Últimas lojas",
      viewMoreTo: "/diretorio",
    },
  },
  {
    id: "vitrine_feature_mini_banners",
    name: "Mini-Banners Verticais (No Waesy também tem)",
    category: "vitrine_app",
    description:
      "Trilho de mini-banners promocionais verticais com badge superior, chamada de desconto e imagem de produto.",
    capabilities: ["responsive", "cms", "media"],
    component: VitrineFeatureMiniBannersBlock as any,
    defaultProps: {
      title: "No Waesy também tem",
      items: [],
    },
  },
  {
    id: "vitrine_stores_feed_list",
    name: "Lista de Lojas + Chips de Filtro Rápidos",
    category: "vitrine_app",
    description:
      "Régua de chips de filtro (Ordenar, Entrega Grátis, Super, Promoções) integrada ao feed vertical de estabelecimentos com avaliação, tempo, frete e cupom.",
    capabilities: ["responsive", "cms", "commerce"],
    component: VitrineStoresFeedListBlock as any,
    defaultProps: {
      title: "Lojas",
      showFilterChips: true,
    },
  },
  // ── HEADER GLOBAL, RODAPÉ GLOBAL & COLEÇÕES CMS ──
  {
    id: "site_header",
    name: "Cabeçalho Global do Site (Header)",
    category: "hero",
    description:
      "Barra superior institucional conectada aos menus do CMS com logo, links responsivos, busca opcional e botão CTA.",
    capabilities: ["responsive", "cms"],
    component: SiteHeaderBlock as any,
    defaultProps: {
      brandName: "Minha Marca",
      menuHandle: "header_nav",
      headerScrollMode: "freezes",
      showSearch: false,
      searchPlaceholder: "Buscar no site...",
      ctaLabel: "Fale Conosco",
      ctaHref: "#contato",
      links: [],
    },
  },
  {
    id: "site_footer",
    name: "Rodapé Global do Site (Footer)",
    category: "cta_footer",
    description:
      "Rodapé multi-coluna conectado ao menu de rodapé do CMS com identidade da marca, links rápidos e contatos oficiais.",
    capabilities: ["responsive", "cms"],
    component: SiteFooterBlock as any,
    defaultProps: {
      brandName: "Minha Marca",
      description: "Atendimento oficial, catálogos atualizados e canais verificados.",
      menuHandle: "footer_menu",
      links: [],
    },
  },
  {
    id: "cms_collection_grid",
    name: "Grade Dinâmica de Coleção CMS",
    category: "vitrine_app",
    description:
      "Renderiza registros reais de qualquer coleção customizada do banco CMS (imóveis, portfólio, equipe, cardápios ou catálogos).",
    capabilities: ["responsive", "cms"],
    component: CmsCollectionGridBlock as any,
    defaultProps: {
      title: "Destaques do Acervo",
      subtitle: "Conteúdo sincronizado diretamente das coleções do CMS.",
      collectionSlug: "",
      layout: "grid",
      columns: 3,
      ctaLabel: "Ver detalhes",
      showEmptyState: true,
    },
  },
];

export const SITE_BUILDER_BLOCKS: SiteBuilderBlockDefinition[] = RAW_SITE_BUILDER_BLOCKS.map(
  (block) => ({
    ...block,
    supportsDataBinding:
      typeof block.supportsDataBinding === "boolean"
        ? block.supportsDataBinding
        : BLOCK_DATA_BINDING_MATRIX[block.id] ?? false,
  }),
);

export function getSiteBlocksByCategory(category: string): SiteBuilderBlockDefinition[] {
  return SITE_BUILDER_BLOCKS.filter((b) => b.category === category);
}

/**
 * Tabela canônica de resolução de aliases de tipos de bloco.
 * Garante compatibilidade retroativa com templates legados, presets do painel de adição
 * e suítes de aplicativos sem jamais mascarar tipos desconhecidos como `news_promethee_portal`.
 */
export const BLOCK_TYPE_ALIASES: Record<string, string> = {
  bento_asymmetric_grid: "bento_asymmetric_4",
  bento_grid: "bento_asymmetric_4",
  pricing_tables_clean: "pricing_three_tiers",
  ifood_feature_cards_rail: "vitrine_visual_spotlight_rail",
  ifood_recent_stores_shelf: "vitrine_recent_stores_rail",
  ifood_category_grid_custom: "vitrine_buttons_dock",
  ifood_showcase_store_rail: "vitrine_stores_feed_list",
  supermarket_hero_carousel: "vitrine_metamorphic_banner",
  supermarket_category_dock: "vitrine_buttons_dock",
  supermarket_product_shelf: "vitrine_product_shelf",
  supermarket_offers_grid: "vitrine_product_shelf",
  supermarket_fulfillment_pill: "vitrine_coupon_strip",
  supermarket_flyer_viewer: "vitrine_feature_mini_banners",
  supermarket_aisle_browser: "vitrine_subcategory_pills",
  supermarket_product_weighing: "product_grid",
  supermarket_cart_sheet: "product_rail",
  supermarket_order_history: "portal_orders_rentals",
  supermarket_club_dashboard: "curated_hits_rail",
  food_item_customizer: "food_menu_tabs",
  delivery_cart_summary: "food_menu_streamlined",
  delivery_tracking_live: "portal_orders_rentals",
  events_calendar_strip: "event_rail",
  events_featured_banner: "hero_interactive_carousel",
  events_list_grid: "event_rail",
  events_attraction_sheet: "event_rail",
  events_ticket_selector: "pricing_three_tiers",
  events_ticket_wallet: "portal_orders_rentals",
  service_detail_sheet: "service_pricing_table",
  booking_history_list: "portal_appointments",
  product_detail_view: "product_grid",
  ecommerce_cart_sheet: "product_rail",
  ecommerce_order_tracker: "portal_orders_rentals",
  biolink_profile: "biolink_profile_header",
  biolink_actions: "biolink_action_buttons",
  biolink_pix: "biolink_pix_card",
  promethee_news_header: "news_promethee_header",
  promethee_news_feed: "news_promethee_feed",
  promethee_news_footer: "news_promethee_footer",
  vitrine_retail_flyers_rail: "vitrine_feature_mini_banners",
  tourism_itinerary_timeline: "travel_itinerary_timeline",
};

export function resolveCanonicalBlockId(id: string): string {
  return BLOCK_TYPE_ALIASES[id] || id;
}

/**
 * Lookup canônico para fronteiras de publicação e preview.
 * Resolve aliases conhecidos e retorna `undefined` para tipos genuinamente inexistentes.
 */
export function getSiteBlockByIdStrict(id: string): SiteBuilderBlockDefinition | undefined {
  const canonicalId = resolveCanonicalBlockId(id);
  return SITE_BUILDER_BLOCKS.find((b) => b.id === canonicalId);
}

export function getSiteBlockById(id: string): SiteBuilderBlockDefinition {
  const found = getSiteBlockByIdStrict(id);
  if (found) return found;
  if (import.meta.env?.DEV) {
    console.warn(`[BuilderRegistry] Bloco desconhecido "${id}" resolvido para rich_text neutro.`);
  }
  return (
    SITE_BUILDER_BLOCKS.find((b) => b.id === "rich_text") ||
    SITE_BUILDER_BLOCKS.find((b) => b.id === "hero_minimal_split") ||
    SITE_BUILDER_BLOCKS[0]
  );
}

import {
  LayoutGrid,
  LayoutTemplate,
  UtensilsCrossed,
  ShoppingBag,
  Image,
  Briefcase,
  Compass,
  Share2,
  HelpCircle,
  Store,
  Newspaper,
  PanelTop,
  Database,
} from "lucide-react";

export type WixBlockCategory =
  | "all"
  | "navigation"
  | "cms"
  | "vitrine_app"
  | "news_editorial"
  | "hero"
  | "gastronomy"
  | "commerce"
  | "gallery"
  | "services"
  | "tourism"
  | "biolink"
  | "faq";

export const WIX_CATEGORY_CONFIG: { id: WixBlockCategory; label: string; icon: any }[] = [
  { id: "all", label: "Todos", icon: LayoutGrid },
  { id: "navigation", label: "Header & Rodapé", icon: PanelTop },
  { id: "cms", label: "Coleções CMS", icon: Database },
  { id: "vitrine_app", label: "Vitrine & App", icon: Store },
  { id: "news_editorial", label: "Notícias & Jornal", icon: Newspaper },
  { id: "hero", label: "Apresentação", icon: LayoutTemplate },
  { id: "gastronomy", label: "Gastronomia", icon: UtensilsCrossed },
  { id: "commerce", label: "Catálogo", icon: ShoppingBag },
  { id: "gallery", label: "Mídia & Fotos", icon: Image },
  { id: "services", label: "Serviços", icon: Briefcase },
  { id: "tourism", label: "Turismo", icon: Compass },
  { id: "biolink", label: "BioLink & Social", icon: Share2 },
  { id: "faq", label: "Dúvidas & FAQ", icon: HelpCircle },
];

export const BLOCK_TO_WIX_CATEGORY: Record<string, WixBlockCategory> = {
  // Hero
  // Hero
  news_promethee_portal: "news_editorial",
  news_promethee_header: "news_editorial",
  news_promethee_nav: "news_editorial",
  news_promethee_breaking: "news_editorial",
  news_promethee_feed: "news_editorial",
  news_promethee_ad_slot: "news_editorial",
  news_promethee_article_reader: "news_editorial",
  news_promethee_footer: "news_editorial",
  hero_minimal_split: "hero",
  hero_interactive_carousel: "hero",
  infinite_marquee_ribbon: "hero",
  split_banner: "hero",
  announcement_bar: "hero",
  countdown_timer: "hero",
  store_profile_hero: "hero",
  rich_text: "hero",

  // Gastronomia
  food_menu_streamlined: "gastronomy",
  food_menu_tabs: "gastronomy",
  chef_special_banner: "gastronomy",
  table_order_comanda: "gastronomy",
  table_booking_card: "gastronomy",
  restaurant_hours_delivery: "gastronomy",
  ingredient_spotlight: "gastronomy",

  // Catálogo
  product_grid: "commerce",
  curated_hits_rail: "commerce",
  product_rail: "commerce",
  flash_sale_hero: "commerce",
  size_guide_table: "commerce",
  shop_the_look_hotspots: "commerce",
  image_hotspots: "commerce",
  product_carousel: "commerce",

  // Mídia & Galeria
  media_gallery_mosaic: "gallery",
  interactive_comparison_slider: "gallery",
  gallery_grid: "gallery",
  before_after_slider: "gallery",
  video_section: "gallery",
  stories_ring: "gallery",
  mosaic_banners: "gallery",

  // Serviços & Agendamento
  booking_calendar: "services",
  service_pricing_table: "services",
  specialist_team_grid: "services",
  routine_steps: "services",
  pricing_three_tiers: "services",
  careers_hero_banner: "services",
  careers_job_grid: "services",
  careers_job_filters: "services",
  property_features_grid: "services",
  event_rail: "services",
  portal_contracts: "services",
  portal_appointments: "services",
  portal_orders_rentals: "services",
  portal_carnes_bills: "services",
  office_contract_viewer: "services",
  interactive_quote_calculator: "services",
  software_feature_tabs: "services",

  // Turismo
  tourism_quote_hero: "tourism",
  tourism_destinations_carousel: "tourism",
  tourism_services_grid: "tourism",
  tourism_car_rental_rail: "tourism",
  travel_package_hero: "tourism",
  travel_itinerary_timeline: "tourism",
  travel_hotel_slider: "tourism",
  dynamic_booking_hero: "tourism",
  category_icon_grid: "tourism",
  dynamic_product_carousel: "tourism",
  travel_product_detail: "tourism",
  customer_travel_portal: "tourism",

  // BioLink & Social
  biolink_profile_header: "biolink",
  biolink_action_buttons: "biolink",
  biolink_pix_card: "biolink",
  bento_asymmetric_4: "biolink",
  trust_badges: "biolink",
  timeline_history: "biolink",
  testimonials_social_proof: "biolink",
  community_feed: "biolink",
  social_grid: "biolink",
  info_cards: "biolink",
  testimonial_carousel: "biolink",
  reputation_score_header: "biolink",
  reputation_badges_strip: "biolink",
  reputation_timeline_feed: "biolink",

  // FAQ & Contato
  faq_clean_accordion: "faq",
  contact_form_direct: "faq",
  interactive_lead_quiz_flow: "faq",
  landing_hero_immersive: "hero",
  landing_split_highlight_stack: "services",
  landing_wave_dual_cards: "services",
  landing_process_timeline: "services",
  landing_platform_tabs: "services",
  landing_intro_carousel: "commerce",
  landing_checklist_illustration: "services",
  landing_conversion_banner: "faq",
  landing_inline_statement: "services",
  landing_alert_modal: "faq",
  location_map_card: "faq",
  store_hours: "faq",
  store_contact: "faq",
  newsletter_capture: "faq",

  // Vitrine & App Waesy (Paridade Bidirecional)
  vitrine_metamorphic_banner: "vitrine_app",
  vitrine_buttons_dock: "vitrine_app",
  vitrine_coupon_strip: "vitrine_app",
  vitrine_bento_tetris: "vitrine_app",
  vitrine_vertical_carousel: "vitrine_app",
  vitrine_product_shelf: "vitrine_app",
  vitrine_classifieds_rail: "vitrine_app",
  vitrine_social_stream: "vitrine_app",
  vitrine_ecosystem_rail: "vitrine_app",
  vitrine_lateral_drawer: "vitrine_app",
  vitrine_visual_spotlight_rail: "vitrine_app",
  vitrine_ifood_header: "vitrine_app",
  vitrine_subcategory_pills: "vitrine_app",
  vitrine_recent_stores_rail: "vitrine_app",
  vitrine_feature_mini_banners: "vitrine_app",
  vitrine_stores_feed_list: "vitrine_app",

  // Header Global, Rodapé Global & Coleções CMS
  site_header: "navigation",
  site_footer: "navigation",
  cms_collection_grid: "cms",
};

/**
 * Mapeamento de blocos legados/duplicados para seu bloco canônico mais completo.
 * Documentos antigos continuam renderizando normalmente, enquanto o Picker exibe apenas a versão canônica.
 */
export const CANONICAL_BLOCK_ALIAS_MAP: Record<string, string> = {
  bento_asymmetric_grid: "bento_asymmetric_4",
  pricing_tables_clean: "pricing_three_tiers",
  product_carousel: "dynamic_product_carousel",
  food_menu_tabs: "food_menu_streamlined",
  testimonial_carousel: "testimonials_social_proof",
  info_cards: "trust_badges",
  reputation_badges_strip: "trust_badges",
  before_after_slider: "interactive_comparison_slider",
  gallery_grid: "media_gallery_mosaic",
  split_banner: "hero_minimal_split",
};

const DATA_BINDING_ALLOWED_PATTERNS = [
  /product/i,
  /rail/i,
  /shelf/i,
  /catalog/i,
  /classified/i,
  /social/i,
  /news_promethee_(portal|feed|breaking|ad_slot)/i,
  /event/i,
  /job/i,
  /stores_feed|recent_stores|showcase_store/i,
  /cms_collection/i,
  /food_menu/i,
  /booking_calendar/i,
  /specialist_team/i,
  /tourism_destinations|car_rental|travel_hotel/i,
  /vitrine_(metamorphic_banner|buttons_dock|vertical_carousel|product_shelf|classifieds_rail|social_stream|ecosystem_rail|visual_spotlight_rail|recent_stores_rail|stores_feed_list)/i,
  /community_feed|stories_ring/i,
  /testimonial|reputation_score|reputation_timeline/i,
];

const STATIC_NON_BINDABLE_IDS = new Set<string>([
  "hero_minimal_split",
  "hero_interactive_carousel",
  "split_banner",
  "bento_asymmetric_4",
  "bento_asymmetric_grid",
  "pricing_three_tiers",
  "pricing_tables_clean",
  "media_gallery_mosaic",
  "gallery_grid",
  "contact_form_direct",
  "faq_clean_accordion",
  "interactive_quote_calculator",
  "infinite_marquee_ribbon",
  "interactive_comparison_slider",
  "interactive_lead_quiz_flow",
  "software_feature_tabs",
  "site_header",
  "site_footer",
  "trust_badges",
  "reputation_badges_strip",
  "timeline_history",
  "countdown_timer",
  "announcement_bar",
  "newsletter_capture",
  "rich_text",
  "info_cards",
  "biolink_profile_header",
  "biolink_action_buttons",
  "biolink_pix_card",
  "location_map_card",
  "store_hours",
  "store_contact",
  "video_section",
  "before_after_slider",
  "size_guide_table",
  "routine_steps",
  "landing_hero_immersive",
  "landing_split_highlight_stack",
  "landing_wave_dual_cards",
  "landing_process_timeline",
  "landing_platform_tabs",
  "landing_intro_carousel",
  "landing_checklist_illustration",
  "landing_conversion_banner",
  "landing_inline_statement",
  "landing_alert_modal",
]);

/**
 * Determina se um bloco realmente aceita Data Binding dinâmico (CMS/Catálogo/Feeds).
 * Evita exibir aba "Dados" vazia/confusa em blocos estáticos (selos, FAQ, texto, botões, logos).
 */
export function blockSupportsDataBinding(def?: SiteBuilderBlockDefinition | null): boolean {
  if (!def) return false;
  if (typeof def.supportsDataBinding === "boolean") return def.supportsDataBinding;
  if (def.id in BLOCK_DATA_BINDING_MATRIX) return BLOCK_DATA_BINDING_MATRIX[def.id];
  if (STATIC_NON_BINDABLE_IDS.has(def.id)) return false;
  if (def.dataRequirements && Object.keys(def.dataRequirements).length > 0) return true;
  if (def.capabilities && typeof def.capabilities === "object" && !Array.isArray(def.capabilities)) {
    if (typeof def.capabilities.dataBinding === "boolean") return def.capabilities.dataBinding;
  }
  return DATA_BINDING_ALLOWED_PATTERNS.some((rx) => rx.test(def.id));
}

export interface RegistryBlockAuditRow {
  id: string;
  name: string;
  category: string;
  supportsDataBinding: boolean;
  canonicalAliasTarget: string | null;
  defaultPropsKeys: string[];
}

/**
 * Retorna a matriz completa de auditoria de 100% dos blocos registrados.
 */
export function getRegistryAuditMatrix(): RegistryBlockAuditRow[] {
  return SITE_BUILDER_BLOCKS.map((block) => ({
    id: block.id,
    name: block.name,
    category: block.category,
    supportsDataBinding: Boolean(block.supportsDataBinding),
    canonicalAliasTarget: CANONICAL_BLOCK_ALIAS_MAP[block.id] ?? null,
    defaultPropsKeys: Object.keys((block.defaultProps || {}) as Record<string, unknown>),
  }));
}

/**
 * Retorna a lista unificada de blocos visíveis no Picker (ocultando duplicados/aliases rasos).
 */
export function getVisibleBuilderBlocks(): SiteBuilderBlockDefinition[] {
  const hiddenAliasIds = new Set(Object.keys(CANONICAL_BLOCK_ALIAS_MAP));
  const seenIds = new Set<string>();
  return SITE_BUILDER_BLOCKS.filter((block) => {
    if (hiddenAliasIds.has(block.id)) return false;
    if (block.editorConfig?.hiddenInPicker) return false;
    if (seenIds.has(block.id)) return false;
    seenIds.add(block.id);
    return true;
  });
}
