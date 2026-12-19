/**
 * app-document.adapter.ts — Hidratação determinística de store_pwa_configs + store_page_sections
 * para o AppDocument canônico (v2) e projeção reversível de volta para persistência legada
 * durante as Ondas 1–6 (antes da migration aditiva de snapshots Draft/Published da Onda 7).
 */

import { TOKEN_HEX } from "@/lib/design-tokens";
import type {
  AppBottomNavStyle,
  AppHeaderStyle,
  AppNavTabConfig,
  BrandedAppConfigDTO,
  BrandedAppSectionDTO,
} from "@/types/branded-app";
import {
  APP_DOCUMENT_SCHEMA_VERSION,
  AppDocumentSchema,
  type AppChromeVariant,
  type AppDocument,
  type AppNavigationItem,
  type AppSurfaceStyle,
  type AppVertical,
  type ScreenDefinition,
  type VisualNode,
} from "./app-document.schema";

function mapTemplateIdToVertical(templateId?: string | null): AppVertical {
  switch (templateId) {
    case "tourism_cvc":
      return "tourism";
    case "delivery_ifood":
      return "gastronomy";
    case "events_sympla":
      return "events";
    case "services_agenda":
      return "services";
    case "ecommerce_retail":
      return "commerce";
    case "news_portal":
    case "digital_magazine":
      return "editorial";
    default:
      return "general";
  }
}

function mapLegacyHeaderStyleToChromeVariant(raw?: string | null): AppChromeVariant {
  switch (raw) {
    case "superapp":
      return "discovery_greeting";
    case "editorial":
      return "editorial_typo";
    case "classic":
      return "compact";
    case "immersive":
      return "immersive_bleed";
    case "cover_profile":
    case "immersive_bleed":
    case "discovery_greeting":
    case "editorial_typo":
    case "minimal_detail":
    case "compact":
      return raw;
    default:
      return "discovery_greeting";
  }
}

export function mapChromeVariantToLegacyHeaderStyle(variant: AppChromeVariant): AppHeaderStyle {
  switch (variant) {
    case "discovery_greeting":
      return "superapp";
    case "editorial_typo":
      return "editorial";
    case "compact":
    case "minimal_detail":
      return "classic";
    case "cover_profile":
    case "immersive_bleed":
    default:
      return "immersive";
  }
}

function normalizeHex(raw: unknown, fallback: string): string {
  const s = typeof raw === "string" ? raw.trim() : "";
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(s) ? s : fallback;
}

function mapSurfaceStyle(raw: unknown): AppSurfaceStyle {
  const s = String(raw || "clean");
  if (
    s === "flat" ||
    s === "clean" ||
    s === "outlined" ||
    s === "elevated" ||
    s === "editorial" ||
    s === "dark_luxury"
  ) {
    return s;
  }
  return "clean";
}

function mapTabKindToSystemRole(kind?: string): ScreenDefinition["systemRole"] {
  switch (kind) {
    case "home":
      return "home";
    case "catalog":
      return "explore";
    case "quoter":
      return "quote";
    case "client_portal":
      return "portal";
    case "profile":
      return "profile";
    case "about":
      return "about";
    default:
      return "none";
  }
}

export function hydrateAppDocumentFromLegacy(params: {
  storeId: string;
  storeName: string;
  appConfig: BrandedAppConfigDTO;
  sections: BrandedAppSectionDTO[];
}): AppDocument {
  const { storeId, storeName, appConfig, sections } = params;
  const settings = (appConfig.settings || {}) as Record<string, unknown>;

  // Se já existe appDocumentV2 persistido e válido, ele é a fonte canônica de verdade!
  if (settings.appDocumentV2) {
    const parsed = AppDocumentSchema.safeParse(settings.appDocumentV2);
    if (parsed.success && parsed.data.appId === storeId) {
      return parsed.data;
    }
  }

  const vertical = mapTemplateIdToVertical(appConfig.template_id);
  const rawTabs: AppNavTabConfig[] =
    Array.isArray(appConfig.navigation_tabs) && appConfig.navigation_tabs.length > 0
      ? appConfig.navigation_tabs
      : [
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
            id: "explorar",
            label: "Explorar",
            icon: "Compass",
            kind: "catalog",
            enabled: true,
            order: 1,
            show_in_bottom_nav: true,
          },
          {
            id: "minha_area",
            label: vertical === "tourism" ? "Minhas viagens" : "Minha Conta",
            icon: "User",
            kind: "client_portal",
            enabled: true,
            order: 2,
            show_in_bottom_nav: true,
          },
          {
            id: "empresa",
            label: "Atendimento",
            icon: "Info",
            kind: "about",
            enabled: true,
            order: 3,
            show_in_bottom_nav: true,
          },
        ];

  const screensMap = new Map<string, ScreenDefinition>();
  const navItems: AppNavigationItem[] = [];

  for (let i = 0; i < rawTabs.length; i++) {
    const tab = rawTabs[i];
    // Nunca importar aba administrativa "field_rep" / "campo" como tela pública default
    if (tab.kind === "field_rep") continue;
    const screenId = String(tab.id || `screen_${i}`).trim() || `screen_${i}`;
    const safeSlug = screenId.toLowerCase().replace(/[^a-z0-9_-]/g, "_") || `screen_${i}`;
    const isPrivate = tab.kind === "client_portal" || tab.kind === "profile";

    if (!screensMap.has(screenId)) {
      screensMap.set(screenId, {
        id: screenId,
        slug: safeSlug,
        title: tab.label || "Tela",
        kind: isPrivate ? "authenticated" : "public",
        systemRole: mapTabKindToSystemRole(tab.kind),
        accessRoles: [],
        showInNavigation: tab.enabled !== false,
        rootNodeIds: [],
        dataRequirements: [],
      });
    }

    navItems.push({
      id: `nav_${screenId}`,
      label: tab.label || "Tela",
      accessibleName: tab.label || "Tela",
      icon: tab.icon || "Home",
      iconAssetId: null,
      screenId,
      enabled: tab.enabled !== false,
      order: typeof tab.order === "number" ? tab.order : i,
      showInBottomNav: tab.show_in_bottom_nav !== false,
      showInTopTabs: false,
      showLabel: true,
      badgeSource: "none",
      requiresAuth: isPrivate,
    });
  }

  if (screensMap.size === 0) {
    screensMap.set("home", {
      id: "home",
      slug: "home",
      title: "Início",
      kind: "public",
      systemRole: "home",
      accessRoles: [],
      showInNavigation: true,
      rootNodeIds: [],
      dataRequirements: [],
    });
  }

  const nodes: Record<string, VisualNode> = {};
  const sortedSections = [...(sections || [])].sort(
    (a, b) => Number(a.section_order || 0) - Number(b.section_order || 0),
  );

  for (let idx = 0; idx < sortedSections.length; idx++) {
    const sec = sortedSections[idx];
    const targetScreenId = screensMap.has(sec.tab_id || "home")
      ? sec.tab_id || "home"
      : Array.from(screensMap.keys())[0];
    const nodeId = sec.id || `sec_${idx}_${sec.section_type}`;
    const secNode: VisualNode = {
      id: nodeId,
      name: sec.title || sec.section_type,
      locked: false,
      type: "section",
      visibility: {
        visible: sec.is_active !== false,
        showOnMobile: true,
        showOnDesktop: true,
        requiresAuth: false,
        cityFilter: sec.city_filter ?? null,
      },
      props: {
        sectionType: sec.section_type,
        title: sec.title ?? null,
        layoutMode: sec.layout_mode || "carousel",
        columnsMobile: 2,
        columnsDesktop: 4,
        config: (sec.config || {}) as Record<string, unknown>,
      },
    };
    nodes[nodeId] = secNode;
    const screen = screensMap.get(targetScreenId)!;
    screen.rootNodeIds.push(nodeId);
  }

  const rawRadius = String(settings.themeBorderRadius || "0.75rem");
  const borderRadius =
    rawRadius === "0rem" ||
    rawRadius === "0.375rem" ||
    rawRadius === "0.75rem" ||
    rawRadius === "1rem" ||
    rawRadius === "1.5rem"
      ? rawRadius
      : "0.75rem";

  const bottomStyleRaw = String(settings.bottomNavStyle || "floating_pill");
  const bottomStyle: AppBottomNavStyle = (
    [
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
    ] as const
  ).includes(bottomStyleRaw as AppBottomNavStyle)
    ? (bottomStyleRaw as AppBottomNavStyle)
    : "floating_pill";

  return {
    schemaVersion: APP_DOCUMENT_SCHEMA_VERSION,
    appId: storeId,
    templateId: appConfig.template_id || null,
    vertical,
    locale: "pt-BR",
    currency: "BRL",
    timezone: "America/Sao_Paulo",
    theme: {
      presetId: String(settings.themeId || "classic"),
      mode: settings.themeMode === "dark" || settings.themeMode === "system" ? settings.themeMode : "light",
      surfaceStyle: mapSurfaceStyle(settings.themeSurfaceStyle),
      primaryColor: normalizeHex(appConfig.theme_color, TOKEN_HEX.neutral900),
      backgroundColor: normalizeHex(appConfig.background_color, TOKEN_HEX.white),
      textColor: normalizeHex(settings.textColor, TOKEN_HEX.neutral900),
      headingFont: typeof settings.themeHeadingFont === "string" ? settings.themeHeadingFont : "",
      bodyFont: typeof settings.themeBodyFont === "string" ? settings.themeBodyFont : "",
      borderRadius,
      density: "comfortable",
      buttons: {
        primary: {
          variant: "filled",
          shape: "rounded",
          borderWidthPx: 1,
          uppercase: false,
          iconPlacement: "left",
        },
        secondary: {
          variant: "outline",
          shape: "rounded",
          borderWidthPx: 1,
          uppercase: false,
          iconPlacement: "left",
        },
      },
    },
    chrome: {
      variant: mapLegacyHeaderStyleToChromeVariant(settings.headerStyle as string | undefined),
      showLogo: true,
      showStoreName: true,
      showLocation: true,
      showCover: Boolean(appConfig.cover_url),
      showGreeting: vertical === "tourism",
      greetingTemplate: "Olá!",
      headlineText: vertical === "tourism" ? "Pesquise" : appConfig.app_name || storeName,
      taglineText: appConfig.description || "",
      showSearchTrigger: vertical === "commerce" || vertical === "gastronomy",
      searchPlaceholder: "Buscar destinos, pacotes ou serviços",
      showShareAction: true,
      showNotificationsAction: false,
      showCartAction: vertical === "commerce" || vertical === "gastronomy",
      showAvatarAction: false,
      logoAssetId: null,
      coverAssetId: null,
      overlayOpacity: 45,
    },
    navigation: {
      mode: "bottom",
      bottomStyle,
      topStyle: "underline",
      sticky: true,
      items: navItems,
    },
    assets: {},
    screens: Array.from(screensMap.values()),
    nodes,
  };
}

export function projectAppDocumentToLegacySections(
  doc: AppDocument,
  storeId: string,
): BrandedAppSectionDTO[] {
  const result: BrandedAppSectionDTO[] = [];
  let order = 0;
  for (const screen of doc.screens) {
    for (const rootId of screen.rootNodeIds) {
      const node = doc.nodes[rootId];
      if (!node || node.type !== "section") continue;
      const cfg = { ...(node.props.config || {}) } as Record<string, unknown>;
      // Se o nó de seção possui filhos compostos (ex: ServiceTiles / ButtonElements),
      // preserva os filhos estruturados no config para que o runtime unificado os renderize!
      if (node.childIds && node.childIds.length > 0) {
        cfg.__childNodeIds = node.childIds;
        cfg.__childNodes = node.childIds
          .map((cid) => doc.nodes[cid])
          .filter(Boolean);
      }
      result.push({
        id: node.id,
        store_id: storeId,
        section_order: order++,
        section_type: node.props.sectionType,
        title: node.props.title ?? null,
        is_active: node.visibility?.visible !== false,
        layout_mode: node.props.layoutMode,
        source_type: node.props.binding?.sourceType || "all",
        source_id: node.props.binding?.sourceId ?? null,
        tab_id: screen.id,
        city_filter: node.visibility?.cityFilter ?? null,
        items_limit: node.props.binding?.limit || 12,
        config: cfg,
      });
    }
  }
  return result;
}
