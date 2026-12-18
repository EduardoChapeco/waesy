/**
 * canonical-starters.ts — Biblioteca Unificada de Starters Canônicos de AppDocument v2 (Onda 5).
 * Demonstra a mesma infraestrutura gerando aplicativos estruturalmente distintos:
 *  1. tourism_discovery_cvc   (P0 Excelência Tour: Discovery + Dock 5 itens editáveis + Explore + Cotação + Minhas Viagens)
 *  2. wix_profile_community   (Cover Profile com logo sobreposto + Top Tabs + Feed + Agendamento)
 *  3. service_flow_uber       (Busca + Grid 4 tiles + Mapa/Fluxo de Serviço + Tabela de Preços)
 *  4. portal_dashboard_passhub (Portal autenticado KPI + Lista de Atalhos + Histórico)
 */

import { TOKEN_HEX } from "@/lib/design-tokens";
import {
  APP_DOCUMENT_SCHEMA_VERSION,
  AppDocumentSchema,
  type AppChromeConfig,
  type AppDocument,
  type AppNavigationConfig,
  type AppThemeConfig,
  type AppVertical,
  type ScreenDefinition,
  type VisualNode,
} from "../model/app-document.schema";
import { createStableNodeId } from "../model/app-document.commands";

export type CanonicalStarterId =
  | "tourism_discovery_cvc"
  | "wix_profile_community"
  | "service_flow_uber"
  | "portal_dashboard_passhub";

export interface CanonicalStarterMeta {
  id: CanonicalStarterId;
  name: string;
  vertical: AppVertical;
  summary: string;
  chromeVariant: AppChromeConfig["variant"];
  navMode: AppNavigationConfig["mode"];
  requiredCapabilities: string[];
  build: (params: { appId: string; appName: string; primaryColor?: string }) => AppDocument;
}

export const CANONICAL_STARTER_LIBRARY: Record<CanonicalStarterId, CanonicalStarterMeta> = {
  tourism_discovery_cvc: {
    id: "tourism_discovery_cvc",
    name: "Turismo Discovery (Agência & OTA)",
    vertical: "tourism",
    summary:
      "Saudação editorial, dock editável de Pacotes/Passagens/Hotéis/Cruzeiros/Circuitos com upload individual, seção Explore com filtros reais, Cotação OTA e Minhas Viagens autenticadas.",
    chromeVariant: "discovery_greeting",
    navMode: "bottom",
    requiredCapabilities: ["tourismItems", "ota_quoter", "client_portal"],
    build: ({ appId, appName, primaryColor = TOKEN_HEX.blue600 }) => {
      const dockId = createStableNodeId("sec_dock");
      const tilePacotes = createStableNodeId("tile_pacotes");
      const tilePassagens = createStableNodeId("tile_passagens");
      const tileHoteis = createStableNodeId("tile_hoteis");
      const tileCruzeiros = createStableNodeId("tile_cruzeiros");
      const tileCircuitos = createStableNodeId("tile_circuitos");
      const exploreRailId = createStableNodeId("sec_explore");
      const exploreFeedId = createStableNodeId("sec_explore_list");
      const quoterId = createStableNodeId("sec_quoter");
      const tripsId = createStableNodeId("sec_trips");
      const supportHoursId = createStableNodeId("sec_hours");
      const supportFaqId = createStableNodeId("sec_faq");

      const theme: AppThemeConfig = {
        presetId: "tourism_discovery",
        mode: "light",
        surfaceStyle: "flat",
        primaryColor,
        backgroundColor: TOKEN_HEX.white,
        textColor: TOKEN_HEX.neutral900,
        headingFont: "",
        bodyFont: "",
        borderRadius: "1rem",
        density: "comfortable",
        buttons: {
          primary: {
            variant: "filled",
            shape: "pill",
            borderWidthPx: 1,
            uppercase: false,
            iconPlacement: "left",
          },
          secondary: {
            variant: "outline",
            shape: "pill",
            borderWidthPx: 1,
            uppercase: false,
            iconPlacement: "left",
          },
        },
      };

      const chrome: AppChromeConfig = {
        variant: "discovery_greeting",
        showLogo: true,
        showStoreName: false,
        showLocation: true,
        showCover: false,
        showGreeting: true,
        greetingTemplate: "Olá, {nome}!",
        headlineText: "Pesquise",
        taglineText: appName,
        showSearchTrigger: false,
        searchPlaceholder: "Para onde vamos viajar?",
        showShareAction: true,
        showNotificationsAction: false,
        showCartAction: false, // Zero sacola de varejo no Turismo Discovery!
        showAvatarAction: false,
        logoAssetId: null,
        coverAssetId: null,
        overlayOpacity: 40,
      };

      const screens: ScreenDefinition[] = [
        {
          id: "home",
          slug: "inicio",
          title: "Início",
          kind: "public",
          systemRole: "home",
          accessRoles: [],
          showInNavigation: true,
          rootNodeIds: [dockId, exploreRailId],
          dataRequirements: ["tourismItems", "hotOffers", "banners"],
        },
        {
          id: "explore",
          slug: "explorar",
          title: "Explorar",
          kind: "public",
          systemRole: "explore",
          accessRoles: [],
          showInNavigation: true,
          rootNodeIds: [exploreFeedId],
          dataRequirements: ["tourismItems", "hotOffers"],
        },
        {
          id: "quote",
          slug: "cotacao",
          title: "Cotação",
          kind: "public",
          systemRole: "quote",
          accessRoles: [],
          showInNavigation: false,
          chromeOverride: { variant: "minimal_detail", headlineText: "Cotar Viagem" },
          rootNodeIds: [quoterId],
          dataRequirements: [],
        },
        {
          id: "my_trips",
          slug: "minhas-viagens",
          title: "Minhas viagens",
          kind: "authenticated",
          systemRole: "my_trips",
          accessRoles: ["customer"],
          showInNavigation: true,
          rootNodeIds: [tripsId],
          dataRequirements: [],
        },
        {
          id: "support",
          slug: "atendimento",
          title: "Atendimento",
          kind: "public",
          systemRole: "about",
          accessRoles: [],
          showInNavigation: true,
          rootNodeIds: [supportHoursId, supportFaqId],
          dataRequirements: [],
        },
      ];

      const navigation: AppNavigationConfig = {
        mode: "bottom",
        bottomStyle: "solid",
        topStyle: "underline",
        sticky: true,
        items: [
          { id: "nav_home", label: "Início", accessibleName: "Início", icon: "Home", screenId: "home", enabled: true, order: 0, showInBottomNav: true, showInTopTabs: false, showLabel: true, badgeSource: "none", requiresAuth: false },
          { id: "nav_explore", label: "Explorar", accessibleName: "Explorar ofertas", icon: "Compass", screenId: "explore", enabled: true, order: 1, showInBottomNav: true, showInTopTabs: false, showLabel: true, badgeSource: "none", requiresAuth: false },
          { id: "nav_trips", label: "Viagens", accessibleName: "Minhas viagens", icon: "Plane", screenId: "my_trips", enabled: true, order: 2, showInBottomNav: true, showInTopTabs: false, showLabel: true, badgeSource: "trips", requiresAuth: true },
          { id: "nav_support", label: "Ajuda", accessibleName: "Atendimento", icon: "Chat", screenId: "support", enabled: true, order: 3, showInBottomNav: true, showInTopTabs: false, showLabel: true, badgeSource: "none", requiresAuth: false },
        ],
      };

      const nodes: Record<string, VisualNode> = {
        [dockId]: {
          id: dockId,
          type: "section",
          name: "Dock de Serviços",
          locked: false,
          childIds: [tilePacotes, tilePassagens, tileHoteis, tileCruzeiros, tileCircuitos],
          props: {
            sectionType: "tourism_services_grid",
            title: null,
            layoutMode: "dock",
            columnsMobile: 4,
            columnsDesktop: 5,
            config: { dockLayout: "rail" },
          },
        },
        [tilePacotes]: {
          id: tilePacotes,
          type: "service_tile",
          name: "Pacotes",
          locked: false,
          props: {
            label: "Pacotes",
            presentation: "icon_text",
            iconName: "Briefcase",
            imageFit: "contain",
            imageSize: "md",
            aspectRatio: "1/1",
            orientation: "top",
            surfaceStyle: "squircle",
            disabled: false,
            action: { type: "navigate_screen", screenId: "explore", params: { category: "pacotes" } },
          },
        },
        [tilePassagens]: {
          id: tilePassagens,
          type: "service_tile",
          name: "Passagens",
          locked: false,
          props: {
            label: "Passagens",
            presentation: "icon_text",
            iconName: "Plane",
            imageFit: "contain",
            imageSize: "md",
            aspectRatio: "1/1",
            orientation: "top",
            surfaceStyle: "squircle",
            disabled: false,
            action: { type: "navigate_screen", screenId: "quote", params: { service: "flights" } },
          },
        },
        [tileHoteis]: {
          id: tileHoteis,
          type: "service_tile",
          name: "Hotéis",
          locked: false,
          props: {
            label: "Hotéis",
            presentation: "icon_text",
            iconName: "Bed",
            imageFit: "contain",
            imageSize: "md",
            aspectRatio: "1/1",
            orientation: "top",
            surfaceStyle: "squircle",
            disabled: false,
            action: { type: "navigate_screen", screenId: "quote", params: { service: "hotels" } },
          },
        },
        [tileCruzeiros]: {
          id: tileCruzeiros,
          type: "service_tile",
          name: "Cruzeiros",
          locked: false,
          props: {
            label: "Cruzeiros",
            presentation: "icon_text",
            iconName: "Ship",
            imageFit: "contain",
            imageSize: "md",
            aspectRatio: "1/1",
            orientation: "top",
            surfaceStyle: "squircle",
            disabled: false,
            action: { type: "navigate_screen", screenId: "explore", params: { category: "cruzeiros" } },
          },
        },
        [tileCircuitos]: {
          id: tileCircuitos,
          type: "service_tile",
          name: "Circuitos",
          locked: false,
          props: {
            label: "Circuitos",
            presentation: "icon_text",
            iconName: "Compass",
            imageFit: "contain",
            imageSize: "md",
            aspectRatio: "1/1",
            orientation: "top",
            surfaceStyle: "squircle",
            disabled: false,
            action: { type: "navigate_screen", screenId: "explore", params: { category: "circuitos" } },
          },
        },
        [exploreRailId]: {
          id: exploreRailId,
          type: "section",
          name: "Explore",
          locked: false,
          props: {
            sectionType: "tourism_destinations_carousel",
            title: "Explore",
            subtitle: "Descubra lugares e experiências!",
            layoutMode: "carousel",
            columnsMobile: 2,
            columnsDesktop: 4,
            binding: { dataset: "tourismItems", sourceType: "featured", limit: 12, sortBy: "featured" },
            config: { filterChips: ["Pacotes", "Passagens", "Hotéis", "Circuitos"] },
          },
        },
        [exploreFeedId]: {
          id: exploreFeedId,
          type: "section",
          name: "Explorar Ofertas",
          locked: false,
          props: {
            sectionType: "tourism_destinations_carousel",
            title: "Pacotes e Experiências",
            layoutMode: "grid",
            columnsMobile: 1,
            columnsDesktop: 3,
            binding: { dataset: "tourismItems", sourceType: "all", limit: 24, sortBy: "featured" },
            config: { showSearch: true },
          },
        },
        [quoterId]: {
          id: quoterId,
          type: "section",
          name: "Cotador OTA",
          locked: false,
          props: {
            sectionType: "travel_api_quoter",
            title: "Solicitar Cotação",
            layoutMode: "list",
            columnsMobile: 1,
            columnsDesktop: 1,
            config: {},
          },
        },
        [tripsId]: {
          id: tripsId,
          type: "section",
          name: "Minhas Viagens",
          locked: false,
          props: {
            sectionType: "customer_travel_portal",
            title: "Minhas viagens e vouchers",
            layoutMode: "list",
            columnsMobile: 1,
            columnsDesktop: 2,
            config: {},
          },
        },
        [supportHoursId]: {
          id: supportHoursId,
          type: "section",
          name: "Atendimento & Contato",
          locked: false,
          props: {
            sectionType: "contact_hours",
            title: "Fale com nossa equipe",
            layoutMode: "list",
            columnsMobile: 1,
            columnsDesktop: 1,
            config: {},
          },
        },
        [supportFaqId]: {
          id: supportFaqId,
          type: "section",
          name: "Dúvidas Frequentes",
          locked: false,
          props: {
            sectionType: "faq_accordion",
            title: "Perguntas Frequentes",
            layoutMode: "list",
            columnsMobile: 1,
            columnsDesktop: 1,
            config: {},
          },
        },
      };

      return AppDocumentSchema.parse({
        schemaVersion: APP_DOCUMENT_SCHEMA_VERSION,
        appId,
        templateId: "tourism_discovery_cvc",
        vertical: "tourism",
        theme,
        chrome,
        navigation,
        assets: {},
        screens,
        nodes,
      });
    },
  },

  wix_profile_community: {
    id: "wix_profile_community",
    name: "Perfil & Comunidade (Capa Integrada)",
    vertical: "services",
    summary:
      "Capa full-bleed com logo sobreposto na emenda, CTA de destaque, navegação por abas superiores (estilo Wix), atualizações da comunidade e sessões agendáveis.",
    chromeVariant: "cover_profile",
    navMode: "top",
    requiredCapabilities: ["services", "posts", "bookingResources"],
    build: ({ appId, appName, primaryColor = TOKEN_HEX.neutral900 }) => {
      const updatesId = createStableNodeId("sec_updates");
      const sessionsId = createStableNodeId("sec_sessions");
      const calendarId = createStableNodeId("sec_booking");
      const aboutId = createStableNodeId("sec_about");

      return AppDocumentSchema.parse({
        schemaVersion: APP_DOCUMENT_SCHEMA_VERSION,
        appId,
        templateId: "wix_profile_community",
        vertical: "services",
        theme: {
          presetId: "editorial_profile",
          mode: "light",
          surfaceStyle: "clean",
          primaryColor,
          backgroundColor: TOKEN_HEX.white,
          textColor: TOKEN_HEX.neutral900,
          borderRadius: "1rem",
          density: "comfortable",
          buttons: {
            primary: { variant: "filled", shape: "pill", borderWidthPx: 1, uppercase: false, iconPlacement: "left" },
            secondary: { variant: "outline", shape: "pill", borderWidthPx: 1, uppercase: false, iconPlacement: "left" },
          },
        },
        chrome: {
          variant: "cover_profile",
          showLogo: true,
          showStoreName: true,
          showLocation: true,
          showCover: true,
          showGreeting: false,
          headlineText: appName,
          taglineText: "Agendamentos, sessões e comunidade oficial",
          showSearchTrigger: false,
          showShareAction: true,
          showNotificationsAction: true,
          showCartAction: false,
          showAvatarAction: true,
          primaryCtaLabel: "Agendar Agora",
          primaryCtaAction: { type: "navigate_screen", screenId: "schedule" },
          secondaryCtaLabel: "Compartilhar",
          secondaryCtaAction: { type: "share", title: appName },
          overlayOpacity: 25,
        },
        navigation: {
          mode: "top",
          bottomStyle: "minimal",
          topStyle: "underline",
          sticky: true,
          items: [
            { id: "nav_feed", label: "Novidades", icon: "Sparkles", screenId: "home", enabled: true, order: 0, showInBottomNav: false, showInTopTabs: true, showLabel: true },
            { id: "nav_schedule", label: "Agenda", icon: "Calendar", screenId: "schedule", enabled: true, order: 1, showInBottomNav: false, showInTopTabs: true, showLabel: true },
            { id: "nav_about", label: "Sobre", icon: "Info", screenId: "about", enabled: true, order: 2, showInBottomNav: false, showInTopTabs: true, showLabel: true },
          ],
        },
        assets: {},
        screens: [
          { id: "home", slug: "novidades", title: "Novidades", kind: "public", systemRole: "home", rootNodeIds: [updatesId, sessionsId], dataRequirements: ["posts", "services"] },
          { id: "schedule", slug: "agenda", title: "Agenda", kind: "public", systemRole: "explore", rootNodeIds: [calendarId], dataRequirements: ["services", "bookingResources"] },
          { id: "about", slug: "sobre", title: "Sobre", kind: "public", systemRole: "about", rootNodeIds: [aboutId], dataRequirements: [] },
        ],
        nodes: {
          [updatesId]: {
            id: updatesId,
            type: "section",
            name: "Atualizações",
            locked: false,
            props: { sectionType: "social_stream", title: "Atualizações Recentes", layoutMode: "list", columnsMobile: 1, columnsDesktop: 2, binding: { dataset: "posts", sourceType: "all", limit: 10, sortBy: "newest" }, config: {} },
          },
          [sessionsId]: {
            id: sessionsId,
            type: "section",
            name: "Próximas Sessões",
            locked: false,
            props: { sectionType: "featured_services", title: "Serviços & Sessões", layoutMode: "list", columnsMobile: 1, columnsDesktop: 2, binding: { dataset: "services", sourceType: "all", limit: 12, sortBy: "featured" }, config: {} },
          },
          [calendarId]: {
            id: calendarId,
            type: "section",
            name: "Calendário",
            locked: false,
            props: { sectionType: "booking_calendar", title: "Reserve seu horário", layoutMode: "list", columnsMobile: 1, columnsDesktop: 1, binding: { dataset: "bookingResources", sourceType: "all", limit: 12, sortBy: "featured" }, config: {} },
          },
          [aboutId]: {
            id: aboutId,
            type: "section",
            name: "Sobre a Marca",
            locked: false,
            props: { sectionType: "brand_story", title: "Nossa História", layoutMode: "list", columnsMobile: 1, columnsDesktop: 1, config: {} },
          },
        },
      });
    },
  },

  service_flow_uber: {
    id: "service_flow_uber",
    name: "Fluxo de Serviços & Mobilidade",
    vertical: "mobility",
    summary:
      "Busca direta, grade de 4 serviços com mídia própria, seleção comparável de opções, localização em mapa e acompanhamento de atividade.",
    chromeVariant: "discovery_greeting",
    navMode: "bottom",
    requiredCapabilities: ["services", "bookingResources"],
    build: ({ appId, appName, primaryColor = TOKEN_HEX.neutral950 }) => {
      const gridId = createStableNodeId("sec_service_grid");
      const t1 = createStableNodeId("tile_s1");
      const t2 = createStableNodeId("tile_s2");
      const t3 = createStableNodeId("tile_s3");
      const t4 = createStableNodeId("tile_s4");
      const mapId = createStableNodeId("sec_map");
      const pricingId = createStableNodeId("sec_pricing");

      return AppDocumentSchema.parse({
        schemaVersion: APP_DOCUMENT_SCHEMA_VERSION,
        appId,
        templateId: "service_flow_uber",
        vertical: "mobility",
        theme: {
          presetId: "urban_service",
          mode: "light",
          surfaceStyle: "clean",
          primaryColor,
          backgroundColor: TOKEN_HEX.white,
          textColor: TOKEN_HEX.neutral900,
          borderRadius: "0.75rem",
          density: "compact",
        },
        chrome: {
          variant: "discovery_greeting",
          showLogo: true,
          showStoreName: true,
          showLocation: true,
          showGreeting: false,
          headlineText: appName,
          showSearchTrigger: true,
          searchPlaceholder: "Qual serviço você precisa hoje?",
          showShareAction: false,
          showCartAction: false,
          showAvatarAction: true,
        },
        navigation: {
          mode: "bottom",
          bottomStyle: "solid",
          items: [
            { id: "nav_home", label: "Início", icon: "Home", screenId: "home", enabled: true, order: 0, showInBottomNav: true },
            { id: "nav_services", label: "Serviços", icon: "Briefcase", screenId: "services", enabled: true, order: 1, showInBottomNav: true },
          ],
        },
        assets: {},
        screens: [
          { id: "home", slug: "inicio", title: "Início", kind: "public", systemRole: "home", rootNodeIds: [gridId, mapId], dataRequirements: ["services"] },
          { id: "services", slug: "servicos", title: "Serviços", kind: "public", systemRole: "explore", rootNodeIds: [pricingId], dataRequirements: ["services"] },
        ],
        nodes: {
          [gridId]: {
            id: gridId,
            type: "section",
            name: "Serviços Rápidos",
            locked: false,
            childIds: [t1, t2, t3, t4],
            props: { sectionType: "tourism_services_grid", title: "Escolha o atendimento", layoutMode: "grid", columnsMobile: 2, columnsDesktop: 4, config: { dockLayout: "grid" } },
          },
          [t1]: { id: t1, type: "service_tile", name: "Express", locked: false, props: { label: "Express", presentation: "icon_text", iconName: "Car", imageFit: "contain", imageSize: "md", aspectRatio: "1/1", orientation: "top", surfaceStyle: "squircle", disabled: false, action: { type: "navigate_screen", screenId: "services" } } },
          [t2]: { id: t2, type: "service_tile", name: "Agendado", locked: false, props: { label: "Agendado", presentation: "icon_text", iconName: "Calendar", imageFit: "contain", imageSize: "md", aspectRatio: "1/1", orientation: "top", surfaceStyle: "squircle", disabled: false, action: { type: "open_sheet", sheetId: "booking" } } },
          [t3]: { id: t3, type: "service_tile", name: "Localização", locked: false, props: { label: "Unidades", presentation: "icon_text", iconName: "MapPin", imageFit: "contain", imageSize: "md", aspectRatio: "1/1", orientation: "top", surfaceStyle: "squircle", disabled: false, action: { type: "navigate_screen", screenId: "home" } } },
          [t4]: { id: t4, type: "service_tile", name: "Suporte", locked: false, props: { label: "Suporte", presentation: "icon_text", iconName: "Chat", imageFit: "contain", imageSize: "md", aspectRatio: "1/1", orientation: "top", surfaceStyle: "squircle", disabled: false, action: { type: "open_sheet", sheetId: "chat" } } },
          [mapId]: { id: mapId, type: "section", name: "Mapa & Endereço", locked: false, props: { sectionType: "location_map_card", title: "Área de atendimento", layoutMode: "list", columnsMobile: 1, columnsDesktop: 1, config: {} } },
          [pricingId]: { id: pricingId, type: "section", name: "Tabela de Serviços", locked: false, props: { sectionType: "service_pricing_table", title: "Opções e Valores", layoutMode: "list", columnsMobile: 1, columnsDesktop: 2, binding: { dataset: "services", sourceType: "all", limit: 20, sortBy: "featured" }, config: {} } },
        },
      });
    },
  },

  portal_dashboard_passhub: {
    id: "portal_dashboard_passhub",
    name: "Portal & Dashboard do Cliente",
    vertical: "tourism",
    summary:
      "Área autenticada do cliente ou parceiro com saudação pessoal, resumo real de reservas/vouchers, lista horizontal de atalhos rápidos e suporte direto.",
    chromeVariant: "discovery_greeting",
    navMode: "bottom",
    requiredCapabilities: ["client_portal", "coupons"],
    build: ({ appId, appName, primaryColor = TOKEN_HEX.blue700 }) => {
      const portalId = createStableNodeId("sec_portal");
      const shortcutsId = createStableNodeId("sec_shortcuts");
      const s1 = createStableNodeId("tile_reservas");
      const s2 = createStableNodeId("tile_suporte");
      const couponsId = createStableNodeId("sec_coupons");

      return AppDocumentSchema.parse({
        schemaVersion: APP_DOCUMENT_SCHEMA_VERSION,
        appId,
        templateId: "portal_dashboard_passhub",
        vertical: "tourism",
        theme: {
          presetId: "portal_clean",
          mode: "light",
          surfaceStyle: "outlined",
          primaryColor,
          backgroundColor: TOKEN_HEX.neutral50,
          textColor: TOKEN_HEX.neutral900,
          borderRadius: "1rem",
          density: "comfortable",
        },
        chrome: {
          variant: "discovery_greeting",
          showLogo: true,
          showStoreName: false,
          showLocation: false,
          showGreeting: true,
          greetingTemplate: "Olá, {nome}.",
          headlineText: "Sua área exclusiva",
          taglineText: appName,
          showSearchTrigger: false,
          showShareAction: false,
          showNotificationsAction: true,
          showCartAction: false,
          showAvatarAction: true,
        },
        navigation: {
          mode: "bottom",
          bottomStyle: "floating_pill",
          items: [
            { id: "nav_portal", label: "Início", icon: "Home", screenId: "home", enabled: true, order: 0, showInBottomNav: true, requiresAuth: true },
            { id: "nav_coupons", label: "Benefícios", icon: "Ticket", screenId: "benefits", enabled: true, order: 1, showInBottomNav: true, requiresAuth: true },
          ],
        },
        assets: {},
        screens: [
          { id: "home", slug: "portal", title: "Portal", kind: "authenticated", systemRole: "portal", accessRoles: ["customer"], rootNodeIds: [portalId, shortcutsId], dataRequirements: [] },
          { id: "benefits", slug: "beneficios", title: "Benefícios", kind: "authenticated", systemRole: "explore", accessRoles: ["customer"], rootNodeIds: [couponsId], dataRequirements: ["coupons"] },
        ],
        nodes: {
          [portalId]: { id: portalId, type: "section", name: "Resumo Autenticado", locked: false, props: { sectionType: "customer_travel_portal", title: "Minhas Reservas", layoutMode: "list", columnsMobile: 1, columnsDesktop: 1, config: {} } },
          [shortcutsId]: {
            id: shortcutsId,
            type: "section",
            name: "Atalhos Gerais",
            locked: false,
            childIds: [s1, s2],
            props: { sectionType: "tourism_services_grid", title: "Geral", layoutMode: "list", columnsMobile: 1, columnsDesktop: 2, config: { dockLayout: "grid" } },
          },
          [s1]: { id: s1, type: "service_tile", name: "Minhas reservas", locked: false, props: { label: "Minhas reservas", subtitle: "Vouchers, datas e documentos emitidos", presentation: "icon_text", iconName: "Ticket", imageFit: "contain", imageSize: "sm", aspectRatio: "1/1", orientation: "left", surfaceStyle: "outlined", disabled: false, action: { type: "navigate_screen", screenId: "home" } } },
          [s2]: { id: s2, type: "service_tile", name: "Suporte", locked: false, props: { label: "Falar com a equipe", subtitle: "Atendimento direto no aplicativo", presentation: "icon_text", iconName: "Chat", imageFit: "contain", imageSize: "sm", aspectRatio: "1/1", orientation: "left", surfaceStyle: "outlined", disabled: false, action: { type: "open_sheet", sheetId: "chat" } } },
          [couponsId]: { id: couponsId, type: "section", name: "Cupons & Benefícios", locked: false, props: { sectionType: "coupons_grid", title: "Seus benefícios ativos", layoutMode: "grid", columnsMobile: 1, columnsDesktop: 2, binding: { dataset: "coupons", sourceType: "all", limit: 12, sortBy: "featured" }, config: {} } },
        },
      });
    },
  },
};

export function materializeCanonicalStarter(
  starterId: CanonicalStarterId,
  params: { appId: string; appName: string; primaryColor?: string },
): AppDocument {
  return CANONICAL_STARTER_LIBRARY[starterId].build(params);
}
