/**
 * dynamic-section-coverage.ts — Mapa Auditável 29/29 dos componentes de
 * src/components/commerce/dynamic-sections/ sem mapeamento 1:1 literal no registry (Onda 5).
 * REGRA: Zero criação de componentes duplicados. Cada item declara explicitamente
 * se é alias de seção canônica existente, widget de portal privado ou módulo composto.
 */

import type { BrandedAppSectionType } from "@/types/branded-app";

export type DynamicSectionDisposition =
  | "alias_of_canonical"
  | "portal_private_widget"
  | "composite_route_module";

export interface DynamicSectionCoverageEntry {
  fileBase: string;
  disposition: DynamicSectionDisposition;
  canonicalTarget: BrandedAppSectionType | "customer_travel_portal" | "jobs_board" | "reputation_score_header" | "store_profile";
  requiresAuth: boolean;
  notes: string;
}

export const DYNAMIC_SECTION_COVERAGE_29: readonly DynamicSectionCoverageEntry[] = [
  { fileBase: "bento-grid", disposition: "alias_of_canonical", canonicalTarget: "bento_tetris_grid", requiresAuth: false, notes: "Mesmo contrato visual Bento." },
  { fileBase: "biolink-sections", disposition: "alias_of_canonical", canonicalTarget: "buttons_dock", requiresAuth: false, notes: "Botões e links públicos." },
  { fileBase: "careers-application-form", disposition: "alias_of_canonical", canonicalTarget: "lead_form", requiresAuth: false, notes: "Usa motor universal de formulários." },
  { fileBase: "careers-hero-banner", disposition: "alias_of_canonical", canonicalTarget: "jobs_board", requiresAuth: false, notes: "Cabeçalho do módulo de vagas." },
  { fileBase: "careers-job-filters", disposition: "alias_of_canonical", canonicalTarget: "jobs_board", requiresAuth: false, notes: "Filtros internos de jobs_board." },
  { fileBase: "careers-job-grid", disposition: "alias_of_canonical", canonicalTarget: "jobs_board", requiresAuth: false, notes: "Grade paginada de vagas." },
  { fileBase: "dynamic-booking-hero", disposition: "alias_of_canonical", canonicalTarget: "booking_calendar", requiresAuth: false, notes: "Hero conectado a booking_services." },
  { fileBase: "dynamic-product-carousel", disposition: "alias_of_canonical", canonicalTarget: "product_rail", requiresAuth: false, notes: "Trilho horizontal de produtos reais." },
  { fileBase: "event-rail", disposition: "alias_of_canonical", canonicalTarget: "events_rail", requiresAuth: false, notes: "Singular/plural da mesma seção." },
  { fileBase: "image-hotspots", disposition: "alias_of_canonical", canonicalTarget: "shop_the_look_hotspots", requiresAuth: false, notes: "Hotspots clicáveis sobre imagem." },
  { fileBase: "info-cards", disposition: "alias_of_canonical", canonicalTarget: "highlight_cards", requiresAuth: false, notes: "Cards de destaque editoriais." },
  { fileBase: "ingredient-spotlight", disposition: "alias_of_canonical", canonicalTarget: "chef_special_banner", requiresAuth: false, notes: "Destaque gastronômico/receita." },
  { fileBase: "office-contract-viewer", disposition: "portal_private_widget", canonicalTarget: "customer_travel_portal", requiresAuth: true, notes: "Visualizador privado de contrato do titular." },
  { fileBase: "portal-appointments-widget", disposition: "portal_private_widget", canonicalTarget: "customer_travel_portal", requiresAuth: true, notes: "Agendamentos privados do cliente." },
  { fileBase: "portal-carnes-bills-widget", disposition: "portal_private_widget", canonicalTarget: "customer_travel_portal", requiresAuth: true, notes: "Parcelas/carnês privados do cliente." },
  { fileBase: "portal-contracts-widget", disposition: "portal_private_widget", canonicalTarget: "customer_travel_portal", requiresAuth: true, notes: "Contratos privados do cliente." },
  { fileBase: "portal-orders-rentals-widget", disposition: "portal_private_widget", canonicalTarget: "customer_travel_portal", requiresAuth: true, notes: "Pedidos e locações do cliente." },
  { fileBase: "product-carousel", disposition: "alias_of_canonical", canonicalTarget: "product_rail", requiresAuth: false, notes: "Alias direto de product_rail." },
  { fileBase: "reputation-badges-strip", disposition: "alias_of_canonical", canonicalTarget: "trust_badges", requiresAuth: false, notes: "Selos reais de reputação." },
  { fileBase: "reputation-complaint-modal", disposition: "portal_private_widget", canonicalTarget: "reputation_score_header", requiresAuth: true, notes: "Modal autenticado de reclamação." },
  { fileBase: "reputation-timeline-feed", disposition: "alias_of_canonical", canonicalTarget: "reputation_score_header", requiresAuth: false, notes: "Histórico público sanitizado." },
  { fileBase: "rich-text", disposition: "alias_of_canonical", canonicalTarget: "custom_text_block", requiresAuth: false, notes: "Bloco de texto formatado sanitizado." },
  { fileBase: "routine-steps", disposition: "alias_of_canonical", canonicalTarget: "travel_itinerary_timeline", requiresAuth: false, notes: "Sequência ordenada (rotinas/treinos/itinerário)." },
  { fileBase: "social-grid", disposition: "alias_of_canonical", canonicalTarget: "social_stream", requiresAuth: false, notes: "Grade de publicações reais." },
  { fileBase: "store-contact", disposition: "alias_of_canonical", canonicalTarget: "contact_hours", requiresAuth: false, notes: "Canais de atendimento reais." },
  { fileBase: "store-hours", disposition: "alias_of_canonical", canonicalTarget: "contact_hours", requiresAuth: false, notes: "Horários reais da empresa." },
  { fileBase: "store-profile-hero", disposition: "composite_route_module", canonicalTarget: "store_profile", requiresAuth: false, notes: "Renderizado pelo AppChromeHeader (cover_profile / social_cover_actions)." },
  { fileBase: "timeline-history", disposition: "alias_of_canonical", canonicalTarget: "travel_itinerary_timeline", requiresAuth: false, notes: "Timeline datada reutilizável." },
  { fileBase: "travel-product-detail", disposition: "composite_route_module", canonicalTarget: "travel_package_hero", requiresAuth: false, notes: "Página de detalhe de pacote/experiência." },
] as const;
