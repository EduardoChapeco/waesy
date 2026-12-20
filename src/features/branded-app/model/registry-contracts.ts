/**
 * registry-contracts.ts — Matriz Exaustiva e Tipada de Contratos de Todos os 84 Tipos do Registry (Onda 6).
 * - Declara para cada tipo: domínio semântico, anatomia real, capability/dataset requerido,
 *   se exige backend real, e garante ZERO catch-all genérico silencioso.
 */

import { BRANDED_APP_SECTION_TYPE_LIST } from "@/lib/branded-app-sections-registry";
import type { BrandedAppSectionType } from "@/types/branded-app";
import type { AppDatasetKey } from "../model/app-document.schema";

export type SectionCapabilityStatus = "live_wired" | "static_editorial" | "requires_dataset";

export interface CanonicalSectionContract {
  type: BrandedAppSectionType;
  category: "hero" | "navigation" | "commerce" | "tourism" | "services" | "editorial" | "social" | "conversion" | "utility";
  rendererModule: "native-hero-views" | "native-showcase-views" | "native-interactive-views" | "native-section-views" | "app-sections-renderer" | "AppDocumentRenderer";
  requiredDatasets: AppDatasetKey[];
  supportsIndividualItemMedia: boolean;
  capabilityStatus: SectionCapabilityStatus;
  interactiveBehavior: string;
}

const DEFAULT_CONTRACTS: Record<BrandedAppSectionType, Omit<CanonicalSectionContract, "type">> = {
  // Heroes
  banner_carousel: { category: "hero", rendererModule: "app-sections-renderer", requiredDatasets: ["banners"], supportsIndividualItemMedia: true, capabilityStatus: "requires_dataset", interactiveBehavior: "Carrossel real de banners do tenant com link e swipe." },
  hero_carousel: { category: "hero", rendererModule: "native-hero-views", requiredDatasets: ["banners"], supportsIndividualItemMedia: true, capabilityStatus: "live_wired", interactiveBehavior: "Slides editáveis com mídia, paginação, teclado e swipe." },
  split_banner: { category: "hero", rendererModule: "native-hero-views", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Duas regiões mídia/conteúdo com empilhamento responsivo." },
  flash_sale_hero: { category: "hero", rendererModule: "native-hero-views", requiredDatasets: ["hotOffers"], supportsIndividualItemMedia: true, capabilityStatus: "live_wired", interactiveBehavior: "Oferta real com deadline, countdown localizado e bloqueio após expiração." },
  announcement_bar: { category: "hero", rendererModule: "native-section-views", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "static_editorial", interactiveBehavior: "Faixa compacta clicável de aviso com link validado." },
  metamorphic_banner: { category: "hero", rendererModule: "native-hero-views", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Banner adaptativo com variantes de proporção e CTA." },
  landing_hero_immersive: { category: "hero", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Hero full-bleed imersivo com overlay e tipografia editorial." },
  landing_split_highlight_stack: { category: "hero", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Pilha split editorial de destaques." },
  landing_wave_dual_cards: { category: "hero", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Dupla de cards editoriais em onda." },
  landing_process_timeline: { category: "hero", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "static_editorial", interactiveBehavior: "Linha do tempo de etapas editáveis." },
  landing_platform_tabs: { category: "hero", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Showcase com abas interativas." },
  landing_intro_carousel: { category: "hero", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Carrossel introdutório split." },
  landing_checklist_illustration: { category: "hero", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Checklist editorial com ilustração." },
  landing_conversion_banner: { category: "hero", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "static_editorial", interactiveBehavior: "Banner de conversão com CTA validado." },
  video_section: { category: "hero", rendererModule: "native-section-views", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Player de vídeo seguro com poster." },
  // Navigation & Docks (P0 Individual Image Support)
  buttons_dock: { category: "navigation", rendererModule: "native-section-views", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "live_wired", interactiveBehavior: "Dock de botões/tiles com imagem individual e ação por item." },
  category_icon_grid: { category: "navigation", rendererModule: "native-section-views", requiredDatasets: ["products"], supportsIndividualItemMedia: true, capabilityStatus: "live_wired", interactiveBehavior: "Grade de categorias com imagem/ícone individual." },
  subcategory_pills: { category: "navigation", rendererModule: "native-section-views", requiredDatasets: ["products"], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Chips horizontais de filtragem." },
  bento_tetris_grid: { category: "navigation", rendererModule: "native-showcase-views", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Grade assimétrica Bento com spans editáveis." },
  mosaic_banners: { category: "navigation", rendererModule: "native-showcase-views", requiredDatasets: ["banners"], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Mosaico de banners independentes." },
  search_explore_bar: { category: "navigation", rendererModule: "native-section-views", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Barra de busca conectada ao catálogo/explorar." },
  // Commerce & Gastronomy
  product_rail: { category: "commerce", rendererModule: "app-sections-renderer", requiredDatasets: ["products"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Trilho horizontal de produtos reais com detalhe e carrinho." },
  product_grid: { category: "commerce", rendererModule: "app-sections-renderer", requiredDatasets: ["products"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Grade 2-4 colunas de produtos reais." },
  curated_hits_rail: { category: "commerce", rendererModule: "app-sections-renderer", requiredDatasets: ["products"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Trilho curado de produtos destaque." },
  category_items: { category: "commerce", rendererModule: "app-sections-renderer", requiredDatasets: ["products"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Produtos filtrados por categoria." },
  collection_items: { category: "commerce", rendererModule: "app-sections-renderer", requiredDatasets: ["products"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Produtos filtrados por coleção." },
  infinite_feed: { category: "commerce", rendererModule: "app-sections-renderer", requiredDatasets: ["products"], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Catálogo paginado com scroll infinito BFF." },
  delivery_menu: { category: "commerce", rendererModule: "app-sections-renderer", requiredDatasets: ["products"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Cardápio de delivery com modificadores e sacola." },
  food_menu_tabs: { category: "commerce", rendererModule: "app-sections-renderer", requiredDatasets: ["products"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Cardápio organizado em abas por categoria." },
  food_menu_streamlined: { category: "commerce", rendererModule: "app-sections-renderer", requiredDatasets: ["products"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Lista enxuta de pedidos rápidos." },
  chef_special_banner: { category: "commerce", rendererModule: "native-hero-views", requiredDatasets: ["products"], supportsIndividualItemMedia: true, capabilityStatus: "live_wired", interactiveBehavior: "Destaque de prato real com preço e ação de pedido." },
  table_order_comanda: { category: "commerce", rendererModule: "native-interactive-views", requiredDatasets: ["products"], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Comanda vinculada à mesa/sessão." },
  table_booking_card: { category: "commerce", rendererModule: "native-interactive-views", requiredDatasets: ["bookingResources"], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Reserva de mesa com data/hora/pessoas." },
  restaurant_hours_delivery: { category: "commerce", rendererModule: "native-interactive-views", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Horários estruturados com status aberto/fechado real." },
  coupons_grid: { category: "commerce", rendererModule: "app-sections-renderer", requiredDatasets: ["coupons"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Grade de cupons reais com copiar código." },
  gift_cards: { category: "commerce", rendererModule: "app-sections-renderer", requiredDatasets: ["giftCardProducts"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Cartões-presente reais do tenant." },
  promotional_flyers: { category: "commerce", rendererModule: "app-sections-renderer", requiredDatasets: ["flyers"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Encartes promocionais reais." },
  countdown_timer: { category: "conversion", rendererModule: "native-hero-views", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Cronômetro real sobre deadline persistido sem remontar o app." },
  hotpages: { category: "editorial", rendererModule: "native-showcase-views", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Vitrine editorial de páginas e campanhas com miniatura." },
  // Tourism (P0)
  tourism_cvc_dock: { category: "tourism", rendererModule: "app-sections-renderer", requiredDatasets: ["tourismItems"], supportsIndividualItemMedia: true, capabilityStatus: "live_wired", interactiveBehavior: "Dock de verticais de turismo conectado ao cotador OTA." },
  travel_api_quoter: { category: "tourism", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Cotador OTA multi-quartos real." },
  corporate_travel_cta: { category: "tourism", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Acesso ao concierge de viagens corporativas." },
  tourism_destinations_carousel: { category: "tourism", rendererModule: "app-sections-renderer", requiredDatasets: ["tourismItems"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Carrossel Explore de pacotes/destinos reais com detalhe e cotação." },
  tourism_quote_hero: { category: "tourism", rendererModule: "native-hero-views", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "live_wired", interactiveBehavior: "Hero com campos de origem/destino/datas abrindo o cotador OTA." },
  tourism_services_grid: { category: "tourism", rendererModule: "native-showcase-views", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "live_wired", interactiveBehavior: "Dock/Grid de ServiceTiles com upload individual de imagem e ação por item (P0 CVC)." },
  travel_hotel_slider: { category: "tourism", rendererModule: "native-interactive-views", requiredDatasets: ["tourismItems"], supportsIndividualItemMedia: true, capabilityStatus: "requires_dataset", interactiveBehavior: "Slider de hotéis reais com foto, local e cotação." },
  travel_itinerary_timeline: { category: "tourism", rendererModule: "native-section-views", requiredDatasets: ["tourismItems"], supportsIndividualItemMedia: false, capabilityStatus: "static_editorial", interactiveBehavior: "Roteiro dia a dia estruturado." },
  travel_package_hero: { category: "tourism", rendererModule: "native-hero-views", requiredDatasets: ["tourismItems"], supportsIndividualItemMedia: true, capabilityStatus: "live_wired", interactiveBehavior: "Hero de pacote com destino, datas, inclusões e cotação." },
  customer_travel_portal: { category: "tourism", rendererModule: "native-interactive-views", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Portal autenticado de viagens, vouchers e suporte." },
  // Services & Verticals
  featured_services: { category: "services", rendererModule: "app-sections-renderer", requiredDatasets: ["services"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Lista de serviços reais com agendamento." },
  booking_calendar: { category: "services", rendererModule: "native-interactive-views", requiredDatasets: ["bookingResources", "services"], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Seleção de data/horário conectada ao sheet de agendamento." },
  service_pricing_table: { category: "services", rendererModule: "native-showcase-views", requiredDatasets: ["services"], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Tabela semântica de serviços e preços responsiva." },
  specialist_team_grid: { category: "services", rendererModule: "native-showcase-views", requiredDatasets: ["bookingResources"], supportsIndividualItemMedia: true, capabilityStatus: "live_wired", interactiveBehavior: "Grade de especialistas reais com ação de agendamento." },
  shop_the_look_hotspots: { category: "commerce", rendererModule: "native-showcase-views", requiredDatasets: ["products"], supportsIndividualItemMedia: true, capabilityStatus: "live_wired", interactiveBehavior: "Hotspots posicionáveis acessíveis por teclado e lista." },
  size_guide_table: { category: "commerce", rendererModule: "native-showcase-views", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "static_editorial", interactiveBehavior: "Tabela semântica de medidas e unidades." },
  before_after_slider: { category: "services", rendererModule: "native-showcase-views", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Comparador antes/depois arrastável e via teclado." },
  property_features_grid: { category: "utility", rendererModule: "native-showcase-views", requiredDatasets: ["classifieds"], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Grade de atributos reais de imóvel." },
  classifieds_rail: { category: "commerce", rendererModule: "app-sections-renderer", requiredDatasets: ["classifieds"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Trilho de classificados reais com detalhe." },
  events_rail: { category: "services", rendererModule: "app-sections-renderer", requiredDatasets: ["events"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Lista de eventos reais com compra de ingresso/lote." },
  // Social & Editorial
  stories_ring: { category: "social", rendererModule: "native-section-views", requiredDatasets: ["stories"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Anel de stories reais com viewer." },
  social_stream: { category: "social", rendererModule: "native-section-views", requiredDatasets: ["posts"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Feed de publicações reais do tenant." },
  community_feed: { category: "social", rendererModule: "native-section-views", requiredDatasets: ["posts"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Feed comunitário real sem imagens sintéticas." },
  gallery_grid: { category: "editorial", rendererModule: "native-showcase-views", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Galeria com lightbox acessível." },
  media_gallery_carousel: { category: "editorial", rendererModule: "native-showcase-views", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Carrossel horizontal de mídias com legendas e lightbox." },
  mixed_media_spotlight: { category: "hero", rendererModule: "native-showcase-views", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Bloco misto combinando vídeo ou imagem, título, texto e CTA." },
  editorial_slider: { category: "hero", rendererModule: "native-showcase-views", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Slider editorial com slides individuais, navegação e CTA." },
  video_story_reel: { category: "editorial", rendererModule: "native-showcase-views", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Carrossel vertical de vídeos nativos com reprodução direta." },
  news_feed: { category: "editorial", rendererModule: "app-sections-renderer", requiredDatasets: ["posts"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Feed jornalístico real." },
  magazine_issues_rail: { category: "editorial", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Trilho de edições da revista digital." },
  magazine_next_issue_promo: { category: "editorial", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Prévia da próxima edição." },
  magazine_subscription_cta: { category: "editorial", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "CTA de assinatura editorial." },
  editorial_ad_banner: { category: "editorial", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Slot real do Ad Server editorial." },
  jobs_board: { category: "utility", rendererModule: "app-sections-renderer", requiredDatasets: ["jobs"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Mural de vagas reais com candidatura." },
  // Trust, Conversion & Utility
  reviews_showcase: { category: "social", rendererModule: "app-sections-renderer", requiredDatasets: ["reviews"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Avaliações aprovadas reais (omite se vazio)." },
  testimonial_carousel: { category: "social", rendererModule: "native-showcase-views", requiredDatasets: ["reviews"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Carrossel de depoimentos reais autorizados." },
  trust_badges: { category: "conversion", rendererModule: "native-showcase-views", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "static_editorial", interactiveBehavior: "Selos reais configurados pelo tenant." },
  reputation_score_header: { category: "social", rendererModule: "native-interactive-views", requiredDatasets: ["reviews"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Agregação verificada de avaliações reais (nunca inventada)." },
  faq_accordion: { category: "utility", rendererModule: "native-section-views", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "static_editorial", interactiveBehavior: "Acordeão acessível de perguntas frequentes." },
  lead_form: { category: "conversion", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Formulário BFF real via LeadFormRenderer." },
  survey_form: { category: "conversion", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Pesquisa BFF real via LeadFormRenderer." },
  contact_form: { category: "conversion", rendererModule: "native-interactive-views", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Formulário de contato com validação e envio ao atendimento." },
  newsletter_capture: { category: "conversion", rendererModule: "native-interactive-views", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Captura de e-mail com consentimento explícito." },
  contact_hours: { category: "utility", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Canais de atendimento, endereço e horários reais da empresa." },
  brand_story: { category: "editorial", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Bloco institucional da marca." },
  location_map_card: { category: "utility", rendererModule: "native-interactive-views", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Localização real com link externo explícito de rota." },
  custom_text_block: { category: "editorial", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "static_editorial", interactiveBehavior: "Texto livre editorial formatado." },
  highlight_cards: { category: "editorial", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: true, capabilityStatus: "static_editorial", interactiveBehavior: "Grade de cards de destaque com mídia individual." },
  custom_domain_cta: { category: "utility", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Instalação PWA / compartilhamento do app." },
  cms_collection_view: { category: "editorial", rendererModule: "app-sections-renderer", requiredDatasets: ["cmsCollections"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Renderização dinâmica de coleções CMS (cards_grid, carousel, list, table, calendar, timeline, kanban) apenas com itens públicos e publicados." },
  tinted_channel_rail: { category: "social", rendererModule: "app-sections-renderer", requiredDatasets: ["classifieds"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Trilho agrupado por origem/canal autorizado com fundo tonal e badges reais." },
  price_benchmark_meter: { category: "commerce", rendererModule: "app-sections-renderer", requiredDatasets: ["classifieds"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Comparativo real contra média da categoria/moeda (omite se amostra < 10)." },
  offer_ribbon_countdown: { category: "conversion", rendererModule: "native-hero-views", requiredDatasets: ["hotOffers"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Ofertas com faixa de destaque e validade real." },
  schedule_capacity_list: { category: "services", rendererModule: "native-interactive-views", requiredDatasets: ["bookingResources", "services"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Agenda por data com ocupação real e estado de reserva." },
  calendar_dots_view: { category: "services", rendererModule: "native-interactive-views", requiredDatasets: ["events", "bookingResources"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Calendário mensal/semanal com indicadores apenas para datas com programação real." },
  membership_pricing_cards: { category: "services", rendererModule: "native-showcase-views", requiredDatasets: ["services"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Planos de assinatura com preço real ou sob consulta e benefícios expansíveis." },
  programs_challenges_grid: { category: "editorial", rendererModule: "app-sections-renderer", requiredDatasets: ["cmsCollections"], supportsIndividualItemMedia: true, capabilityStatus: "requires_dataset", interactiveBehavior: "Programas, treinos, cursos e desafios com contagem real autorizada." },
  on_demand_video_library: { category: "editorial", rendererModule: "native-showcase-views", requiredDatasets: ["cmsCollections"], supportsIndividualItemMedia: true, capabilityStatus: "requires_dataset", interactiveBehavior: "Biblioteca de vídeos com verificação de entitlement e progresso persistido." },
  quick_shopping_list: { category: "commerce", rendererModule: "app-sections-renderer", requiredDatasets: ["products"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Checklist rápido conectado ao carrinho real do servidor." },
  installment_radio_list: { category: "commerce", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Seleção rádio transparente de parcelas reais cotadas no backend." },
  map_split_results: { category: "tourism", rendererModule: "native-interactive-views", requiredDatasets: ["classifieds", "tourismItems"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Mapa sincronizado com lista acessível e ranking explicável." },
  qr_pin_pass_card: { category: "utility", rendererModule: "native-interactive-views", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Credencial privada autenticada com QR opaco e PIN de 6 dígitos." },
  two_line_color_buttons: { category: "navigation", rendererModule: "native-section-views", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "static_editorial", interactiveBehavior: "Botões largos de 2 linhas com ícone, título e benefício." },
  invite_code_qr_row: { category: "utility", rendererModule: "native-interactive-views", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Código de convite copiável com QR Code real." },
  coupon_hero_copy: { category: "conversion", rendererModule: "app-sections-renderer", requiredDatasets: ["coupons"], supportsIndividualItemMedia: false, capabilityStatus: "requires_dataset", interactiveBehavior: "Cupom real copiável com validação de elegibilidade e validade." },
  web_to_app_sms_qr: { category: "utility", rendererModule: "app-sections-renderer", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Instalação do app via QR Code, link copiável e envio opcional." },
  ai_prompt_bar_footer: { category: "navigation", rendererModule: "native-interactive-views", requiredDatasets: [], supportsIndividualItemMedia: false, capabilityStatus: "live_wired", interactiveBehavior: "Prompt bar de assistente IA com chips rápidos e ações validadas." },
};

export const CANONICAL_SECTION_CONTRACTS: Record<BrandedAppSectionType, CanonicalSectionContract> =
  Object.fromEntries(
    BRANDED_APP_SECTION_TYPE_LIST.map((type) => [
      type,
      { type, ...DEFAULT_CONTRACTS[type] },
    ]),
  ) as Record<BrandedAppSectionType, CanonicalSectionContract>;

export function getCanonicalSectionContract(type: BrandedAppSectionType): CanonicalSectionContract {
  return CANONICAL_SECTION_CONTRACTS[type];
}

export function listAllCanonicalSectionContracts(): CanonicalSectionContract[] {
  return BRANDED_APP_SECTION_TYPE_LIST.map((t) => CANONICAL_SECTION_CONTRACTS[t]);
}
