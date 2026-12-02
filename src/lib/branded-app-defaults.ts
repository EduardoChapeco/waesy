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
  const baseSections: BrandedAppSectionDTO[] = [
    {
      id: `default-banners-${prefix}`,
      store_id: storeId,
      section_type: "banner_carousel",
      section_order: 0,
      title: "Destaques",
      is_active: true,
      layout_mode: "carousel",
      source_type: "all",
      source_id: null,
      tab_id: "home",
      city_filter: null,
      items_limit: 8,
      config: {},
    },
  ];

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
