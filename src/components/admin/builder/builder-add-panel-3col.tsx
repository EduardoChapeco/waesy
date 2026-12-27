import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import { X, Search, Plus, ImageIcon, ShoppingBag, AlignLeft, Star, Zap, LayoutTemplate, ArrowLeft, ArrowRight, Film, Plane, Flame, Calendar, UtensilsCrossed, Shirt, Home, Link2, HelpCircle, Clock, Layers, MapPin, Route, Landmark, Map, Tags, Timer, FileText, ChevronDown, CheckSquare, MousePointer2, CreditCard, DollarSign, MessageCircle, Briefcase, Table as TableIcon, ClipboardList, Images } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { sectionTemplates } from "@/lib/builder/section-templates";
import type { SectionTemplate } from "@/lib/builder/builder-types";

export interface BuilderAddPanel3ColProps {
 isOpen: boolean;
 onClose: () => void;
 onSelectTemplate: (template: SectionTemplate) => void;
 onInsertSingleBlock: (blockType: string) => void;
 storeNiche?: string | null;
}

export interface CategoryDefinition {
 id: string;
 label: string;
 icon: any;
 subcategories: {
 id: string;
 label: string;
 icon?: any;
 templateIds: string[];
 }[];
}

export const TEMPLATE_CATEGORY_LABELS: Record<string, string> = {
 commerce: "Vitrine",
 hero: "Destaque",
 tourism: "Turismo",
 gastronomy: "Gastronomia",
 fashion: "Moda",
 services: "Serviços",
 real_estate: "Imóveis",
 biolink: "BioLink",
 conversion: "Conversão",
 media: "Mídia",
 content: "Editorial",
 social: "Social",
};

export function formatTemplateCategoryLabel(rawCategory?: string | null): string {
 const key = String(rawCategory || "").trim().toLowerCase();
 return TEMPLATE_CATEGORY_LABELS[key] || "Seção";
}

export const CATEGORY_TREE: CategoryDefinition[] = [
 {
 id: "hero",
 label: "Faixas e Heros",
 icon: ImageIcon,
 subcategories: [
 { id: "hero_destaque", label: "Em Destaque", templateIds: ["landing_hero_immersive_tpl", "dynamic_booking_hero", "hero_carousel", "split_banner", "flash_sale_hero"] },
 { id: "hero_classico", label: "Clássico", templateIds: ["hero_carousel", "split_banner"] },
 { id: "hero_anuncio", label: "Avisos e Topo", templateIds: ["announcement_bar"] },
 ],
 },
 {
 id: "products",
 label: "Vitrine e Produtos",
 icon: ShoppingBag,
 subcategories: [
 { id: "prod_hits", label: "Mais Vendidos", templateIds: ["curated_hits_rail", "dynamic_product_carousel", "product_carousel"] },
 { id: "prod_grid", label: "Grade de Produtos", templateIds: ["product_grid", "product_carousel"] },
 { id: "prod_carousel", label: "Carrosséis", templateIds: ["dynamic_product_carousel", "product_carousel"] },
 { id: "prod_categories", label: "Categorias e Coleções", templateIds: ["category_icon_grid", "category_cards_grid", "featured_collection_banner"] },
 ],
 },
 {
 id: "tourism",
 label: "Turismo e Viagens",
 icon: Plane,
 subcategories: [
 { id: "tourism_cotacao", label: "Busca e Cotação", templateIds: ["dynamic_booking_hero", "tourism_quote_hero", "tourism_services_grid"] },
 { id: "tourism_destinos", label: "Destinos e Pacotes", templateIds: ["dynamic_product_carousel", "tourism_destinations_carousel", "category_icon_grid"] },
 { id: "tourism_roteiros", label: "Roteiros e Vouchers", templateIds: ["travel_product_detail", "customer_travel_portal", "tourism_itinerary_timeline", "tourism_traveler_info"] },
 ],
 },
 {
 id: "gastronomy",
 label: "Gastronomia e Food",
 icon: UtensilsCrossed,
 subcategories: [
 { id: "gastro_streamlined", label: "Cardápio Rápido", templateIds: ["food_menu_streamlined", "food_menu_tabs"] },
 { id: "gastro_menu", label: "Cardápio por Abas", templateIds: ["food_menu_tabs", "chef_special_banner"] },
 { id: "gastro_comanda", label: "Comanda na Mesa", templateIds: ["table_order_comanda"] },
 { id: "gastro_special", label: "Prato do Chef", templateIds: ["chef_special_banner"] },
 { id: "gastro_hours", label: "Horários e Delivery", templateIds: ["restaurant_hours_delivery", "table_booking_card"] },
 { id: "gastro_reserva", label: "Reserva de Mesa", templateIds: ["table_booking_card"] },
 ],
 },
 {
 id: "fashion",
 label: "Moda e Lookbook",
 icon: Shirt,
 subcategories: [
 { id: "fashion_look", label: "Shop the Look", templateIds: ["shop_the_look_hotspots", "lookbook_masonry"] },
 { id: "fashion_sizes", label: "Guia de Medidas", templateIds: ["size_guide_table"] },
 { id: "fashion_gallery", label: "Mural de Estilo", templateIds: ["lookbook_masonry", "gallery_grid"] },
 ],
 },
 {
 id: "services",
 label: "Serviços e Clínicas",
 icon: Calendar,
 subcategories: [
 { id: "serv_pricing", label: "Tabela de Preços", templateIds: ["service_pricing_table", "service_catalog_list"] },
 { id: "serv_team", label: "Equipe Especialista", templateIds: ["specialist_team_grid"] },
 { id: "serv_booking", label: "Agendamento Online", templateIds: ["booking_calendar"] },
 ],
 },
 {
 id: "real_estate",
 label: "Imóveis e Corretores",
 icon: Home,
 subcategories: [
 { id: "re_features", label: "Ficha do Imóvel", templateIds: ["property_features_grid", "property_schedule_visit"] },
 { id: "re_tour", label: "Tour e Galeria", templateIds: ["property_virtual_tour", "gallery_grid"] },
 { id: "re_contact", label: "Agendar Visita", templateIds: ["property_schedule_visit"] },
 ],
 },
 {
 id: "biolink",
 label: "BioLink e Social",
 icon: Link2,
 subcategories: [
 { id: "bio_profile", label: "Perfil e Destaque", templateIds: ["biolink_profile_header", "biolink_featured_product"] },
 { id: "bio_links", label: "Botões e Links", templateIds: ["biolink_action_buttons", "biolink_pix_card"] },
 { id: "bio_pix", label: "Pagamento Pix", templateIds: ["biolink_pix_card"] },
 ],
 },
 {
 id: "conversion",
 label: "Ofertas e Campanhas",
 icon: Flame,
 subcategories: [
 { id: "conv_flash", label: "Oferta Relâmpago", templateIds: ["flash_sale_hero", "countdown_timer"] },
 { id: "conv_faq", label: "Perguntas Frequentes", templateIds: ["faq_accordion"] },
 ],
 },
 {
 id: "media",
 label: "Galeria e Mídia",
 icon: Film,
 subcategories: [
 { id: "media_video", label: "Vídeo Imersivo", templateIds: ["video_section"] },
 { id: "media_galeria", label: "Mural de Fotos", templateIds: ["gallery_grid"] },
 { id: "media_comparador", label: "Antes e Depois", templateIds: ["before_after_slider"] },
 { id: "media_stories", label: "Stories no Topo", templateIds: ["stories_ring"] },
 ],
 },
 {
 id: "content",
 label: "Conteúdo e Layout",
 icon: AlignLeft,
 subcategories: [
 { id: "content_rich", label: "Texto Editorial", templateIds: ["rich_text"] },
 { id: "content_bento", label: "Grade Bento", templateIds: ["bento_grid"] },
 { id: "content_passos", label: "Passo a Passo", templateIds: ["routine_steps"] },
 { id: "content_location", label: "Localização e Mapa", templateIds: ["location_map_card"] },
 ],
 },
 {
 id: "blocos",
 label: "Blocos Individuais",
 icon: Layers,
 subcategories: [
 { id: "blocos_viagem", label: "Viagem e Turismo", templateIds: [] },
 { id: "blocos_negocios", label: "Negócios e Vitrine", templateIds: [] },
 { id: "blocos_basico", label: "Básicos e Utilitários", templateIds: [] },
 { id: "blocos_jornalismo", label: "Portal de Notícias", templateIds: [] },
 ],
 },
 {
 id: "social",
 label: "Social e Provas",
 icon: Star,
 subcategories: [
 { id: "social_reviews", label: "Depoimentos", templateIds: ["testimonial_carousel"] },
 { id: "social_conversion", label: "Conversão & Landings", templateIds: ["landing_split_highlight_tpl", "landing_wave_dual_tpl", "landing_platform_tabs_tpl", "landing_process_timeline_tpl", "landing_inline_statement_tpl", "landing_alert_modal_tpl"] },
 { id: "social_news", label: "Captura de Leads", templateIds: ["newsletter_capture"] },
 ],
 },
];

export function resolvePriorityCategoryForNiche(storeNiche?: string | null): string {
 const normalized = String(storeNiche || "")
 .trim()
 .toLowerCase()
 .normalize("NFD")
 .replace(/[\u0300-\u036f]/g, "");

 if (!normalized) return "hero";
 if (/(tourism|turism|viag|excurs|agencia|hotel|pousada|receptivo|resort)/.test(normalized)) {
 return "tourism";
 }
 if (/(service|servic|clinic|saude|estetic|beleza|salao|beauty_salon|barbear|barbershop|aesthetics|healthcare|dental|psychology|vet_petshop|advoc|law_firm|accounting|consultor|oficina|automotive|academia|pet)/.test(normalized)) {
 return "services";
 }
 if (/(gastron|food|restaurante|delivery|lanchon|hamburg|pizza|padaria|cafe|\bbar\b|acai)/.test(normalized)) {
 return "gastronomy";
 }
 if (/(fashion|moda|vestuario|roupa|calcado|joia|acessorio)/.test(normalized)) {
 return "fashion";
 }
 if (/(real_estate|imove|imobil|corretor|construc)/.test(normalized)) {
 return "real_estate";
 }
 if (/(biolink|creator|criador|influenc|artista)/.test(normalized)) {
 return "biolink";
 }
 if (/(commerce|varejo|loja|ecommerce|supermercado|mercado|farmacia|eletronico|autopeca|retail|store)/.test(normalized)) {
 return "products";
 }
 return "hero";
}

const EXCLUSIVE_VERTICAL_CATEGORY_IDS = new Set([
 "tourism",
 "gastronomy",
 "fashion",
 "services",
 "real_estate",
]);

export function isBuilderCategoryAllowedForNiche(
 categoryId: string,
 storeNiche?: string | null,
): boolean {
 const normalized = String(storeNiche || "")
  .trim()
  .toLowerCase()
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "");
 if (!normalized || normalized === "generic" || normalized === "all" || normalized === "master") {
  return true;
 }
 const priority = resolvePriorityCategoryForNiche(storeNiche);
 if (EXCLUSIVE_VERTICAL_CATEGORY_IDS.has(categoryId)) {
  if (categoryId === "fashion" && priority === "products") return true;
  return categoryId === priority;
 }
 return true;
}

export function isBuilderSubcategoryAllowedForNiche(
 subcategoryId: string,
 storeNiche?: string | null,
): boolean {
 const normalized = String(storeNiche || "")
  .trim()
  .toLowerCase()
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "");
 if (!normalized || normalized === "generic" || normalized === "all" || normalized === "master") {
  return true;
 }
 const priority = resolvePriorityCategoryForNiche(storeNiche);
 if (subcategoryId === "blocos_viagem" || subcategoryId === "viagem") {
  return priority === "tourism";
 }
 if (subcategoryId === "blocos_jornalismo" || subcategoryId === "jornalismo") {
  return true;
 }
 return true;
}

export function getOrderedCategoriesForNiche(storeNiche?: string | null): CategoryDefinition[] {
 const filteredTree = CATEGORY_TREE.filter((c) => isBuilderCategoryAllowedForNiche(c.id, storeNiche)).map((c) => ({
  ...c,
  subcategories: c.subcategories.filter((sub) => isBuilderSubcategoryAllowedForNiche(sub.id, storeNiche)),
 })).filter((c) => c.subcategories.length > 0);

 const priorityId = resolvePriorityCategoryForNiche(storeNiche);
 const priorityCat = filteredTree.find((c) => c.id === priorityId);
 if (!priorityCat || filteredTree[0]?.id === priorityId) {
  return filteredTree;
 }
 return [priorityCat, ...filteredTree.filter((c) => c.id !== priorityId)];
}

export type SectionWireframeKind =
 | "hero"
 | "product_carousel"
 | "food_menu"
 | "bento_grid"
 | "testimonials"
 | "biolink"
 | "tourism_quote"
 | "announcement"
 | "editorial";

export function resolveSectionWireframeKind(
 templateId: string,
 category?: string | null,
): SectionWireframeKind {
 const id = String(templateId || "").toLowerCase();
 const cat = String(category || "").toLowerCase();

 if (id.includes("announcement")) return "announcement";
 if (id.includes("tourism") || id.includes("booking_hero") || id.includes("travel_")) return "tourism_quote";
 if (id.includes("food_menu") || id.includes("table_order") || id.includes("chef_special") || id.includes("restaurant_") || id.includes("table_booking") || cat === "gastronomy") {
 return "food_menu";
 }
 if (id.includes("biolink")) return "biolink";
 if (id.includes("bento") || id.includes("gallery") || id.includes("lookbook") || id.includes("hotspot") || id.includes("before_after") || id.includes("virtual_tour")) {
 return "bento_grid";
 }
 if (id.includes("testimonial") || id.includes("faq") || id.includes("newsletter") || cat === "social") {
 return "testimonials";
 }
 if (id.includes("product") || id.includes("hits") || id.includes("category_") || id.includes("collection") || id.includes("pricing") || id.includes("service_catalog")) {
 return "product_carousel";
 }
 if (id.includes("hero") || id.includes("banner") || id.includes("video") || id.includes("countdown") || id.includes("stories")) {
 return "hero";
 }
 if (cat === "tourism") return "tourism_quote";
 return "editorial";
}

function SectionWireframePreview({ kind }: { kind: SectionWireframeKind }) {
 switch (kind) {
 case "tourism_quote":
 return (
 <div className="w-full h-full p-3 flex flex-col justify-between gap-2" aria-hidden="true">
 <div className="flex items-center gap-1">
 <span className="h-2.5 w-10 rounded-full bg-primary/70" />
 <span className="h-2.5 w-8 rounded-full bg-muted-foreground/25" />
 <span className="h-2.5 w-9 rounded-full bg-muted-foreground/25" />
 </div>
 <div className="flex items-end gap-1 bg-background/80 rounded-lg p-2">
 <div className="flex-1 min-w-0 space-y-1">
 <div className="h-1.5 w-8 rounded bg-muted-foreground/30" />
 <div className="h-2.5 w-full rounded bg-muted" />
 </div>
 <div className="flex-1 min-w-0 space-y-1">
 <div className="h-1.5 w-8 rounded bg-muted-foreground/30" />
 <div className="h-2.5 w-full rounded bg-muted" />
 </div>
 <div className="w-14 shrink-0">
 <div className="h-5 w-full rounded-md bg-primary/80" />
 </div>
 </div>
 <div className="flex items-center gap-2">
 <span className="h-2 w-12 rounded-full bg-muted-foreground/20" />
 <span className="h-2 w-14 rounded-full bg-muted-foreground/20" />
 <span className="h-2 w-10 rounded-full bg-muted-foreground/20" />
 </div>
 </div>
 );

 case "hero":
 return (
 <div className="w-full h-full p-3 flex gap-2 items-center" aria-hidden="true">
 <div className="w-3/5 min-w-0 space-y-2">
 <div className="h-2 w-12 rounded-full bg-primary/40" />
 <div className="h-3 w-full rounded bg-foreground/25" />
 <div className="h-2 w-4/5 rounded bg-muted-foreground/25" />
 <div className="h-5 w-16 rounded-md bg-primary/80" />
 </div>
 <div className="w-2/5 h-full rounded-lg bg-muted-foreground/15 flex items-center justify-center shrink-0">
 <ImageIcon className="size-5 text-muted-foreground/50" />
 </div>
 </div>
 );

 case "product_carousel":
 return (
 <div className="w-full h-full p-3 flex gap-2" aria-hidden="true">
 {[0, 1, 2].map((idx) => (
 <div key={idx} className="flex-1 min-w-0 rounded-md bg-background/85 p-1 flex flex-col justify-between gap-1">
 <div className="h-10 w-full rounded bg-muted-foreground/15" />
 <div className="h-1.5 w-4/5 rounded bg-foreground/25" />
 <div className="h-2 w-3/5 rounded bg-primary/65" />
 </div>
 ))}
 </div>
 );

 case "food_menu":
 return (
 <div className="w-full h-full p-3 flex flex-col justify-between gap-2" aria-hidden="true">
 <div className="flex items-center gap-1">
 <span className="h-2.5 w-10 rounded-full bg-primary/70" />
 <span className="h-2.5 w-10 rounded-full bg-muted-foreground/20" />
 <span className="h-2.5 w-10 rounded-full bg-muted-foreground/20" />
 </div>
 <div className="space-y-1">
 {[0, 1].map((row) => (
 <div key={row} className="flex items-center gap-2 rounded-md bg-background/85 p-1">
 <div className="size-6 rounded bg-muted-foreground/20 shrink-0" />
 <div className="flex-1 space-y-1 min-w-0">
 <div className="h-1.5 w-3/4 rounded bg-foreground/25" />
 <div className="h-1.5 w-1/2 rounded bg-muted-foreground/20" />
 </div>
 <div className="h-3 w-8 rounded bg-primary/50 shrink-0" />
 </div>
 ))}
 </div>
 </div>
 );

 case "bento_grid":
 return (
 <div className="w-full h-full p-3 flex gap-2" aria-hidden="true">
 <div className="w-1/2 h-full rounded-lg bg-primary/15 p-2 flex flex-col justify-end gap-1">
 <div className="h-2 w-3/4 rounded bg-foreground/25" />
 <div className="h-1.5 w-1/2 rounded bg-muted-foreground/30" />
 </div>
 <div className="w-1/2 flex flex-col gap-2 h-full">
 <div className="flex-1 rounded-lg bg-background/85 p-2 flex items-center gap-2">
 <div className="size-4 rounded bg-primary/40 shrink-0" />
 <div className="h-2 flex-1 rounded bg-muted-foreground/25" />
 </div>
 <div className="flex-1 rounded-lg bg-background/85 p-2 flex items-center gap-2">
 <div className="size-4 rounded bg-muted-foreground/30 shrink-0" />
 <div className="h-2 flex-1 rounded bg-muted-foreground/25" />
 </div>
 </div>
 </div>
 );

 case "testimonials":
 return (
 <div className="w-full h-full p-3 grid grid-cols-2 gap-2 items-center" aria-hidden="true">
 {[0, 1].map((idx) => (
 <div key={idx} className="rounded-lg bg-background/85 p-2 space-y-2 h-full flex flex-col justify-between">
 <div className="flex items-center gap-2">
 <div className="size-5 rounded-full bg-primary/30 shrink-0" />
 <div className="h-2 w-12 rounded bg-foreground/25" />
 </div>
 <div className="space-y-1">
 <div className="h-1.5 w-full rounded bg-muted-foreground/25" />
 <div className="h-1.5 w-4/5 rounded bg-muted-foreground/20" />
 </div>
 <div className="flex gap-1">
 {[0, 1, 2, 3, 4].map((s) => (
 <span key={s} className="size-1.5 rounded-full bg-primary/70" />
 ))}
 </div>
 </div>
 ))}
 </div>
 );

 case "biolink":
 return (
 <div className="w-full h-full p-3 flex flex-col items-center justify-center gap-2" aria-hidden="true">
 <div className="size-7 rounded-full bg-primary/30" />
 <div className="h-2 w-16 rounded bg-foreground/25" />
 <div className="w-3/4 space-y-1">
 <div className="h-3.5 w-full rounded-full bg-primary/70" />
 <div className="h-3.5 w-full rounded-full bg-background/90" />
 </div>
 </div>
 );

 case "announcement":
 return (
 <div className="w-full h-full p-3 flex flex-col justify-center gap-2" aria-hidden="true">
 <div className="h-7 w-full rounded-lg bg-primary/80 px-3 flex items-center justify-between">
 <div className="h-2 w-1/2 rounded bg-primary-foreground/80" />
 <div className="h-3.5 w-10 rounded-full bg-primary-foreground/90" />
 </div>
 <div className="h-10 w-full rounded-lg bg-background/70" />
 </div>
 );

 case "editorial":
 default:
 return (
 <div className="w-full h-full p-3 flex flex-col justify-center gap-2" aria-hidden="true">
 <div className="h-2.5 w-2/5 rounded bg-foreground/25" />
 <div className="space-y-1">
 <div className="h-1.5 w-full rounded bg-muted-foreground/25" />
 <div className="h-1.5 w-11/12 rounded bg-muted-foreground/20" />
 <div className="h-1.5 w-3/4 rounded bg-muted-foreground/20" />
 </div>
 <div className="flex items-center gap-2 pt-1">
 <div className="h-4 w-14 rounded bg-primary/70" />
 <div className="h-4 w-12 rounded bg-muted-foreground/20" />
 </div>
 </div>
 );
 }
}

// ── Catálogo de Blocos Individuais transplantado de cloudblock/BlockLibrary.tsx ──
// Fonte: projetos-referencias/cloudblock/src/components/editor/BlockLibrary.tsx
// Adaptação: usa onInsertSingleBlock do editor Waesy ao invés de useEditor() do cloudblock

interface SingleBlockDef {
 type: string;
 icon: any;
 label: string;
 template: Record<string, any>;
}

const SINGLE_BLOCKS: Record<"viagem" | "negocios" | "basico" | "jornalismo", SingleBlockDef[]> = {
 viagem: [
  { type: "itinerary", icon: Route, label: "Roteiro Completo", template: { title: "Meu Roteiro", destination: "Rio de Janeiro", startDate: new Date().toISOString(), endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), travelersCount: 2, showMap: true, mapCenter: { lat: -22.9068, lng: -43.1729 }, mapZoom: 12, days: [{ id: crypto.randomUUID(), dayNumber: 1, title: "Chegada e Exploração", description: "Primeiro dia na cidade", activities: [] }] } },
  { type: "destinationHeader", icon: MapPin, label: "Info Destino", template: { name: "Nome do Destino", country: "País", backgroundImage: "", temperature: [{ day: "SEG", value: "28°" }, { day: "TER", value: "29°" }] } },
  { type: "daySection", icon: Calendar, label: "Dia do Roteiro", template: { dayNumber: 1, title: "Chegada", description: "Descrição das atividades." } },
  { type: "attractionCard", icon: Landmark, label: "Card de Atração", template: { title: "Ponto Turístico", subtitle: "Localização", imageUrl: "" } },
  { type: "map", icon: Map, label: "Mapa", template: { address: "Digite o endereço", zoom: 15 } },
  { type: "transport", icon: Plane, label: "Voo/Transporte", template: { title: "Detalhes do Transporte", transportType: "aereo", tripType: "ida-volta", origin: "Origem", destination: "Destino", company: "Cia Aérea", departureTime: "08:00 - 10:00", returnOrigin: "Destino", returnDestination: "Origem", returnTime: "18:00 - 20:00" } },
  { type: "review", icon: Star, label: "Avaliações", template: { title: "Cliente Satisfeito", comment: "Viagem incrível!", rating: 5, authorImage: "", imageShape: "circle" } },
  { type: "highlightCard", icon: Star, label: "Card de Destaque", template: { title: "Nome do Destaque", description: "Hotel, restaurante ou atração.", rating: 4, imageUrl: "", buttonText: "Ver Ofertas", buttonLink: "#" } },
  { type: "thingsToDo", icon: Images, label: "O que Fazer", template: { title: "O que Fazer", items: [{ id: "1", name: "Ponto Turístico 1", imageUrl: "", description: "Descrição", price: "R$ 85,00", link: "" }] } },
 ],
 negocios: [
  { type: "product", icon: ShoppingBag, label: "Produto", template: { name: "Nome do Produto", description: "Descrição do produto", price: 0, image_url: "", stock: 0 } },
  { type: "service", icon: Briefcase, label: "Serviço", template: { name: "Nome do Serviço", description: "Descrição do serviço", price: 15000, duration_minutes: 60, image_url: "" } },
  { type: "chatWidget", icon: MessageCircle, label: "Chat Widget", template: { welcomeMessage: "Olá! Como posso ajudar?", position: "bottom-right", primaryColor: "var(--primary)" } },
  { type: "quotation", icon: ClipboardList, label: "Formulário de Cotação", template: { title: "Solicite sua Cotação", description: "Escolha o tipo de serviço", quotationTypes: [{ id: "1", type: "passagem_aerea", icon: "plane", label: "Passagem Aérea", enabled: true }, { id: "2", type: "cruzeiro", icon: "ship", label: "Cruzeiro", enabled: true }, { id: "3", type: "viagem_terrestre", icon: "car", label: "Viagem Terrestre", enabled: true }, { id: "4", type: "visto", icon: "file-text", label: "Visto", enabled: true }, { id: "5", type: "seguro_viagem", icon: "shield", label: "Seguro Viagem", enabled: true }, { id: "6", type: "passeios", icon: "map", label: "Passeios", enabled: true }], customFields: [], successMessage: "Cotação enviada! Entraremos em contato em breve.", buttonText: "Enviar Cotação" } },
  { type: "faq", icon: HelpCircle, label: "FAQ", template: { title: "Perguntas Frequentes", items: [{ id: "1", question: "Como funciona o processo de reserva?", answer: "Resposta detalhada aqui..." }, { id: "2", question: "Quais formas de pagamento são aceitas?", answer: "Resposta detalhada aqui..." }] } },
  { type: "pricing", icon: DollarSign, label: "Preços / Pacote", template: { title: "Pacote Completo", price: "999", currency: "R$", period: "pessoa", operatorImage: "", installments: 12, installmentValue: "83,25", installmentDescription: "sem juros", paymentMethods: { creditCard: true, debitCard: false, boleto: true, pix: true }, features: ["Passagens aéreas", "Hotel 4 estrelas", "Café da manhã"] } },
  { type: "hours", icon: Clock, label: "Horários", template: { title: "Horário de Funcionamento", schedule: [{ day: "Seg-Sex", hours: "9:00 - 18:00" }, { day: "Sáb", hours: "10:00 - 14:00" }] } },
  { type: "tags", icon: Tags, label: "Tags", template: { tags: ["Wi-Fi Grátis", "Pet Friendly", "Estacionamento"] } },
  { type: "payment", icon: CreditCard, label: "Pagamento PIX", template: { buttonText: "Realizar Pagamento", pixKey: "", entityType: "order", entityId: "" } },
 ],
 basico: [
  { type: "banner", icon: ImageIcon, label: "Banner", template: { title: "Título do Banner", subtitle: "Subtítulo descritivo", buttonText: "Saiba Mais", buttonLink: "#", backgroundColor: "var(--primary)", backgroundImage: "" } },
  { type: "text", icon: AlignLeft, label: "Texto Livre", template: { content: "Digite seu texto aqui..." } },
  { type: "imageUpload", icon: ImageIcon, label: "Imagem Principal", template: { title: "Título Principal", imageUrl: "", buttonText: "Upload" } },
  { type: "stories", icon: Images, label: "Stories", template: { stories: [{ id: "1", type: "image", url: "", thumbnail: "", title: "Story 1" }, { id: "2", type: "image", url: "", thumbnail: "", title: "Story 2" }] } },
  { type: "links", icon: Link2, label: "Links Bio", template: { links: [{ id: "1", text: "Meu Link 1", url: "https://example.com", icon: "" }, { id: "2", text: "Meu Link 2", url: "https://example.com", icon: "" }] } },
  { type: "video", icon: Film, label: "Vídeo", template: { title: "Meu Vídeo", videoUrl: "", youtubeUrl: "", vimeoUrl: "", thumbnail: "", autoplay: false } },
  { type: "carousel", icon: Images, label: "Carrossel", template: { title: "Galeria", items: [{ id: "1", imageUrl: "", title: "Item 1", description: "Descrição", link: "" }, { id: "2", imageUrl: "", title: "Item 2", description: "Descrição", link: "" }], style: "cards" } },
  { type: "buttons", icon: Zap, label: "Botões", template: { buttons: [{ id: "1", text: "Botão 1", url: "https://example.com", variant: "primary" }], layout: "vertical" } },
  { type: "gallery", icon: Images, label: "Galeria", template: { images: ["", "", ""] } },
  { type: "form", icon: FileText, label: "Formulário", template: { title: "Peça sua cotação", nameLabel: "Digite seu nome", buttonText: "Enviar", termsText: "Aceito os termos e condições" } },
  { type: "countdown", icon: Timer, label: "Contador Regressivo", template: { title: "A OFERTA TERMINA EM", endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), backgroundColor: "var(--destructive)" } },
  { type: "divider", icon: AlignLeft, label: "Divisor", template: { style: "line", spacing: "md" } },
  { type: "table", icon: TableIcon, label: "Tabela", template: { title: "Tabela", headers: ["Produto", "Utilização", "Taxa", "Valor"], rows: [{ id: "1", cells: ["Item 1", "08/12/2025", "-", "R$ 999,00"] }] } },
  { type: "expandableText", icon: ChevronDown, label: "Texto Expansível", template: { title: "Clique para expandir", content: "Conteúdo detalhado aqui...", defaultExpanded: false } },
  { type: "acceptCheckbox", icon: CheckSquare, label: "Caixa de Aceite", template: { label: "Li e aceito os termos e condições", required: true } },
  { type: "floatingButtons", icon: MousePointer2, label: "Botões Flutuantes", template: { buttons: [{ id: "1", type: "whatsapp", label: "WhatsApp", value: "5511999999999", position: "bottom-right", backgroundColor: "var(--success)", textColor: "var(--success-foreground)" }] } },
 ],
 jornalismo: [
  { type: "news_promethee_portal", icon: LayoutTemplate, label: "Portal de Notícias Completo", template: { brandName: "Portal de Notícias", showBreakingCarousel: true, showLocationFilter: true } },
  { type: "news_promethee_header", icon: LayoutTemplate, label: "Topo Editorial & GPS", template: { mastheadTitle: "Waesy News", showCityFilter: true, showSearch: true, showUrgentBell: true } },
  { type: "news_promethee_nav", icon: Layers, label: "Menu de Editorias & +", template: { allowCitizenPosts: true, showSavedTab: true } },
  { type: "news_promethee_breaking", icon: Flame, label: "Carrossel Plantão", template: { sectionTitle: "Plantão Regional", badgeLabel: "BREAKING NEWS", maxItems: 6 } },
  { type: "news_promethee_feed", icon: FileText, label: "Feed de Notícias Reais", template: { sectionTitle: "Destaques", layoutMode: "feed_stream", readMoreLabel: "Ler mais" } },
  { type: "news_promethee_ad_slot", icon: Zap, label: "Espaço Publicitário ADS", template: { format: "banner", sponsorName: "Publicidade Regional", ctaLabel: "Anunciar" } },
  { type: "news_promethee_article_reader", icon: AlignLeft, label: "Leitor de Reportagem", template: { backLabel: "Voltar", showExecutiveSummary: true, showComments: true } },
  { type: "news_promethee_footer", icon: Link2, label: "Rodapé Editorial", template: { brandName: "Waesy News", showWaesySignature: true } },
 ],
};

const SINGLE_BLOCK_SUBCATEGORIES: { id: "viagem" | "negocios" | "basico" | "jornalismo"; label: string; icon: any }[] = [
 { id: "viagem", label: "Viagem e Turismo", icon: Plane },
 { id: "negocios", label: "Negócios e E-commerce", icon: ShoppingBag },
 { id: "basico", label: "Básicos e Utilitários", icon: Layers },
 { id: "jornalismo", label: "Portal de Notícias & Jornal", icon: FileText },
];

export function BuilderAddPanel3Col({
 isOpen,
 onClose,
 onSelectTemplate,
 onInsertSingleBlock,
 storeNiche,
}: BuilderAddPanel3ColProps) {
 const orderedCategories = useMemo(
 () => getOrderedCategoriesForNiche(storeNiche),
 [storeNiche],
 );
 const priorityCategoryId = useMemo(
 () => resolvePriorityCategoryForNiche(storeNiche),
 [storeNiche],
 );
 const hasExplicitNichePriority = Boolean(storeNiche && priorityCategoryId !== "hero");

 const [selectedCatId, setSelectedCatId] = useState<string>(priorityCategoryId);
 const [selectedSubId, setSelectedSubId] = useState<string>(
 () => orderedCategories[0]?.subcategories[0]?.id || "hero_destaque",
 );
 const [searchQuery, setSearchQuery] = useState("");
 const visibleSingleBlockSubcategories = useMemo(
  () => SINGLE_BLOCK_SUBCATEGORIES.filter((sub) => isBuilderSubcategoryAllowedForNiche(sub.id, storeNiche)),
  [storeNiche],
 );
 const [singleBlockSub, setSingleBlockSub] = useState<"viagem" | "negocios" | "basico" | "jornalismo">(() =>
  priorityCategoryId === "tourism" ? "viagem" : "negocios",
 );
 const [compactLevel, setCompactLevel] = useState<"categories" | "subcategories" | "templates">("templates");

 useEffect(() => {
 const targetCat = orderedCategories.find((c) => c.id === priorityCategoryId) || orderedCategories[0];
 if (targetCat) {
 setSelectedCatId(targetCat.id);
 setSelectedSubId(targetCat.subcategories[0]?.id || "");
 }
 }, [orderedCategories, priorityCategoryId]);

 useEffect(() => {
 if (!isOpen) return;
 const handleKeyDown = (event: KeyboardEvent) => {
 if (event.key === "Escape") {
 onClose();
 }
 };
 window.addEventListener("keydown", handleKeyDown);
 return () => window.removeEventListener("keydown", handleKeyDown);
 }, [isOpen, onClose]);

 if (!isOpen) return null;

 const isBlocosMode = selectedCatId === "blocos";

 const currentCategory =
 orderedCategories.find((c) => c.id === selectedCatId) || orderedCategories[0];
 const currentSubcategory =
 currentCategory.subcategories.find((s) => s.id === selectedSubId) ||
 currentCategory.subcategories[0];

 const activeTemplates: SectionTemplate[] = currentSubcategory
 ? (currentSubcategory.templateIds || [])
 .map((id) => sectionTemplates[id])
 .filter(Boolean)
 : [];

 const normalizedSearch = searchQuery.trim().toLowerCase();
 const displayedTemplates = normalizedSearch
 ? Object.values(sectionTemplates).filter(
 (t) =>
 t.name.toLowerCase().includes(normalizedSearch) ||
 t.description.toLowerCase().includes(normalizedSearch) ||
 formatTemplateCategoryLabel(t.category).toLowerCase().includes(normalizedSearch),
 )
 : activeTemplates;

 return (
 <div
 role="dialog"
 aria-label="Biblioteca de Seções"
 className="fixed inset-0 md:absolute md:inset-y-0 md:left-14 md:right-0 z-40 flex select-none"
 >
 {/* Painel ancorado rente à rail esquerda, com sombra sutil de popover/drawer e zero corte de texto */}
 <div className="flex flex-col lg:flex-row h-full w-full md:max-w-3xl lg:max-w-4xl bg-card border-r border-border shadow-overlay overflow-hidden min-w-0">
 {/* Barra de navegação em níveis para viewports menores (< lg) */}
 <div className="flex lg:hidden items-center justify-between gap-2 px-3 py-2 border-b border-border bg-muted/30 shrink-0">
 <div className="flex items-center gap-2 min-w-0">
 {compactLevel !== "categories" && (
 <Button
 type="button"
 variant="ghost"
 size="icon"
 aria-label="Voltar nível"
 onClick={() =>
 setCompactLevel((prev) => (prev === "templates" ? "subcategories" : "categories"))
 }
 className="size-11 min-h-11 min-w-11 rounded-lg shrink-0"
 >
 <ArrowLeft className="size-4" />
 </Button>
 )}
 <div className="min-w-0">
 <p className="text-xs font-bold text-foreground truncate">Biblioteca de Seções</p>
 <p className="text-xs text-muted-foreground truncate">
 {compactLevel === "categories"
 ? "Categorias"
 : compactLevel === "subcategories"
 ? currentCategory.label
 : currentSubcategory?.label || currentCategory.label}
 </p>
 </div>
 </div>
 <Button
 type="button"
 variant="ghost"
 size="icon"
 aria-label="Fechar biblioteca de seções"
 onClick={onClose}
 className="size-11 min-h-11 min-w-11 rounded-lg shrink-0"
 >
 <X className="size-4" />
 </Button>
 </div>

 {/* FAIXA 1: Categorias */}
 <div
 className={cn(
 "w-full lg:w-56 shrink-0 min-w-0 bg-muted/20 lg:border-r border-border/70 flex-col",
 compactLevel === "categories" ? "flex flex-1 lg:flex-none" : "hidden lg:flex",
 )}
 >
 <div className="h-14 px-3 flex items-center justify-between border-b border-border/60 shrink-0">
 <span className="text-xs font-bold text-foreground truncate">
 Biblioteca de Seções
 </span>
 </div>

 <ScrollArea className="flex-1 p-2">
 <div className="space-y-1">
 {orderedCategories.map((cat) => {
 const Icon = cat.icon;
 const isSelected = selectedCatId === cat.id;
 const isNicheTop = hasExplicitNichePriority && cat.id === priorityCategoryId;

 return (
 <button
 key={cat.id}
 type="button"
 onClick={() => {
 setSelectedCatId(cat.id);
 setSelectedSubId(cat.subcategories[0]?.id || "");
 setSearchQuery("");
 setCompactLevel("subcategories");
 }}
 className={cn(
 "w-full h-11 min-h-11 min-w-0 flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs transition-colors motion-reduce:transition-none cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
 isSelected
 ? "bg-primary/10 text-primary font-semibold"
 : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
 )}
 >
 <div className="flex items-center gap-2 min-w-0 flex-1">
 <Icon className="size-4 shrink-0" />
 <span className="truncate">{cat.label}</span>
 </div>
 {isNicheTop ? (
 <Badge variant="secondary" className="text-2xs px-2 py-0 shrink-0 font-semibold">
 Seu nicho
 </Badge>
 ) : isSelected ? (
 <ArrowRight className="size-3.5 text-primary shrink-0" />
 ) : null}
 </button>
 );
 })}
 </div>
 </ScrollArea>
 </div>

 {/* FAIXA 2: Subcategorias */}
 <div
 className={cn(
 "w-full lg:w-52 shrink-0 min-w-0 bg-card lg:border-r border-border/70 flex-col",
 compactLevel === "subcategories" ? "flex flex-1 lg:flex-none" : "hidden lg:flex",
 )}
 >
 <div className="h-14 px-3 flex items-center border-b border-border/60 shrink-0 min-w-0">
 <span className="text-xs font-semibold text-foreground truncate block">
 {currentCategory.label}
 </span>
 </div>

 <ScrollArea className="flex-1 p-2">
 <div className="space-y-1">
 {isBlocosMode
 ? visibleSingleBlockSubcategories.map((sub) => (
 <button
 key={sub.id}
 type="button"
 onClick={() => {
 setSingleBlockSub(sub.id);
 setCompactLevel("templates");
 }}
 className={cn(
 "w-full h-11 min-h-11 min-w-0 px-3 py-2 rounded-lg text-xs transition-colors motion-reduce:transition-none cursor-pointer text-left truncate block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
 singleBlockSub === sub.id
 ? "bg-primary text-primary-foreground font-semibold"
 : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
 )}
 >
 {sub.label}
 </button>
 ))
 : currentCategory.subcategories.map((sub) => {
 const isSelected = selectedSubId === sub.id;
 return (
 <button
 key={sub.id}
 type="button"
 onClick={() => {
 setSelectedSubId(sub.id);
 setSearchQuery("");
 setCompactLevel("templates");
 }}
 className={cn(
 "w-full h-11 min-h-11 min-w-0 px-3 py-2 rounded-lg text-xs transition-colors motion-reduce:transition-none cursor-pointer text-left truncate block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
 isSelected
 ? "bg-primary text-primary-foreground font-semibold"
 : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
 )}
 >
 {sub.label}
 </button>
 );
 })}
 </div>
 </ScrollArea>
 </div>

 {/* FAIXA 3: Modelos com Wireframes Visuais Reais */}
 <div
 className={cn(
 "flex-1 min-w-0 bg-card flex-col",
 compactLevel === "templates" ? "flex" : "hidden lg:flex",
 )}
 >
 <div className="h-14 px-3 border-b border-border/60 flex items-center justify-between gap-2 bg-muted/10 shrink-0">
 <div className="relative flex-1 min-w-0">
 <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
 <Input
 value={searchQuery}
 onChange={(e) => setSearchQuery(e.target.value)}
 placeholder="Buscar seções..."
 aria-label="Buscar seções"
 className="h-11 min-h-11 pl-9 text-xs rounded-lg bg-background border-border"
 />
 </div>
 <Button
 type="button"
 variant="ghost"
 size="icon"
 aria-label="Fechar biblioteca de seções"
 onClick={onClose}
 className="hidden lg:inline-flex size-11 min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-foreground shrink-0"
 >
 <X className="size-4" />
 </Button>
 </div>

 <ScrollArea className="flex-1 p-3">
 <div className="space-y-3 pb-8">
 {isBlocosMode ? (
 SINGLE_BLOCKS[singleBlockSub].map((block) => (
 <button
 type="button"
 key={block.type}
 onClick={() => {
 onInsertSingleBlock(block.type);
 onClose();
 }}
 className="group w-full min-h-11 rounded-xl border border-border bg-card hover:bg-muted/40 hover:border-primary/60 transition-colors motion-reduce:transition-none cursor-pointer p-3 flex items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 <div className="size-10 rounded-lg bg-muted flex items-center justify-center text-foreground shrink-0">
 <block.icon className="size-4" />
 </div>
 <div className="flex-1 min-w-0">
 <p className="text-xs font-semibold text-foreground truncate">{block.label}</p>
 <p className="text-xs text-muted-foreground truncate">Bloco individual</p>
 </div>
 <Plus className="size-4 text-muted-foreground group-hover:text-primary shrink-0" />
 </button>
 ))
 ) : displayedTemplates.length === 0 ? (
 <div className="p-8 text-center text-muted-foreground text-xs space-y-2">
 <LayoutTemplate className="size-6 mx-auto text-muted-foreground/60" />
 <p className="font-semibold text-foreground">Nenhuma seção encontrada</p>
 <p>Altere o termo da busca ou escolha outra categoria.</p>
 </div>
 ) : (
 displayedTemplates.map((template) => {
 const wireframeKind = resolveSectionWireframeKind(template.id, template.category);
 const categoryLabel = formatTemplateCategoryLabel(template.category);

 return (
 <button
 type="button"
 key={template.id}
 onClick={() => {
 onSelectTemplate(template);
 onClose();
 }}
 className="group w-full min-h-11 rounded-xl border border-border bg-card hover:border-primary/60 transition-colors motion-reduce:transition-none cursor-pointer overflow-hidden p-3 space-y-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 <div className="flex items-center justify-between gap-2 min-w-0">
 <span className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors motion-reduce:transition-none truncate">
 {template.name}
 </span>
 <Badge variant="secondary" className="text-2xs px-2 py-0 font-medium shrink-0">
 {categoryLabel}
 </Badge>
 </div>

 {/* Wireframe Visual Esquemático da Seção */}
 <div
 data-wireframe-kind={wireframeKind}
 className="h-28 rounded-lg bg-muted/40 overflow-hidden relative flex items-center justify-center"
 >
 {template.previewImageUrl ? (
 <img
 src={template.previewImageUrl}
 alt={template.name}
 className="size-full object-cover group-hover:scale-105 transition-transform duration-200 motion-reduce:transition-none"
 />
 ) : (
 <SectionWireframePreview kind={wireframeKind} />
 )}
 <div className="absolute inset-0 bg-primary/0 group-hover:bg-primary/10 transition-colors motion-reduce:transition-none flex items-center justify-center">
 <span className="px-3 py-1 rounded-lg bg-primary text-primary-foreground text-xs font-semibold opacity-0 group-hover:opacity-100 transition-opacity motion-reduce:transition-none flex items-center gap-1">
 <Plus className="size-3.5" />
 <span>Inserir</span>
 </span>
 </div>
 </div>

 <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
 {template.description}
 </p>
 </button>
 );
 })
 )}
 </div>
 </ScrollArea>
 </div>
 </div>

 {/* Backdrop clicável no canvas à direita para fechar sem sobreposição residual */}
 <button
 type="button"
 aria-label="Fechar biblioteca ao clicar fora"
 onClick={onClose}
 className="hidden md:block flex-1 h-full bg-background/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 />
 </div>
 );
}
