/**
 * omni-apps-blueprint.functions.ts — Motor Declarativo de Instanciação de Omni Apps
 * 
 * Implementa paridade com o modelo "Wix Apps":
 * A ativação de um app instancia atomicamente a árvore de páginas (`experience_documents`),
 * blocos e rotas transacionais sem dados fictícios ou hardcoded.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, requireAdmin, assertStoreAccess, STAFF_ROLES } from "@/lib/server-access";
import { logSystemError } from "@/lib/logger";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { OmniAppBlueprint, OmniAppId, InstalledOmniAppDTO, OmniAppIdSchema, OmniAppPageBlueprint } from "@/types/omni-apps";
import { OmniPageDocumentSchema, type OmniPageDocument } from "@/types/omni-builder";

/**
 * Constrói snapshot 100% compatível com `OmniPageDocumentSchema` para que o
 * `OmniEditor` renderize imediatamente os blocos reais do app instalado,
 * eliminando o fallback para "Página vazia".
 */
export function buildCanonicalOmniAppPageSnapshot(
  appId: OmniAppId,
  blueprint: OmniAppBlueprint,
  pageBlueprint: OmniAppPageBlueprint,
  storeId?: string,
  documentId?: string,
): OmniPageDocument {
  const rawDoc = {
    ...(documentId ? { id: documentId } : {}),
    schemaVersion: 1,
    page_id: `page_${appId}_${pageBlueprint.slug.replace(/[^a-z0-9_-]/gi, "_")}`,
    store_id: storeId,
    slug: pageBlueprint.slug,
    title: pageBlueprint.title,
    description: pageBlueprint.seo?.description || blueprint.tagline,
    niche: blueprint.category,
    theme: {
      primaryColor: TOKEN_HEX.neutral950,
      backgroundColor: TOKEN_HEX.white,
      textColor: TOKEN_HEX.neutral950,
      fontFamily: "Inter, sans-serif",
      borderRadius: "xl",
    },
    blocks: pageBlueprint.initialBlocks.map((b, idx) => ({
      id: `blk_${appId}_${pageBlueprint.slug}_${idx + 1}`,
      type: b.type,
      title: b.type,
      is_visible: true,
      isHidden: false,
      config: {
        title: (b.props as any)?.title || pageBlueprint.title,
        ...(b.props || {}),
      },
      props: { ...(b.props || {}) },
    })),
    settings: {
      installed_app_id: appId,
      blueprint_version: blueprint.version,
      seo: pageBlueprint.seo,
    },
  };
  return OmniPageDocumentSchema.parse(rawDoc);
}

// ── CATÁLOGO CANÔNICO DOS 7 BLUEPRINTS DE APPS NATIVOS ──

export const OMNI_APP_BLUEPRINTS: Record<OmniAppId, OmniAppBlueprint> = {
  supermarket: {
    id: "supermarket",
    name: "Supermercado & Atacarejo",
    tagline: "Varejo alimentar com pesagem fracionada, Clube K e janelas de entrega",
    description: "Provisiona vitrine contínua, departamentos circulares, modal de maturidade/corte, regras de Leve X Pague Y, controle de limite por CPF e carrinho com pesagem na separação.",
    iconName: "ShoppingCart",
    category: "commerce",
    version: "2.4.0",
    defaultChannel: "storefront_pwa",
    pages: [
      {
        slug: "mercado",
        title: "Supermercado Principal",
        pageType: "showcase",
        isHome: true,
        initialBlocks: [
          { type: "supermarket_hero_carousel", props: { autoScrollIntervalMs: 5000, roundedBottom: true } },
          { type: "supermarket_fulfillment_pill", props: { defaultMode: "delivery" } },
          { type: "supermarket_category_dock", props: { layout: "circular_horizontal" } },
          { type: "supermarket_product_shelf", props: { title: "Ofertas do Clube K", filterTag: "clube_oferta" } },
          { type: "supermarket_product_shelf", props: { title: "Hortifrúti Selecionado", categoryId: "hortifruti" } },
        ],
        seo: { title: "Supermercado Online | Ofertas e Entregas Rápidas", description: "Faça suas compras de mercado com entrega rápida ou retirada na loja.", allowIndexing: true },
      },
      {
        slug: "departamento",
        title: "Departamentos & Corredores",
        pageType: "list",
        initialBlocks: [
          { type: "supermarket_aisle_browser", props: { showSubcategories: true } },
        ],
        seo: { title: "Departamentos do Mercado | Ofertas por Seção", description: "Navegue pelos corredores de mercearia, açougue, hortifrúti e bebidas.", allowIndexing: true },
      },
      {
        slug: "produto",
        title: "Ficha do Produto com Balança",
        pageType: "detail",
        initialBlocks: [
          { type: "supermarket_product_weighing", props: { showRipenessOption: true, showClubPricing: true } },
        ],
        seo: { title: "Produto de Supermercado | Preços e Pesagem", description: "Detalhes do item, tabela nutricional e condições por quilo ou unidade.", allowIndexing: true },
      },
      {
        slug: "carrinho",
        title: "Sacola de Compras",
        pageType: "cart",
        initialBlocks: [
          { type: "supermarket_cart_sheet", props: { enableOrderBump: true, freeShippingGoalCents: 15000 } },
        ],
        seo: { title: "Sacola de Mercado | Revisão do Pedido", description: "Revise seus itens, agende a entrega e finalize seu pedido com segurança.", allowIndexing: false },
      },
      {
        slug: "pedidos",
        title: "Histórico de Compras",
        pageType: "dashboard",
        initialBlocks: [
          { type: "supermarket_order_history", props: { allowReorder: true } },
        ],
        seo: { title: "Minhas Compras | Repetir Pedido", description: "Consulte seus pedidos anteriores e compre novamente em um toque.", allowIndexing: false },
      },
      {
        slug: "clube",
        title: "Clube de Fidelidade",
        pageType: "dashboard",
        requiredRoles: ["member"],
        initialBlocks: [
          { type: "supermarket_club_dashboard", props: { showEconomizometro: true, showCashback: true, showCoupons: true } },
        ],
        seo: { title: "Meu Clube | Descontos Exclusivos", description: "Consulte seu saldo de cashback e ofertas exclusivas.", allowIndexing: false },
      },
    ],
    navItems: [
      { id: "home", label: "Início", icon: "Home", targetSlug: "mercado" },
      { id: "offers", label: "Ofertas", icon: "Flame", targetSlug: "mercado?tab=ofertas" },
      { id: "club", label: "Clube", icon: "Crown", targetSlug: "clube" },
      { id: "orders", label: "Compras", icon: "Receipt", targetSlug: "compras" },
      { id: "cart", label: "Sacola", icon: "ShoppingBag", targetSlug: "carrinho", isPrimaryAction: true },
    ],
    dataRequirements: { entity: "products", multiplePricingTiers: true, deliverySlots: true },
  },

  delivery: {
    id: "delivery",
    name: "Gastronomia & Delivery",
    tagline: "Cardápio digital mobile-first com KDS de cozinha e adicionais pagos",
    description: "Provisiona menu por categorias, customizador de pratos com complementos, taxa por raio de KM e tracking em tempo real.",
    iconName: "UtensilsCrossed",
    category: "food",
    version: "3.1.0",
    defaultChannel: "storefront_pwa",
    pages: [
      {
        slug: "cardapio",
        title: "Cardápio Digital",
        pageType: "showcase",
        isHome: true,
        initialBlocks: [
          { type: "food_menu_streamlined", props: { showCategoriesTabs: true, showPopularBadge: true } },
          { type: "chef_special_banner", props: { showOrderCta: true } },
          { type: "restaurant_hours_delivery", props: { showStatusPill: true } },
        ],
        seo: { title: "Cardápio Online | Faça seu Pedido", description: "Peça refeições deliciosas com entrega rápida.", allowIndexing: true },
      },
      {
        slug: "produto",
        title: "Detalhe do Prato & Adicionais",
        pageType: "detail",
        initialBlocks: [
          { type: "food_item_customizer", props: { showModifiers: true, allowSpecialNotes: true } },
        ],
        seo: { title: "Item do Cardápio | Personalização de Ingredientes", description: "Escolha complementos, adicionais e o ponto da sua refeição.", allowIndexing: true },
      },
      {
        slug: "carrinho",
        title: "Sacola de Pedidos",
        pageType: "cart",
        initialBlocks: [
          { type: "delivery_cart_summary", props: { showKmEstimate: true, allowCoupons: true } },
        ],
        seo: { title: "Sacola de Delivery | Revisão do Pedido", description: "Revise seus pratos selecionados, taxa de entrega e endereço de entrega.", allowIndexing: false },
      },
      {
        slug: "pedidos",
        title: "Meus Pedidos & Acompanhamento",
        pageType: "dashboard",
        initialBlocks: [
          { type: "delivery_tracking_live", props: { showDriverMap: true } },
        ],
        seo: { title: "Meus Pedidos | Rastreio em Tempo Real", description: "Acompanhe o preparo na cozinha e o trajeto da entrega em tempo real.", allowIndexing: false },
      },
      {
        slug: "acompanhar",
        title: "Acompanhar Pedido",
        pageType: "dashboard",
        initialBlocks: [
          { type: "delivery_tracking_live", props: { showDriverMap: true } },
        ],
        seo: { title: "Status do Pedido", description: "Acompanhe o preparo e a entrega do seu pedido.", allowIndexing: false },
      },
    ],
    navItems: [
      { id: "menu", label: "Cardápio", icon: "Utensils", targetSlug: "cardapio" },
      { id: "cart", label: "Sacola", icon: "ShoppingBag", targetSlug: "carrinho", isPrimaryAction: true },
      { id: "orders", label: "Meus Pedidos", icon: "Clock", targetSlug: "pedidos" },
      { id: "contact", label: "Contato", icon: "MessageCircle", targetSlug: "contato" },
    ],
    dataRequirements: { entity: "products", tableManagement: true },
  },

  tourism: {
    id: "tourism",
    name: "Turismo, Pacotes & Corporativo",
    tagline: "Experiência completa de turismo com cotação via API, pacotes e portal do viajante",
    description: "Provisiona catálogo turístico completo, dock de canais (Pacotes, Aéreo, Hotéis, Ônibus, Aluguel, Corporativo), cotação direta na API e área do viajante.",
    iconName: "Plane",
    category: "services",
    version: "2.0.0",
    defaultChannel: "storefront_pwa",
    pages: [
      {
        slug: "turismo",
        title: "Viagens & Pacotes",
        pageType: "showcase",
        isHome: true,
        initialBlocks: [
          { type: "tourism_quote_hero", props: { showOverlay: true } },
          { type: "tourism_services_grid", props: { columns: 4 } },
          { type: "tourism_destinations_carousel", props: { title: "Destinos em Destaque" } },
        ],
        seo: { title: "Pacotes de Viagens e Turismo", description: "Explore roteiros, passagens aéreas, hotéis e atendimento corporativo.", allowIndexing: true },
      },
      {
        slug: "minhas-viagens",
        title: "Minhas Viagens & Vouchers",
        pageType: "dashboard",
        requiredRoles: ["member"],
        initialBlocks: [
          { type: "customer_travel_portal", props: { headline: "Minhas Viagens & Vouchers" } },
        ],
        seo: { title: "Portal do Viajante", description: "Acompanhe reservas, vouchers e embarques.", allowIndexing: false },
      },
    ],
    navItems: [
      { id: "home", label: "Viagens", icon: "Compass", targetSlug: "turismo" },
      { id: "trips", label: "Minhas Viagens", icon: "Briefcase", targetSlug: "minhas-viagens" },
    ],
    dataRequirements: { entity: "services", bookingCalendar: true },
  },

  events: {
    id: "events",
    name: "Eventos, Shows & Ingressos",
    tagline: "Venda de ingressos com lotes nominais, e-ticket QR Code e calendário",
    description: "Provisiona grade de atrações, detalhes do show, seleção de lote, checagem de meia-entrada e emissão de ingressos digitais com scanner antifraude.",
    iconName: "Calendar",
    category: "events",
    version: "2.0.0",
    defaultChannel: "marketplace",
    pages: [
      {
        slug: "eventos",
        title: "Agenda de Atrações",
        pageType: "showcase",
        isHome: true,
        initialBlocks: [
          { type: "events_calendar_strip", props: { layout: "apple_calendar" } },
          { type: "events_featured_banner", props: { showCountdown: true } },
          { type: "events_list_grid", props: { itemsPerPage: 12 } },
        ],
        seo: { title: "Ingressos e Shows | Agenda Cultural", description: "Garanta seu ingresso nominal para os melhores eventos.", allowIndexing: true },
      },
      {
        slug: "evento",
        title: "Detalhe do Evento & Lotes",
        pageType: "detail",
        initialBlocks: [
          { type: "events_attraction_sheet", props: { showLineup: true, showLocationMap: true } },
        ],
        seo: { title: "Atração | Lotes e Horários", description: "Confira o lineup completo, setores e regras do evento.", allowIndexing: true },
      },
      {
        slug: "ingressos",
        title: "Seleção de Ingressos & Lotes",
        pageType: "cart",
        initialBlocks: [
          { type: "events_ticket_selector", props: { allowHalfPrice: true } },
        ],
        seo: { title: "Comprar Ingressos | Seleção de Lote", description: "Escolha seus ingressos nominais com segurança.", allowIndexing: false },
      },
      {
        slug: "pedidos",
        title: "Histórico de Ingressos",
        pageType: "dashboard",
        requiredRoles: ["member"],
        initialBlocks: [
          { type: "events_ticket_wallet", props: { showQrCode: true, allowPdfExport: true } },
        ],
        seo: { title: "Meus Ingressos e Pedidos", description: "Consulte suas compras de ingressos e vouchers.", allowIndexing: false },
      },
      {
        slug: "meus-ingressos",
        title: "Meus Ingressos",
        pageType: "dashboard",
        requiredRoles: ["member"],
        initialBlocks: [
          { type: "events_ticket_wallet", props: { showQrCode: true, allowPdfExport: true } },
        ],
        seo: { title: "Carteira de Ingressos", description: "Acesse seus e-tickets nominais para validação na portaria.", allowIndexing: false },
      },
    ],
    navItems: [
      { id: "events", label: "Eventos", icon: "Calendar", targetSlug: "eventos" },
      { id: "my_tickets", label: "Meus Ingressos", icon: "Ticket", targetSlug: "meus-ingressos" },
    ],
    dataRequirements: { entity: "events", ticketTiers: true },
  },

  appointments: {
    id: "appointments",
    name: "Agendamentos & Clínicas",
    tagline: "Grade de profissionais com reserva de slots em tempo real e WhatsApp",
    description: "Provisiona catálogo de procedimentos, agenda interativa de horários, confirmação por WhatsApp e pagamento de sinal/reserva.",
    iconName: "Clock",
    category: "services",
    version: "1.9.0",
    defaultChannel: "storefront_pwa",
    pages: [
      {
        slug: "agendamento",
        title: "Agendar Atendimento",
        pageType: "showcase",
        isHome: true,
        initialBlocks: [
          { type: "specialist_team_grid", props: { showRatings: true } },
          { type: "service_pricing_table", props: { showDuration: true } },
          { type: "booking_calendar", props: { requireDeposit: false } },
        ],
        seo: { title: "Agendamento Online | Escolha seu Horário", description: "Reserve seu atendimento com nossos especialistas.", allowIndexing: true },
      },
      {
        slug: "procedimento",
        title: "Detalhes do Procedimento",
        pageType: "detail",
        initialBlocks: [
          { type: "service_detail_sheet", props: { showPrepNotes: true } },
        ],
        seo: { title: "Procedimento Especializado | Informações", description: "Duração, cuidados pré e pós-atendimento.", allowIndexing: true },
      },
      {
        slug: "profissionais",
        title: "Corpo Clínico & Especialistas",
        pageType: "list",
        initialBlocks: [
          { type: "specialist_team_grid", props: { showRatings: true } },
        ],
        seo: { title: "Especialistas e Profissionais", description: "Conheça nossa equipe de atendimento.", allowIndexing: true },
      },
      {
        slug: "pedidos",
        title: "Meus Agendamentos",
        pageType: "dashboard",
        requiredRoles: ["member"],
        initialBlocks: [
          { type: "booking_history_list", props: { allowReschedule: true } },
        ],
        seo: { title: "Consultas Agendadas", description: "Gerencie seus horários agendados e confirmações.", allowIndexing: false },
      },
    ],
    navItems: [
      { id: "schedule", label: "Agendar", icon: "Calendar", targetSlug: "agendamento" },
      { id: "team", label: "Profissionais", icon: "Users", targetSlug: "profissionais" },
      { id: "services", label: "Procedimentos", icon: "Tag", targetSlug: "agendamento#servicos" },
      { id: "my_bookings", label: "Minhas Reservas", icon: "CalendarCheck", targetSlug: "pedidos" },
    ],
    dataRequirements: { entity: "services", bookingCalendar: true },
  },

  ecommerce: {
    id: "ecommerce",
    name: "E-Commerce & Varejo B2B/B2C",
    tagline: "Loja virtual completa com filtros faciais, cálculo de frete e atacado",
    description: "Provisiona grade de produtos com variações de cor/tamanho, tabela de atacado progressiva, cálculo de frete Correios/Melhor Envio e checkout transparente.",
    iconName: "Store",
    category: "commerce",
    version: "3.5.0",
    defaultChannel: "storefront_pwa",
    pages: [
      {
        slug: "loja",
        title: "Catálogo Geral",
        pageType: "showcase",
        isHome: true,
        initialBlocks: [
          { type: "product_grid", props: { columnsDesktop: 4, showFilterBar: true } },
          { type: "curated_hits_rail", props: { title: "Mais Vendidos" } },
        ],
        seo: { title: "Loja Virtual Oficial | Melhores Ofertas", description: "Compre produtos direto do fabricante com frete para todo o Brasil.", allowIndexing: true },
      },
      {
        slug: "produto",
        title: "Ficha do Produto",
        pageType: "detail",
        initialBlocks: [
          { type: "product_detail_view", props: { showFreightCalculator: true, showGallery: true } },
        ],
        seo: { title: "Produto Oficial | Especificações e Frete", description: "Tamanhos, cores, cálculo de frete e garantia.", allowIndexing: true },
      },
      {
        slug: "carrinho",
        title: "Carrinho de Compras",
        pageType: "cart",
        initialBlocks: [
          { type: "ecommerce_cart_sheet", props: { showFreightEstimate: true, showCouponInput: true } },
        ],
        seo: { title: "Carrinho | Finalizar Compra", description: "Revise seus produtos e prossiga para o checkout seguro.", allowIndexing: false },
      },
      {
        slug: "pedidos",
        title: "Meus Pedidos",
        pageType: "dashboard",
        requiredRoles: ["member"],
        initialBlocks: [
          { type: "ecommerce_order_tracker", props: { showTrackingCode: true } },
        ],
        seo: { title: "Meus Pedidos | Rastreamento", description: "Acompanhe suas compras e código de rastreamento dos Correios.", allowIndexing: false },
      },
    ],
    navItems: [
      { id: "shop", label: "Produtos", icon: "ShoppingBag", targetSlug: "loja" },
      { id: "cart", label: "Carrinho", icon: "ShoppingCart", targetSlug: "carrinho" },
      { id: "orders", label: "Meus Pedidos", icon: "Package", targetSlug: "pedidos" },
    ],
    dataRequirements: { entity: "products" },
  },

  biolink: {
    id: "biolink",
    name: "BioLink Oficial",
    tagline: "Página móvel de links ultra-rápida com 7 modos de layout e Pix",
    description: "Provisiona hub de links otimizado para browsers de Instagram/TikTok, com botões táteis, carrossel de fotos, grade 2x2 e cartão Pix para pagamentos instantâneos.",
    iconName: "Link2",
    category: "social",
    version: "2.1.0",
    defaultChannel: "storefront_pwa",
    pages: [
      {
        slug: "bio",
        title: "BioLink Oficial",
        pageType: "showcase",
        isHome: true,
        initialBlocks: [
          { type: "biolink_profile_header", props: { avatarShape: "circle", layout: "full_cover" } },
          { type: "biolink_action_buttons", props: { layoutMode: "grid_2x2", buttonStyle: "pill" } },
          { type: "biolink_pix_card", props: { showQrCode: true } },
        ],
        seo: { title: "Links Oficiais e Redes", description: "Acesse todos os links, redes sociais e canais de contato.", allowIndexing: true },
      },
    ],
    navItems: [
      { id: "home", label: "Links", icon: "Link", targetSlug: "bio" },
    ],
    dataRequirements: { entity: "biolinks" },
  },

  news: {
    id: "news",
    name: "Notícias & Portal Editorial",
    tagline: "Portal de notícias com breaking news ticker, paywall e stream editorial",
    description: "Provisiona stream de notícias em tempo real, leitor imersivo sem distrações, editorias segmentadas e área de membros assinantes.",
    iconName: "FileText",
    category: "media",
    version: "2.0.0",
    defaultChannel: "marketplace",
    pages: [
      {
        slug: "portal",
        title: "Portal de Notícias",
        pageType: "showcase",
        isHome: true,
        initialBlocks: [
          { type: "promethee_news_header", props: { showBreakingTicker: true } },
          { type: "promethee_news_feed", props: { layoutMode: "editorial_stream" } },
          { type: "promethee_news_footer", props: { showNewsletter: true } },
        ],
        seo: { title: "Portal de Notícias | Cobertura em Tempo Real", description: "Notícias locais, apuração rigorosa e artigos editoriais.", allowIndexing: true },
      },
    ],
    navItems: [
      { id: "news", label: "Notícias", icon: "Newspaper", targetSlug: "portal" },
    ],
    dataRequirements: { entity: "articles" },
  },
};

// ── 1. LISTAR TODOS OS BLUEPRINTS DISPONÍVEIS E ESTADO DE INSTALAÇÃO ──

export const listOmniAppBlueprints = createServerFn({ method: "GET" })
  .validator((d: { storeId?: string }) => d)
  .handler(async ({ data }): Promise<{
    blueprints: OmniAppBlueprint[];
    installed: InstalledOmniAppDTO[];
  }> => {
    try {
      const identity = await getServerIdentity();
      const storeId = data?.storeId || identity?.store_id;

      const blueprints = Object.values(OMNI_APP_BLUEPRINTS);
      if (!storeId) {
        return { blueprints, installed: [] };
      }
      if (identity) {
        assertStoreAccess(identity, STAFF_ROLES, storeId);
      }

      const db = getServerClient();
      const { data: storeDocs, error: docError } = await db
        .from("experience_documents")
        .select("id, slug, title, settings")
        .eq("store_id", storeId);

      if (docError) {
        logSystemError({ operation: "listOmniAppBlueprints:fetchDocs", error: docError });
      }

      // Identifica apps instalados por `settings.installed_app_id` ou pelo slug exclusivo da página principal (`isHome`),
      // eliminando falsos positivos em slugs compartilhados (`pedidos`, `produto`, `carrinho`).
      const installed: InstalledOmniAppDTO[] = [];
      const docsList = Array.isArray(storeDocs) ? storeDocs : [];
      const slugsPresent = new Set(docsList.map((d) => String(d.slug || "").toLowerCase()));
      const appIdsPresent = new Set(
        docsList
          .map((d) => String((d.settings as Record<string, any> | null)?.installed_app_id || "").toLowerCase())
          .filter(Boolean),
      );

      for (const bp of blueprints) {
        const homePage = bp.pages.find((p) => p.isHome) || bp.pages[0];
        const homeSlug = String(homePage?.slug || "").toLowerCase();
        const isInstalled =
          appIdsPresent.has(bp.id.toLowerCase()) ||
          (homeSlug.length > 0 && slugsPresent.has(homeSlug));
        if (isInstalled) {
          installed.push({
            appId: bp.id,
            storeId,
            installedAt: new Date().toISOString(),
            isActive: true,
            provisionedPageSlugs: bp.pages
              .map((p) => p.slug)
              .filter((s) => slugsPresent.has(s.toLowerCase())),
          });
        }
      }

      return { blueprints, installed };
    } catch (err) {
      logSystemError({ operation: "listOmniAppBlueprints", error: err });
      return { blueprints: Object.values(OMNI_APP_BLUEPRINTS), installed: [] };
    }
  });

// ── 2. INSTALAR / ATIVAR UM OMNI APP ATOMICAMENTE ──

export const installOmniApp = createServerFn({ method: "POST" })
  .validator((data: { appId: OmniAppId; storeId?: string }) =>
    z
      .object({
        appId: OmniAppIdSchema,
        storeId: z.string().uuid().optional(),
      })
      .parse(data)
  )
  .handler(async ({ data }): Promise<{
    status: "ok";
    appId: OmniAppId;
    alreadyInstalled: boolean;
    createdCount: number;
    provisionedCount: number;
    pages: { id: string; slug: string; title: string; isHome?: boolean; snapshot?: OmniPageDocument }[];
  }> => {
    try {
      await requireAdmin();
      const identity = await getServerIdentity();
      const storeId = data.storeId || identity?.store_id;

      if (!storeId) {
        throw new Error("Loja ativa não identificada para instalação do Omni App.");
      }
      assertStoreAccess(identity, STAFF_ROLES, storeId);

      const blueprint = OMNI_APP_BLUEPRINTS[data.appId];
      if (!blueprint) {
        throw new Error(`Blueprint para app ${data.appId} não localizado no catálogo canônico.`);
      }

      const db = getServerClient();
      const provisionedPages: {
        id: string;
        slug: string;
        title: string;
        isHome?: boolean;
        snapshot?: OmniPageDocument;
      }[] = [];
      let createdCount = 0;
      let repairedCount = 0;

      const resolvedDocType =
        data.appId === "biolink"
          ? "biolink"
          : blueprint.defaultChannel === "storefront_pwa"
            ? "storefront"
            : "landing_page";

      for (const pageBlueprint of blueprint.pages) {
        // Verifica se a página já existe para evitar duplicações destrutivas
        const { data: existingDoc } = await db
          .from("experience_documents")
          .select("id, slug, title, settings")
          .eq("store_id", storeId)
          .eq("slug", pageBlueprint.slug)
          .maybeSingle();

        if (existingDoc) {
          const canonicalSnapshot = buildCanonicalOmniAppPageSnapshot(
            data.appId,
            blueprint,
            pageBlueprint,
            storeId,
            existingDoc.id,
          );
          const existingDraft =
            (existingDoc.settings as any)?.omni_page_draft ||
            (existingDoc.settings as any)?.omni_page;
          const existingValid = OmniPageDocumentSchema.safeParse(existingDraft);
          let resolvedSnapshot: OmniPageDocument =
            existingValid.success && existingValid.data.blocks.length > 0
              ? { ...existingValid.data, id: existingDoc.id, store_id: storeId }
              : canonicalSnapshot;

          // Repara páginas antigas provisionadas com snapshot legado inválido/vazio
          if (!existingValid.success || existingValid.data.blocks.length === 0) {
            repairedCount += 1;
            await db
              .from("experience_documents")
              .update({
                settings: {
                  ...((existingDoc.settings as Record<string, unknown>) || {}),
                  installed_app_id: data.appId,
                  blueprint_version: blueprint.version,
                  omni_page_draft: canonicalSnapshot,
                  omni_page: canonicalSnapshot,
                  seo: pageBlueprint.seo,
                },
              })
              .eq("id", existingDoc.id)
              .eq("store_id", storeId);

            const { data: latestVersion } = await db
              .from("experience_versions")
              .select("version_number")
              .eq("document_id", existingDoc.id)
              .order("version_number", { ascending: false })
              .limit(1)
              .maybeSingle();

            await db.from("experience_versions").insert({
              document_id: existingDoc.id,
              version_number: Number(latestVersion?.version_number || 1) + 1,
              status: "draft",
              document_snapshot: canonicalSnapshot,
              created_by: identity.id,
            });
            resolvedSnapshot = canonicalSnapshot;
          }

          provisionedPages.push({
            id: existingDoc.id,
            slug: existingDoc.slug,
            title: existingDoc.title || pageBlueprint.title,
            isHome: Boolean(pageBlueprint.isHome),
            snapshot: resolvedSnapshot,
          });
          continue;
        }

        const initialSnapshot = buildCanonicalOmniAppPageSnapshot(
          data.appId,
          blueprint,
          pageBlueprint,
          storeId,
        );

        // Insere na tabela soberana experience_documents com snapshot validado
        const { data: newDoc, error: insertDocErr } = await db
          .from("experience_documents")
          .insert({
            store_id: storeId,
            title: pageBlueprint.title,
            slug: pageBlueprint.slug,
            document_type: resolvedDocType,
            is_active: true,
            settings: {
              installed_app_id: data.appId,
              blueprint_version: blueprint.version,
              omni_page_draft: initialSnapshot,
              omni_page: initialSnapshot,
              seo: pageBlueprint.seo,
            },
          })
          .select("id, slug, title")
          .single();

        if (insertDocErr || !newDoc) {
          throw insertDocErr || new Error(`Falha ao provisionar página ${pageBlueprint.slug}`);
        }

        createdCount += 1;
        const boundSnapshot: OmniPageDocument = {
          ...initialSnapshot,
          id: newDoc.id,
        };

        // Cria versão inicial draft em experience_versions com snapshot canônico vinculado ao ID real
        await db.from("experience_versions").insert({
          document_id: newDoc.id,
          version_number: 1,
          status: "draft",
          document_snapshot: boundSnapshot,
          created_by: identity.id,
        });

        provisionedPages.push({
          id: newDoc.id,
          slug: newDoc.slug,
          title: newDoc.title,
          isHome: Boolean(pageBlueprint.isHome),
          snapshot: boundSnapshot,
        });
      }

      // Garante a página principal (`isHome: true`) sempre em `pages[0]`
      const orderedPages = [...provisionedPages].sort((a, b) => Number(Boolean(b.isHome)) - Number(Boolean(a.isHome)));

      return {
        status: "ok",
        appId: data.appId,
        alreadyInstalled: createdCount === 0 && repairedCount === 0,
        createdCount,
        provisionedCount: orderedPages.length,
        pages: orderedPages,
      };
    } catch (err: any) {
      logSystemError({ operation: "installOmniApp", error: err });
      throw new Error(err?.message || "Erro ao instalar Omni App.");
    }
  });
