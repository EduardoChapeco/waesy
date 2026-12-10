/**
 * branded-app-templates-library.ts — Biblioteca Nativa de Templates & Vitrines do App Próprio.
 * Zero acoplamento com OmniEditor / experience_documents / omni_block.
 * Converte também superfícies CMS (`marketplace_surfaces` / `marketplace_sections`) em templates reutilizáveis.
 */

import { TOKEN_HEX } from "@/lib/design-tokens";
import {
  createNativeAppSection,
  resolveNativeSectionType,
} from "@/lib/branded-app-sections-registry";
import type {
  AppSectionLayoutMode,
  AppSectionSourceType,
  BrandedAppReusableVitrineTemplateDTO,
  BrandedAppSectionDTO,
  BrandedAppSectionType,
} from "@/types/branded-app";

type TemplateSectionBlueprint = Omit<
  BrandedAppSectionDTO,
  "id" | "store_id" | "section_order" | "tab_id"
>;

function makeBlueprint(
  type: BrandedAppSectionType,
  overrides: Partial<TemplateSectionBlueprint> = {},
): TemplateSectionBlueprint {
  const sample = createNativeAppSection(type, { storeId: "tpl", tabId: "home" });
  return {
    section_type: type,
    title: overrides.title ?? sample.title,
    is_active: overrides.is_active ?? true,
    layout_mode: overrides.layout_mode ?? sample.layout_mode,
    source_type: overrides.source_type ?? sample.source_type,
    source_id: overrides.source_id ?? null,
    city_filter: overrides.city_filter ?? null,
    items_limit: overrides.items_limit ?? sample.items_limit,
    config: {
      ...sample.config,
      ...(overrides.config || {}),
      style: {
        ...(sample.config.style || {}),
        ...(overrides.config?.style || {}),
      },
      visibility: {
        ...(sample.config.visibility || {}),
        ...(overrides.config?.visibility || {}),
      },
    },
  };
}

export const BRANDED_APP_NATIVE_TEMPLATES: BrandedAppReusableVitrineTemplateDTO[] = [
  {
    id: "tpl_tourism_ota_pro",
    slug: "turismo-ota-pro",
    title: "Agência de Turismo & OTA Pro",
    description:
      "Experiência completa para agências: hero de cotação, dock de viagens, buscador OTA, pacotes, serviços da agência e portal do viajante.",
    source: "vertical_preset",
    badge: "Turismo Pro",
    niche: "tourism",
    tags: ["turismo", "viagens", "ota", "pacotes", "cruzeiros", "corporativo"],
    theme: {
      primaryColor: TOKEN_HEX.accentDefault,
      backgroundColor: TOKEN_HEX.white,
      textColor: TOKEN_HEX.neutral900,
      fontFamily: "Plus Jakarta Sans",
    },
    sections: [
      makeBlueprint("tourism_quote_hero", {
        title: "Sua Próxima Viagem Começa Aqui",
        config: {
          badge: "Agência Oficial",
          subtitle:
            "Pacotes nacionais e internacionais, cruzeiros, vistos e atendimento consultivo direto no app.",
          ctaLabel: "Solicitar Cotação",
        },
      }),
      makeBlueprint("tourism_cvc_dock", {
        title: "Serviços de Viagem",
      }),
      makeBlueprint("tourism_destinations_carousel", {
        title: "Pacotes & Destinos em Destaque",
      }),
      makeBlueprint("tourism_services_grid", {
        title: "Serviços Exclusivos",
      }),
      makeBlueprint("travel_itinerary_timeline", {
        title: "Como Planejamos Sua Viagem",
      }),
      makeBlueprint("corporate_travel_cta", {
        title: "Viagens Corporativas",
      }),
      makeBlueprint("customer_travel_portal", {
        title: "Vouchers & Embarque",
      }),
      makeBlueprint("faq_accordion", {
        title: "Dúvidas Frequentes",
      }),
    ],
  },
  {
    id: "tpl_delivery_ifood_pro",
    slug: "delivery-gastronomia-pro",
    title: "Delivery & Gastronomia (Estilo iFood)",
    description:
      "Vitrine rápida para restaurantes, hamburguerias e pizzarias com aviso no topo, atalhos 4x2, sugestão do chef, cupons e cardápio.",
    source: "vertical_preset",
    badge: "Delivery",
    niche: "food",
    tags: ["ifood", "delivery", "restaurante", "cardapio", "cupons", "gastronomia"],
    theme: {
      primaryColor: TOKEN_HEX.red600,
      backgroundColor: TOKEN_HEX.white,
      textColor: TOKEN_HEX.neutral900,
      fontFamily: "Plus Jakarta Sans",
    },
    sections: [
      makeBlueprint("announcement_bar", {
        title: "Peça direto pelo App sem taxas extras",
        config: {
          subtitle: "Entrega rápida e retirada no balcão disponíveis hoje.",
          ctaLabel: "Ver cardápio",
        },
      }),
      makeBlueprint("chef_special_banner", {
        title: "Sugestão do Chef Hoje",
      }),
      makeBlueprint("buttons_dock", {
        title: "Acesso Rápido",
        layout_mode: "grid",
        config: {
          cards: [
            { id: "d1", title: "Cardápio", tag: "menu" },
            { id: "d2", title: "Combos", tag: "combo" },
            { id: "d3", title: "Cupons", tag: "cupom" },
            { id: "d4", title: "Reservas", tag: "mesa" },
          ],
        },
      }),
      makeBlueprint("coupons_grid", {
        title: "Cupons do App",
      }),
      makeBlueprint("food_menu_tabs", {
        title: "Cardápio Completo",
      }),
      makeBlueprint("restaurant_hours_delivery", {
        title: "Horários & Entrega",
      }),
      makeBlueprint("reviews_showcase", {
        title: "Avaliações de Clientes",
      }),
    ],
  },
  {
    id: "tpl_waesy_super_vitrine",
    slug: "super-vitrine-comercio",
    title: "Super Vitrine Varejo & Mercado",
    description:
      "Layout completo de vitrine comercial com busca inteligente, dock de atalhos, banner metamórfico, mosaico bento, ofertas e catálogo infinito.",
    source: "home_template",
    badge: "Super Vitrine",
    niche: "commerce",
    tags: ["vitrine", "varejo", "mercado", "bento", "ofertas", "catalogo"],
    theme: {
      primaryColor: TOKEN_HEX.accentDefault,
      backgroundColor: TOKEN_HEX.white,
      textColor: TOKEN_HEX.neutral900,
      fontFamily: "Inter",
    },
    sections: [
      makeBlueprint("search_explore_bar", {
        title: "Buscar no App",
      }),
      makeBlueprint("metamorphic_banner", {
        title: "Campanha da Semana",
      }),
      makeBlueprint("buttons_dock", {
        title: "Departamentos",
        layout_mode: "dock",
      }),
      makeBlueprint("bento_tetris_grid", {
        title: "Seleção Especial",
      }),
      makeBlueprint("curated_hits_rail", {
        title: "Mais Procurados",
      }),
      makeBlueprint("promotional_flyers", {
        title: "Encartes e Tabloides",
      }),
      makeBlueprint("coupons_grid", {
        title: "Cupons Ativos",
      }),
      makeBlueprint("trust_badges", {
        title: "Vantagens do App Oficial",
      }),
      makeBlueprint("infinite_feed", {
        title: "Explorar Tudo",
      }),
    ],
  },
  {
    id: "tpl_fashion_editorial",
    slug: "fashion-editorial-vitrine",
    title: "Fashion Editorial & Lookbook",
    description:
      "Vitrine elegante para moda, calçados e acessórios com hero dividido, Shop the Look, guia de medidas e coleções curadas.",
    source: "home_template",
    badge: "Moda",
    niche: "commerce",
    tags: ["moda", "fashion", "lookbook", "vitrine", "colecao"],
    theme: {
      primaryColor: TOKEN_HEX.neutral900,
      backgroundColor: TOKEN_HEX.white,
      textColor: TOKEN_HEX.neutral900,
      fontFamily: "Playfair Display",
    },
    sections: [
      makeBlueprint("split_banner", {
        title: "Nova Coleção",
        config: {
          badge: "Editorial",
          subtitle: "Peças selecionadas com envio rápido e atendimento personalizado.",
          ctaLabel: "Explorar coleção",
        },
      }),
      makeBlueprint("shop_the_look_hotspots", {
        title: "Shop the Look",
      }),
      makeBlueprint("product_grid", {
        title: "Lançamentos",
      }),
      makeBlueprint("size_guide_table", {
        title: "Guia de Medidas",
      }),
      makeBlueprint("gallery_grid", {
        title: "Lookbook",
      }),
      makeBlueprint("trust_badges", {
        title: "Compra Garantida",
      }),
    ],
  },
  {
    id: "tpl_beauty_clinic_pro",
    slug: "clinica-salao-agendamento",
    title: "Clínica, Estética & Salão Pro",
    description:
      "App completo para serviços agendáveis: hero imersivo, agendamento online, tabela de valores, equipe especialista e antes e depois.",
    source: "vertical_preset",
    badge: "Serviços",
    niche: "services",
    tags: ["clinica", "salao", "estetica", "agendamento", "servicos", "beleza"],
    theme: {
      primaryColor: TOKEN_HEX.green600,
      backgroundColor: TOKEN_HEX.white,
      textColor: TOKEN_HEX.neutral900,
      fontFamily: "Plus Jakarta Sans",
    },
    sections: [
      makeBlueprint("landing_hero_immersive", {
        title: "Cuidado Especializado Sob Medida",
        config: {
          badge: "Agendamento Online",
          subtitle: "Reserve seu horário direto pelo aplicativo com confirmação rápida.",
          ctaLabel: "Agendar horário",
        },
      }),
      makeBlueprint("booking_calendar", {
        title: "Agende Agora",
      }),
      makeBlueprint("featured_services", {
        title: "Procedimentos & Serviços",
      }),
      makeBlueprint("service_pricing_table", {
        title: "Planos & Pacotes",
      }),
      makeBlueprint("specialist_team_grid", {
        title: "Nossa Equipe",
      }),
      makeBlueprint("before_after_slider", {
        title: "Resultados",
      }),
      makeBlueprint("location_map_card", {
        title: "Como Chegar",
      }),
    ],
  },
  {
    id: "tpl_classifieds_real_estate",
    slug: "imoveis-veiculos-classificados",
    title: "Imóveis, Veículos & Classificados",
    description:
      "Portal próprio para imobiliárias e revendas com busca rápida, vitrine de oportunidades, diferenciais e contato direto.",
    source: "vertical_preset",
    badge: "Imóveis & Autos",
    niche: "real_estate",
    tags: ["imoveis", "veiculos", "classificados", "corretor", "portal"],
    theme: {
      primaryColor: TOKEN_HEX.neutral900,
      backgroundColor: TOKEN_HEX.white,
      textColor: TOKEN_HEX.neutral900,
      fontFamily: "Inter",
    },
    sections: [
      makeBlueprint("search_explore_bar", {
        title: "Buscar Imóveis ou Oportunidades",
      }),
      makeBlueprint("hero_carousel", {
        title: "Destaques Exclusivos",
      }),
      makeBlueprint("classifieds_rail", {
        title: "Oportunidades Recentes",
      }),
      makeBlueprint("property_features_grid", {
        title: "Por que Negociar Conosco",
      }),
      makeBlueprint("contact_form", {
        title: "Agende uma Visita",
      }),
      makeBlueprint("location_map_card", {
        title: "Nosso Escritório",
      }),
    ],
  },
  {
    id: "tpl_editorial_magazine_pro",
    slug: "portal-noticias-revista",
    title: "Portal Editorial & Revista Digital",
    description:
      "Experiência de mídia própria com notícias, banca da revista digital, prévia da próxima edição, clube de assinantes e espaços patrocinados.",
    source: "vertical_preset",
    badge: "Editorial",
    niche: "creator",
    tags: ["editorial", "noticias", "revista", "jornal", "assinatura"],
    theme: {
      primaryColor: TOKEN_HEX.neutral900,
      backgroundColor: TOKEN_HEX.white,
      textColor: TOKEN_HEX.neutral900,
      fontFamily: "Merriweather",
    },
    sections: [
      makeBlueprint("announcement_bar", {
        title: "Edição do Mês Disponível",
      }),
      makeBlueprint("news_feed", {
        title: "Últimas Reportagens",
      }),
      makeBlueprint("magazine_issues_rail", {
        title: "Banca Digital",
      }),
      makeBlueprint("magazine_next_issue_promo", {
        title: "Na Próxima Edição",
      }),
      makeBlueprint("magazine_subscription_cta", {
        title: "Assine e Tenha Acesso Completo",
      }),
      makeBlueprint("editorial_ad_banner", {
        title: "Patrocinador Oficial",
      }),
    ],
  },
  {
    id: "tpl_creator_biolink_pro",
    slug: "creator-social-biolink",
    title: "Creator, Social & BioLink Pro",
    description:
      "App de marca pessoal e social commerce com stories, links rápidos, feed social, clube VIP e formulário de contato.",
    source: "home_template",
    badge: "Creator",
    niche: "creator",
    tags: ["creator", "biolink", "social", "stories", "comunidade"],
    theme: {
      primaryColor: TOKEN_HEX.accentDefault,
      backgroundColor: TOKEN_HEX.white,
      textColor: TOKEN_HEX.neutral900,
      fontFamily: "Space Grotesk",
    },
    sections: [
      makeBlueprint("stories_ring", {
        title: "Stories",
      }),
      makeBlueprint("landing_hero_immersive", {
        title: "Bem-vindo ao Meu App",
        config: {
          badge: "Oficial",
          subtitle: "Conteúdos exclusivos, lançamentos e links oficiais em um único lugar.",
          ctaLabel: "Explorar",
        },
      }),
      makeBlueprint("buttons_dock", {
        title: "Links Rápidos",
        layout_mode: "dock",
      }),
      makeBlueprint("social_stream", {
        title: "Publicações Recentes",
      }),
      makeBlueprint("newsletter_capture", {
        title: "Comunidade VIP",
      }),
      makeBlueprint("contact_form", {
        title: "Parcerias & Contato",
      }),
    ],
  },
];

function mapMarketplaceSectionTypeToNative(rawType?: string | null): BrandedAppSectionType {
  const clean = String(rawType || "").trim().toLowerCase();
  const map: Record<string, BrandedAppSectionType> = {
    banner_carousel: "banner_carousel",
    hero_banner: "metamorphic_banner",
    hero_carousel: "hero_carousel",
    category_dock: "buttons_dock",
    category_grid: "category_icon_grid",
    subcategory_pills: "subcategory_pills",
    bento_grid: "bento_tetris_grid",
    product_rail: "product_rail",
    product_grid: "product_grid",
    flash_deals: "flash_sale_hero",
    coupons_strip: "coupons_grid",
    classifieds_rail: "classifieds_rail",
    events_rail: "events_rail",
    services_rail: "featured_services",
    social_feed: "social_stream",
    flyers_rail: "promotional_flyers",
    tourism_rail: "tourism_destinations_carousel",
    news_rail: "news_feed",
  };
  return map[clean] || resolveNativeSectionType(clean);
}

function mapMarketplaceLayoutVariant(rawVariant?: string | null): AppSectionLayoutMode {
  const clean = String(rawVariant || "").trim().toLowerCase();
  if (clean.includes("bento")) return "bento";
  if (clean.includes("dock")) return "dock";
  if (clean.includes("grid")) return "grid";
  if (clean.includes("list") || clean.includes("compact")) return "list";
  if (clean.includes("infinite")) return "infinite";
  return "carousel";
}

function mapMarketplaceDataSource(rawSource?: string | null): AppSectionSourceType {
  const clean = String(rawSource || "").trim().toLowerCase();
  if (clean === "flash_deals" || clean === "discount") return "offers";
  if (clean === "top_sellers" || clean === "featured") return "featured";
  if (clean === "category") return "category";
  if (clean === "collection") return "collection";
  return "all";
}

export interface MarketplaceSurfaceRowInput {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  sections: Array<{
    id: string;
    type?: string | null;
    title?: string | null;
    subtitle?: string | null;
    data_source?: string | null;
    layout_variant?: string | null;
    item_limit?: number | null;
    sort_order?: number | null;
    is_active?: boolean | null;
  }>;
}

/**
 * Converte uma Vitrine CMS (`marketplace_surfaces` + `marketplace_sections`) em um
 * Template Reutilizável 100% nativo do App Próprio, escopado ao `store_id` da empresa.
 */
export function convertMarketplaceSurfaceToVitrineTemplate(
  surface: MarketplaceSurfaceRowInput,
): BrandedAppReusableVitrineTemplateDTO {
  const activeSections = (surface.sections || [])
    .filter((s) => s.is_active !== false)
    .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0));

  const blueprints: TemplateSectionBlueprint[] =
    activeSections.length > 0
      ? activeSections.map((sec) => {
          const nativeType = mapMarketplaceSectionTypeToNative(sec.type);
          return makeBlueprint(nativeType, {
            title: sec.title || undefined,
            layout_mode: mapMarketplaceLayoutVariant(sec.layout_variant),
            source_type: mapMarketplaceDataSource(sec.data_source),
            items_limit: Math.min(36, Math.max(4, Number(sec.item_limit || 12))),
            config: {
              ...(sec.subtitle ? { subtitle: sec.subtitle } : {}),
              preset_key: `vitrine:${surface.slug}:${sec.id}`,
            },
          });
        })
      : [
          makeBlueprint("metamorphic_banner", { title: surface.title }),
          makeBlueprint("product_rail", { title: "Destaques da Vitrine" }),
        ];

  return {
    id: `vitrine_surface_${surface.id}`,
    slug: surface.slug,
    title: surface.title,
    description:
      surface.description ||
      `Vitrine CMS reutilizável com ${blueprints.length} seções adaptadas ao catálogo da sua loja.`,
    source: "marketplace_surface",
    badge: "Vitrine CMS",
    niche: "commerce",
    tags: ["vitrine", "cms", surface.slug],
    sections: blueprints,
  };
}

/**
 * Materializa qualquer template da biblioteca (nativo ou Vitrine CMS) em `BrandedAppSectionDTO[]`
 * prontas para inserção na aba escolhida do App Próprio.
 */
export function materializeTemplateSectionsForApp(
  template: BrandedAppReusableVitrineTemplateDTO,
  ctx: {
    storeId: string;
    tabId: string;
    startingOrder?: number;
  },
): BrandedAppSectionDTO[] {
  const baseOrder = ctx.startingOrder ?? 0;
  return (template.sections || []).map((bp, idx) =>
    createNativeAppSection(bp.section_type, {
      storeId: ctx.storeId,
      tabId: ctx.tabId,
      sectionOrder: baseOrder + idx,
      title: bp.title || undefined,
      layoutOverride: bp.layout_mode,
      sourceTypeOverride: bp.source_type,
      configOverride: {
        ...(bp.config || {}),
        preset_key: bp.config?.preset_key || template.id,
      },
    }),
  );
}
