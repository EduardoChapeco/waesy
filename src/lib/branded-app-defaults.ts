import type {
  AppNavTabConfig,
  BrandedAppNicheFeatures,
  BrandedAppSectionDTO,
  BrandedAppTemplateId,
} from "@/types/branded-app";

export function buildDefaultTabsForTemplate(
  templateId: BrandedAppTemplateId,
  nicheFeatures: BrandedAppNicheFeatures = {},
): AppNavTabConfig[] {
  if (templateId === "news_portal") {
    return [
      { id: "home", label: "Início", icon: "Home", kind: "home", enabled: true, order: 0, show_in_bottom_nav: true },
      { id: "noticias", label: "Notícias", icon: "Newspaper", kind: "news", enabled: true, order: 1, show_in_bottom_nav: true },
      { id: "revista", label: "Revista", icon: "BookOpen", kind: "magazine", enabled: true, order: 2, show_in_bottom_nav: true },
      ...(nicheFeatures.enableClientPortal !== false
        ? [{ id: "conta", label: "Assinante", icon: "User", kind: "client_portal" as const, enabled: true, order: 3, show_in_bottom_nav: true }]
        : []),
      { id: "empresa", label: "Redação", icon: "Building2", kind: "about", enabled: true, order: 4, show_in_bottom_nav: true },
    ];
  }

  if (templateId === "digital_magazine") {
    return [
      { id: "home", label: "Banca", icon: "BookOpen", kind: "home", enabled: true, order: 0, show_in_bottom_nav: true },
      { id: "revista", label: "Edição Atual", icon: "BookOpen", kind: "magazine", enabled: true, order: 1, show_in_bottom_nav: true },
      { id: "noticias", label: "Portal", icon: "Newspaper", kind: "news", enabled: true, order: 2, show_in_bottom_nav: true },
      ...(nicheFeatures.enableClientPortal !== false
        ? [{ id: "conta", label: "Assinante", icon: "User", kind: "client_portal" as const, enabled: true, order: 3, show_in_bottom_nav: true }]
        : []),
      { id: "empresa", label: "Editorial", icon: "Building2", kind: "about", enabled: true, order: 4, show_in_bottom_nav: true },
    ];
  }

  const catalogLabel =
    templateId === "tourism_cvc"
      ? "Pacotes"
      : templateId === "delivery_ifood"
        ? "Cardápio"
        : templateId === "events_sympla"
          ? "Eventos"
          : templateId === "services_agenda"
            ? "Serviços"
            : "Catálogo";

  const tabs: AppNavTabConfig[] = [
    {
      id: "home",
      label: "Início",
      icon: "Home",
      kind: "home",
      enabled: true,
      order: 0,
      show_in_bottom_nav: true,
    },
    {
      id: "catalogo",
      label: catalogLabel,
      icon: "LayoutGrid",
      kind: "catalog",
      enabled: true,
      order: 1,
      show_in_bottom_nav: true,
    },
  ];

  if (templateId === "tourism_cvc") {
    const otaEnabled =
      nicheFeatures.enableOtaSearch !== false && nicheFeatures.enableApiQuoter !== false;
    tabs.push({
      id: "cotar",
      label: "Cotar OTA",
      icon: "Search",
      kind: "quoter",
      enabled: otaEnabled,
      order: 2,
      show_in_bottom_nav: true,
    });
    if (nicheFeatures.enableCorporateTravel !== false) {
      tabs.push({
        id: "corporativo",
        label: nicheFeatures.corporateAppLabel || "Corporativo",
        icon: "Briefcase",
        kind: "corporate",
        enabled: true,
        order: 3,
        show_in_bottom_nav: false,
      });
    }
  }

  if (nicheFeatures.enableClientPortal !== false) {
    tabs.push({
      id: "conta",
      label: "Minha Conta",
      icon: "User",
      kind: "client_portal",
      enabled: true,
      order: 4,
      show_in_bottom_nav: true,
    });
  }

  tabs.push({
    id: "empresa",
    label: "Empresa",
    icon: "Building2",
    kind: "about",
    enabled: true,
    order: 5,
    show_in_bottom_nav: true,
  });

  return tabs;
}

export function buildDefaultSectionsForTemplate(
  storeId: string,
  templateId: BrandedAppTemplateId,
  nicheFeatures: BrandedAppNicheFeatures = {},
): BrandedAppSectionDTO[] {
  const prefix = storeId.slice(0, 8);
  const heroSectionType =
    templateId === "tourism_cvc"
      ? "tourism_quote_hero"
      : templateId === "delivery_ifood"
        ? "chef_special_banner"
        : "landing_hero_immersive";

  const baseSections: BrandedAppSectionDTO[] = [
    {
      id: `default-hero-${prefix}`,
      store_id: storeId,
      section_type: heroSectionType,
      section_order: 0,
      title:
        templateId === "tourism_cvc"
          ? "Planeje Sua Próxima Viagem"
          : templateId === "delivery_ifood"
            ? "Sugestão Especial de Hoje"
            : "Bem-vindo ao App Oficial",
      is_active: true,
      layout_mode: "grid",
      source_type: templateId === "tourism_cvc" ? "tourism" : "custom",
      source_id: null,
      tab_id: "home",
      city_filter: null,
      items_limit: 8,
      config: {
        badge: "App Oficial",
        subtitle:
          templateId === "tourism_cvc"
            ? "Pacotes nacionais e internacionais, cruzeiros e atendimento consultivo direto no app."
            : templateId === "delivery_ifood"
              ? "Peça direto pelo aplicativo com preparo fresco e entrega rápida."
              : "Confira destaques, novidades e atendimento direto pelo aplicativo oficial.",
        ctaLabel:
          templateId === "tourism_cvc"
            ? "Solicitar Cotação"
            : templateId === "delivery_ifood"
              ? "Ver Cardápio"
              : "Explorar Catálogo",
        style: {
          aspectRatio: "16:9",
          surface: "elevated",
          radius: "2xl",
          spacing: "default",
          showHeader: false,
        },
      },
    },
  ];

  if (templateId === "news_portal") {
    baseSections.push(
      {
        id: `default-news-feed-${prefix}`,
        store_id: storeId,
        section_type: "news_feed",
        section_order: 1,
        title: "Últimas Notícias do Portal",
        is_active: true,
        layout_mode: "list",
        source_type: "news",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 12,
        config: { showSearch: true },
      },
      {
        id: `default-magazine-rail-${prefix}`,
        store_id: storeId,
        section_type: "magazine_issues_rail",
        section_order: 2,
        title: "Revista Digital Mensal",
        is_active: true,
        layout_mode: "carousel",
        source_type: "magazine",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 6,
        config: { ctaLabel: "Ler Edição" },
      },
      {
        id: `default-magazine-next-${prefix}`,
        store_id: storeId,
        section_type: "magazine_next_issue_promo",
        section_order: 3,
        title: "Próxima Edição da Revista",
        is_active: true,
        layout_mode: "list",
        source_type: "magazine",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 1,
        config: { ctaLabel: "Clique aqui e conheça" },
      },
      {
        id: `default-magazine-sub-${prefix}`,
        store_id: storeId,
        section_type: "magazine_subscription_cta",
        section_order: 4,
        title: "Assine a Revista e o Portal",
        is_active: true,
        layout_mode: "grid",
        source_type: "magazine",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 4,
        config: { ctaLabel: "Assinar Agora" },
      },
    );
    return baseSections;
  }

  if (templateId === "digital_magazine") {
    baseSections.push(
      {
        id: `default-magazine-rail-${prefix}`,
        store_id: storeId,
        section_type: "magazine_issues_rail",
        section_order: 1,
        title: "Edições da Revista",
        is_active: true,
        layout_mode: "grid",
        source_type: "magazine",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 12,
        config: { ctaLabel: "Abrir Revista" },
      },
      {
        id: `default-magazine-next-${prefix}`,
        store_id: storeId,
        section_type: "magazine_next_issue_promo",
        section_order: 2,
        title: "Vem aí na Próxima Edição",
        is_active: true,
        layout_mode: "list",
        source_type: "magazine",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 1,
        config: { ctaLabel: "Clique aqui e conheça" },
      },
      {
        id: `default-magazine-sub-${prefix}`,
        store_id: storeId,
        section_type: "magazine_subscription_cta",
        section_order: 3,
        title: "Clube de Assinantes da Revista",
        is_active: true,
        layout_mode: "grid",
        source_type: "magazine",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 4,
        config: { ctaLabel: "Assinar Revista" },
      },
      {
        id: `default-news-feed-${prefix}`,
        store_id: storeId,
        section_type: "news_feed",
        section_order: 4,
        title: "Matérias em Destaque",
        is_active: true,
        layout_mode: "list",
        source_type: "news",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 8,
        config: {},
      },
    );
    return baseSections;
  }

  if (templateId === "tourism_cvc") {
    const otaEnabled =
      nicheFeatures.enableOtaSearch !== false && nicheFeatures.enableApiQuoter !== false;
    baseSections.push(
      {
        id: `default-tourism-dock-${prefix}`,
        store_id: storeId,
        section_type: "tourism_cvc_dock",
        section_order: 1,
        title: "Canais de Viagem",
        is_active: true,
        layout_mode: "carousel",
        source_type: "tourism",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 10,
        config: {},
      },
      {
        id: `default-tourism-quoter-${prefix}`,
        store_id: storeId,
        section_type: "travel_api_quoter",
        section_order: 2,
        title: "Buscador de Viagens OTA",
        is_active: otaEnabled,
        layout_mode: "list",
        source_type: "api_quoter",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 12,
        config: {},
      },
      {
        id: `default-tourism-offers-${prefix}`,
        store_id: storeId,
        section_type: "product_rail",
        section_order: 3,
        title: "Ofertas e Excursões",
        is_active: true,
        layout_mode: "carousel",
        source_type: "tourism",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 10,
        config: {},
      },
      {
        id: `default-tourism-corp-${prefix}`,
        store_id: storeId,
        section_type: "corporate_travel_cta",
        section_order: 4,
        title: nicheFeatures.corporateAppLabel || "Viagens Corporativas",
        is_active: nicheFeatures.enableCorporateTravel !== false,
        layout_mode: "list",
        source_type: "corporate_cta",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 1,
        config: {
          ctaLabel: nicheFeatures.corporateAppLabel || "Acessar Viagens Corporativas",
          ctaUrl: nicheFeatures.corporateAppUrl || null,
        },
      },
    );
  } else if (templateId === "delivery_ifood") {
    baseSections.push(
      {
        id: `default-delivery-flyers-${prefix}`,
        store_id: storeId,
        section_type: "promotional_flyers",
        section_order: 1,
        title: "Ofertas & Encartes",
        is_active: true,
        layout_mode: "carousel",
        source_type: "offers",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 8,
        config: {},
      },
      {
        id: `default-delivery-menu-${prefix}`,
        store_id: storeId,
        section_type: "delivery_menu",
        section_order: 2,
        title: "Mais Pedidos",
        is_active: true,
        layout_mode: "grid",
        source_type: "all",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 12,
        config: {},
      },
    );
  } else if (templateId === "events_sympla") {
    baseSections.push({
      id: `default-events-rail-${prefix}`,
      store_id: storeId,
      section_type: "events_rail",
      section_order: 1,
      title: "Próximos Eventos",
      is_active: true,
      layout_mode: "grid",
      source_type: "events",
      source_id: null,
      tab_id: "home",
      city_filter: null,
      items_limit: 12,
      config: {},
    });
  } else if (templateId === "services_agenda") {
    baseSections.push({
      id: `default-services-agenda-${prefix}`,
      store_id: storeId,
      section_type: "featured_services",
      section_order: 1,
      title: "Serviços & Horários",
      is_active: true,
      layout_mode: "grid",
      source_type: "services",
      source_id: null,
      tab_id: "home",
      city_filter: null,
      items_limit: 12,
      config: {},
    });
  } else {
    baseSections.push({
      id: `default-product-rail-${prefix}`,
      store_id: storeId,
      section_type: "product_rail",
      section_order: 1,
      title: "Destaques do Catálogo",
      is_active: true,
      layout_mode: "carousel",
      source_type: "featured",
      source_id: null,
      tab_id: "home",
      city_filter: null,
      items_limit: 10,
      config: {},
    });
  }

  baseSections.push({
    id: `default-infinite-${prefix}`,
    store_id: storeId,
    section_type: "infinite_feed",
    section_order: baseSections.length,
    title:
      templateId === "tourism_cvc"
        ? "Todos os Roteiros & Ofertas"
        : templateId === "services_agenda"
          ? "Explorar Serviços & Produtos"
          : "Explorar Tudo",
    is_active: true,
    layout_mode: "infinite",
    source_type:
      templateId === "tourism_cvc"
        ? "tourism"
        : templateId === "events_sympla"
          ? "events"
          : templateId === "services_agenda"
            ? "services"
            : "all",
    source_id: null,
    tab_id: "home",
    city_filter: null,
    items_limit: 12,
    config: {},
  });

  return baseSections;
}

export type BrandedAppPresetKey =
  | BrandedAppTemplateId
  | "wowbook_salons"
  | "auto_workshop"
  | "real_estate";

export function mapVerticalPresetToBaseTemplate(
  presetId: BrandedAppPresetKey,
): BrandedAppTemplateId {
  if (presetId === "wowbook_salons" || presetId === "auto_workshop") {
    return "services_agenda";
  }
  if (presetId === "real_estate") {
    return "standard_catalog";
  }
  return presetId;
}

export function buildDefaultTabsForVerticalPreset(
  presetId: BrandedAppPresetKey,
  nicheFeatures: BrandedAppNicheFeatures = {},
): AppNavTabConfig[] {
  const baseTemplateId = mapVerticalPresetToBaseTemplate(presetId);
  const tabs = buildDefaultTabsForTemplate(baseTemplateId, nicheFeatures);

  if (presetId === "wowbook_salons") {
    return tabs.map((t) =>
      t.id === "catalogo"
        ? { ...t, label: "Agendar" }
        : t.id === "empresa"
          ? { ...t, label: "Salão" }
          : t,
    );
  }
  if (presetId === "auto_workshop") {
    return tabs.map((t) =>
      t.id === "catalogo"
        ? { ...t, label: "Serviços" }
        : t.id === "empresa"
          ? { ...t, label: "Oficina" }
          : t,
    );
  }
  if (presetId === "real_estate") {
    return tabs.map((t) =>
      t.id === "catalogo"
        ? { ...t, label: "Imóveis" }
        : t.id === "empresa"
          ? { ...t, label: "Imobiliária" }
          : t,
    );
  }
  return tabs;
}

export function buildDefaultSectionsForVerticalPreset(
  storeId: string,
  presetId: BrandedAppPresetKey,
  nicheFeatures: BrandedAppNicheFeatures = {},
): BrandedAppSectionDTO[] {
  const prefix = storeId.slice(0, 8);

  if (presetId === "wowbook_salons") {
    return [
      {
        id: `preset-wowbook-banners-${prefix}`,
        store_id: storeId,
        section_type: "banner_carousel",
        section_order: 0,
        title: "Destaques do Salão",
        is_active: true,
        layout_mode: "carousel",
        source_type: "all",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 6,
        config: {},
      },
      {
        id: `preset-wowbook-services-${prefix}`,
        store_id: storeId,
        section_type: "featured_services",
        section_order: 1,
        title: "Serviços & Horários",
        is_active: true,
        layout_mode: "grid",
        source_type: "services",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 12,
        config: {},
      },
      {
        id: `preset-wowbook-team-${prefix}`,
        store_id: storeId,
        section_type: "specialist_team_grid",
        section_order: 2,
        title: "Nossos Especialistas",
        is_active: true,
        layout_mode: "grid",
        source_type: "custom",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 8,
        config: {
          subtitle: "Profissionais prontos para atender no horário reservado.",
          cards: [
            {
              id: "spec-1",
              title: "Equipe de Especialistas",
              subtitle: "Atendimento personalizado no horário agendado.",
              tag: "Equipe",
            },
          ],
        },
      },
      {
        id: `preset-wowbook-reviews-${prefix}`,
        store_id: storeId,
        section_type: "reviews_showcase",
        section_order: 3,
        title: "Avaliações Verificadas",
        is_active: true,
        layout_mode: "carousel",
        source_type: "reviews",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 8,
        config: {},
      },
      {
        id: `preset-wowbook-infinite-${prefix}`,
        store_id: storeId,
        section_type: "infinite_feed",
        section_order: 4,
        title: "Todos os Procedimentos",
        is_active: true,
        layout_mode: "infinite",
        source_type: "services",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 12,
        config: {},
      },
    ];
  }

  if (presetId === "auto_workshop") {
    return [
      {
        id: `preset-auto-banners-${prefix}`,
        store_id: storeId,
        section_type: "banner_carousel",
        section_order: 0,
        title: "Revisão & Campanhas",
        is_active: true,
        layout_mode: "carousel",
        source_type: "all",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 6,
        config: {},
      },
      {
        id: `preset-auto-services-${prefix}`,
        store_id: storeId,
        section_type: "featured_services",
        section_order: 1,
        title: "Serviços Automotivos",
        is_active: true,
        layout_mode: "grid",
        source_type: "services",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 12,
        config: {},
      },
      {
        id: `preset-auto-calc-${prefix}`,
        store_id: storeId,
        section_type: "custom_text_block",
        section_order: 2,
        title: "Estime sua Revisão",
        is_active: true,
        layout_mode: "list",
        source_type: "custom",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 6,
        config: {
          subtitle: "Selecione os serviços automotivos desejados e solicite orçamento direto.",
          ctaLabel: "Solicitar Orçamento",
        },
      },
      {
        id: `preset-auto-contact-${prefix}`,
        store_id: storeId,
        section_type: "contact_hours",
        section_order: 3,
        title: "Oficina & Horários",
        is_active: true,
        layout_mode: "list",
        source_type: "custom",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 1,
        config: {},
      },
      {
        id: `preset-auto-infinite-${prefix}`,
        store_id: storeId,
        section_type: "infinite_feed",
        section_order: 4,
        title: "Explorar Serviços & Peças",
        is_active: true,
        layout_mode: "infinite",
        source_type: "services",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 12,
        config: {},
      },
    ];
  }

  if (presetId === "real_estate") {
    return [
      {
        id: `preset-re-banners-${prefix}`,
        store_id: storeId,
        section_type: "banner_carousel",
        section_order: 0,
        title: "Lançamentos & Destaques",
        is_active: true,
        layout_mode: "carousel",
        source_type: "all",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 6,
        config: {},
      },
      {
        id: `preset-re-classifieds-${prefix}`,
        store_id: storeId,
        section_type: "product_rail",
        section_order: 1,
        title: "Imóveis Selecionados",
        is_active: true,
        layout_mode: "grid",
        source_type: "classifieds",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 12,
        config: {},
      },
      {
        id: `preset-re-features-${prefix}`,
        store_id: storeId,
        section_type: "contact_form",
        section_order: 2,
        title: "Agende sua Visita",
        is_active: true,
        layout_mode: "list",
        source_type: "custom",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 1,
        config: {
          subtitle: "Informe o perfil de imóvel desejado para falar com um corretor.",
          ctaLabel: "Falar com Corretor",
        },
      },
      {
        id: `preset-re-infinite-${prefix}`,
        store_id: storeId,
        section_type: "infinite_feed",
        section_order: 3,
        title: "Todos os Imóveis",
        is_active: true,
        layout_mode: "infinite",
        source_type: "classifieds",
        source_id: null,
        tab_id: "home",
        city_filter: null,
        items_limit: 12,
        config: {},
      },
    ];
  }

  return buildDefaultSectionsForTemplate(
    storeId,
    mapVerticalPresetToBaseTemplate(presetId),
    nicheFeatures,
  );
}
