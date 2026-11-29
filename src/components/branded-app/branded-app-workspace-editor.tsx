import React, { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Layers,
  Palette,
  LayoutGrid,
  Globe,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  ExternalLink,
  Copy,
  CheckCircle2,
  Eye,
  EyeOff,
  LayoutTemplate,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState, ErrorState } from "@/components/state/states";
import { BrandedAppDeviceStage } from "@/components/branded-app/branded-app-device-stage";
import {
  BRANDED_APP_TEMPLATE_OPTIONS as TEMPLATE_OPTIONS,
  TemplateWireframePreview,
} from "@/components/branded-app/template-wireframe-preview";
import { BrandedAppTelemetryPanel } from "@/components/branded-app/studio/branded-app-telemetry-panel";
import { BrandedAppIdentityDomainPanel } from "@/components/branded-app/studio/branded-app-identity-domain-panel";
import { getVisibleBuilderBlocks } from "@/components/builder/registry";
import { isBrandedAppSafeOmniBlock } from "@/lib/branded-app-links";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { type AppIconBundleUrls } from "@/components/ui/image-upload";
import { PwaLegalDisclaimer } from "@/components/pwa/PwaLegalDisclaimer";
import {
  getWorkspaceBrandedAppSetupFn,
  saveBrandedAppConfigAndSectionsFn,
} from "@/services/branded-app.functions";
import { getPwaTelemetryMetrics } from "@/services/pwa.functions";
import {
  WIX_VISUAL_THEMES,
  applyTourismOtaToggleState,
  isTourismOtaEnabled,
  resolveVisualThemeSelection,
  type BrandedAppThemeChoiceId,
  type WixVisualThemeId,
} from "@/lib/branded-app-studio-themes";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { cn } from "@/lib/utils";
import type {
  AppEntryAnimation,
  AppNavTabConfig,
  AppNavTabKind,
  AppSectionLayoutMode,
  AppSectionSourceType,
  BrandedAppNicheFeatures,
  BrandedAppRuntimeBundleDTO,
  BrandedAppSectionDTO,
  BrandedAppSectionType,
  BrandedAppTemplateId,
} from "@/types/branded-app";

const TAB_KIND_LABELS: Record<AppNavTabConfig["kind"], string> = {
  home: "Início",
  catalog: "Catálogo",
  quoter: "Cotação API",
  corporate: "Corporativo",
  forms: "Formulários",
  client_portal: "Minha Conta",
  profile: "Meu Perfil",
  jobs: "Vagas / Empregos",
  news: "Notícias / Blog",
  field_rep: "Representante / Vendas",
  omni_match: "OmniMatch / Tinder",
  about: "Sobre & Contato",
  custom_section: "Seção Extra",
  external_url: "Link Externo",
};

const SECTION_TYPE_OPTIONS: Array<{ value: BrandedAppSectionType; label: string }> = [
  { value: "product_rail", label: "Vitrine de Produtos / Itens" },
  { value: "featured_services", label: "Serviços & Agendamentos" },
  { value: "category_items", label: "Itens de uma Categoria" },
  { value: "collection_items", label: "Itens de uma Coleção" },
  { value: "infinite_feed", label: "Catálogo com Scroll Infinito" },
  { value: "banner_carousel", label: "Carrossel de Banners" },
  { value: "highlight_cards", label: "Cards Editoriais / Destaques" },
  { value: "lead_form", label: "Formulário de Captura (Lead)" },
  { value: "survey_form", label: "Pesquisa / Enquete no App" },
  { value: "tourism_cvc_dock", label: "Barra Rápida de Viagens" },
  { value: "travel_api_quoter", label: "Cotador Direto na API (Turismo)" },
  { value: "corporate_travel_cta", label: "Botão Viagens Corporativas" },
  { value: "events_rail", label: "Agenda de Eventos" },
  { value: "delivery_menu", label: "Cardápio Completo (Delivery)" },
  { value: "promotional_flyers", label: "Encartes e Tabloides" },
  { value: "contact_hours", label: "Sobre, Horários & Como Chegar" },
  { value: "omni_block", label: "Bloco Avançado do Omni Builder" },
  { value: "omni_document", label: "Página Completa do Omni Builder" },
  { value: "jobs_board", label: "Mural de Vagas da Empresa" },
  { value: "news_feed", label: "Notícias & Blogposts" },
  { value: "reviews_showcase", label: "Avaliações Verificadas" },
  { value: "custom_domain_cta", label: "Banner/CTA de Acesso Oficial" },
];

const LAYOUT_MODE_OPTIONS: Array<{ value: AppSectionLayoutMode; label: string }> = [
  { value: "carousel", label: "Carrossel Horizontal" },
  { value: "grid", label: "Grade (Grid)" },
  { value: "list", label: "Lista Compacta" },
  { value: "bento", label: "Mosaico Destaque (Bento)" },
  { value: "infinite", label: "Scroll Infinito" },
];

function buildStarterTemplateData(
  storeId: string,
  templateId: BrandedAppTemplateId,
  features: BrandedAppNicheFeatures,
): { tabs: AppNavTabConfig[]; sections: BrandedAppSectionDTO[] } {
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
    { id: "home", label: "Início", icon: "Home", kind: "home", enabled: true, order: 0, show_in_bottom_nav: true },
    { id: "catalogo", label: catalogLabel, icon: "LayoutGrid", kind: "catalog", enabled: true, order: 1, show_in_bottom_nav: true },
  ];

  if (templateId === "tourism_cvc") {
    const otaEnabled = isTourismOtaEnabled(features);
    tabs.push({
      id: "cotar",
      label: "Cotar OTA",
      icon: "Search",
      kind: "quoter",
      enabled: otaEnabled,
      order: 2,
      show_in_bottom_nav: true,
    });
    tabs.push({
      id: "corporativo",
      label: "Corporativo",
      icon: "Briefcase",
      kind: "corporate",
      enabled: features.enableCorporateTravel !== false,
      order: 3,
      show_in_bottom_nav: false,
    });
  }

  tabs.push({
    id: "formularios",
    label: "Formulários",
    icon: "ClipboardText",
    kind: "forms",
    enabled: false,
    order: 4,
    show_in_bottom_nav: false,
  });
  tabs.push({
    id: "minha_area",
    label: "Minha Conta",
    icon: "User",
    kind: "client_portal",
    enabled: features.enableClientPortal !== false,
    order: 5,
    show_in_bottom_nav: true,
  });
  tabs.push({
    id: "omnimatch",
    label: "Match",
    icon: "Flame",
    kind: "omni_match",
    enabled: true,
    order: 6,
    show_in_bottom_nav: true,
  });
  tabs.push({
    id: "empresa",
    label: "Empresa",
    icon: "Info",
    kind: "about",
    enabled: true,
    order: 7,
    show_in_bottom_nav: true,
  });

  const sections: BrandedAppSectionDTO[] = [];
  if (templateId === "tourism_cvc") {
    const otaEnabled = isTourismOtaEnabled(features);
    sections.push(
      {
        id: `tpl-${Date.now()}-1`,
        store_id: storeId,
        section_type: "tourism_cvc_dock",
        section_order: 0,
        title: "Canais de Viagem",
        is_active: true,
        layout_mode: "carousel",
        source_type: "tourism",
        tab_id: "home",
        items_limit: 9,
        config: {},
      },
      {
        id: `tpl-${Date.now()}-2`,
        store_id: storeId,
        section_type: "travel_api_quoter",
        section_order: 1,
        title: "Buscador de Viagens OTA",
        is_active: otaEnabled,
        layout_mode: "grid",
        source_type: "api_quoter",
        tab_id: "home",
        items_limit: 6,
        config: {},
      },
      {
        id: `tpl-${Date.now()}-banners`,
        store_id: storeId,
        section_type: "banner_carousel",
        section_order: 2,
        title: "Destaques e Campanhas",
        is_active: true,
        layout_mode: "carousel",
        source_type: "all",
        tab_id: "home",
        items_limit: 6,
        config: {},
      },
      {
        id: `tpl-${Date.now()}-offers`,
        store_id: storeId,
        section_type: "product_rail",
        section_order: 3,
        title: "Ofertas e Excursões",
        is_active: true,
        layout_mode: "carousel",
        source_type: "tourism",
        tab_id: "home",
        items_limit: 10,
        config: {},
      },
      {
        id: `tpl-${Date.now()}-3`,
        store_id: storeId,
        section_type: "corporate_travel_cta",
        section_order: 4,
        title: "Viagens Corporativas",
        is_active: features.enableCorporateTravel !== false,
        layout_mode: "list",
        source_type: "corporate_cta",
        tab_id: "home",
        items_limit: 1,
        config: { ctaLabel: features.corporateAppLabel || "Acessar Viagens Corporativas" },
      },
    );
  } else if (templateId === "events_sympla") {
    sections.push({
      id: `tpl-${Date.now()}-1`,
      store_id: storeId,
      section_type: "events_rail",
      section_order: 0,
      title: "Próximos Eventos",
      is_active: true,
      layout_mode: "grid",
      source_type: "events",
      tab_id: "home",
      items_limit: 12,
      config: {},
    });
  } else if (templateId === "services_agenda") {
    sections.push({
      id: `tpl-${Date.now()}-1`,
      store_id: storeId,
      section_type: "featured_services",
      section_order: 0,
      title: "Serviços & Agendamentos",
      is_active: true,
      layout_mode: "grid",
      source_type: "services",
      tab_id: "home",
      items_limit: 12,
      config: {},
    });
  } else {
    sections.push({
      id: `tpl-${Date.now()}-1`,
      store_id: storeId,
      section_type: "banner_carousel",
      section_order: 0,
      title: "Destaques",
      is_active: true,
      layout_mode: "carousel",
      source_type: "all",
      tab_id: "home",
      items_limit: 6,
      config: {},
    });
    sections.push({
      id: `tpl-${Date.now()}-2`,
      store_id: storeId,
      section_type: templateId === "delivery_ifood" ? "delivery_menu" : "product_rail",
      section_order: 1,
      title: templateId === "delivery_ifood" ? "Cardápio Digital" : "Mais Procurados",
      is_active: true,
      layout_mode: templateId === "delivery_ifood" ? "list" : "carousel",
      source_type: "featured",
      tab_id: "home",
      items_limit: 12,
      config: {},
    });
  }

  sections.push({
    id: `tpl-${Date.now()}-inf`,
    store_id: storeId,
    section_type: "infinite_feed",
    section_order: sections.length,
    title: "Explorar Tudo",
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
    tab_id: "home",
    items_limit: 12,
    config: {},
  });

  return { tabs, sections };
}

type WixStudioToolId = "design" | "sections" | "tabs" | "domain";
type DomainSubTabId = "identity" | "telemetry" | "governance";

export interface BrandedAppWorkspaceEditorProps {
  initialTab?:
    | "template"
    | "sections"
    | "identity"
    | "telemetry"
    | "governance"
    | WixStudioToolId;
}

function resolveInitialStudioTool(initialTab?: BrandedAppWorkspaceEditorProps["initialTab"]): {
  tool: WixStudioToolId;
  domainSub: DomainSubTabId;
} {
  if (initialTab === "sections") return { tool: "sections", domainSub: "identity" };
  if (initialTab === "tabs") return { tool: "tabs", domainSub: "identity" };
  if (initialTab === "identity" || initialTab === "domain") {
    return { tool: "domain", domainSub: "identity" };
  }
  if (initialTab === "telemetry") return { tool: "domain", domainSub: "telemetry" };
  if (initialTab === "governance") return { tool: "domain", domainSub: "governance" };
  return { tool: "design", domainSub: "identity" };
}

export function BrandedAppWorkspaceEditor({
  initialTab = "template",
}: BrandedAppWorkspaceEditorProps = {}) {
  const queryClient = useQueryClient();
  const initialStudio = resolveInitialStudioTool(initialTab);
  const sectionCardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const [activeTool, setActiveTool] = useState<WixStudioToolId>(initialStudio.tool);
  const [domainSubTab, setDomainSubTab] = useState<DomainSubTabId>(initialStudio.domainSub);
  const [previewMode, setPreviewMode] = useState<"app" | "splash">("app");
  const [previewDevice, setPreviewDevice] = useState<"mobile" | "desktop">("mobile");
  const [activePreviewTabId, setActivePreviewTabId] = useState<string | undefined>(undefined);
  const [syncBrandKit, setSyncBrandKit] = useState(false);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [themeId, setThemeId] = useState<BrandedAppThemeChoiceId>("classic");
  const [themeHeadingFont, setThemeHeadingFont] = useState<string>("");
  const [themeBodyFont, setThemeBodyFont] = useState<string>("");
  const [textColor, setTextColor] = useState<string>(TOKEN_HEX.neutral900);
  const [savedFingerprint, setSavedFingerprint] = useState<string>("");

  const { data: setup, isLoading, isError, refetch } = useQuery({
    queryKey: ["workspace-branded-app-setup"],
    queryFn: () => getWorkspaceBrandedAppSetupFn({}),
  });

  const {
    data: telemetry,
    isLoading: telemetryLoading,
    isError: telemetryError,
    refetch: refetchTelemetry,
  } = useQuery({
    queryKey: ["store-pwa-telemetry"],
    queryFn: () => getPwaTelemetryMetrics(),
  });

  // Form states
  const [appName, setAppName] = useState("Meu App Oficial");
  const [shortName, setShortName] = useState("App");
  const [description, setDescription] = useState("");
  const [templateId, setTemplateId] = useState<BrandedAppTemplateId>("standard_catalog");
  const [isAppEnabled, setIsAppEnabled] = useState(true);
  const [publishToMarketplace, setPublishToMarketplace] = useState(true);
  const [themeColor, setThemeColor] = useState<string>(TOKEN_HEX.neutral900);
  const [backgroundColor, setBackgroundColor] = useState<string>(TOKEN_HEX.white);
  const [logoSquareUrl, setLogoSquareUrl] = useState<string | null>(null);
  const [icon192Url, setIcon192Url] = useState<string | null>(null);
  const [icon512Url, setIcon512Url] = useState<string | null>(null);
  const [maskableIcon512Url, setMaskableIcon512Url] = useState<string | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [entryAnimation, setEntryAnimation] = useState<AppEntryAnimation>("pulse");
  const [displayMode, setDisplayMode] = useState<"standalone" | "fullscreen" | "minimal-ui" | "browser">("standalone");
  const [customDomain, setCustomDomain] = useState("");
  const [customDomainStatus, setCustomDomainStatus] = useState("pending_dns");
  const [omniPageId, setOmniPageId] = useState<string | null>(null);
  const [allowCustomerSelfSignup, setAllowCustomerSelfSignup] = useState(true);
  const [cityTargetingEnabled, setCityTargetingEnabled] = useState(false);
  const [nicheFeatures, setNicheFeatures] = useState<BrandedAppNicheFeatures>({
    enableOtaSearch: true,
    enableApiQuoter: true,
    enableCorporateTravel: true,
    enableClientPortal: true,
    enableInstallPrompt: true,
  });
  const [navigationTabs, setNavigationTabs] = useState<AppNavTabConfig[]>([]);
  const [sections, setSections] = useState<BrandedAppSectionDTO[]>([]);
  const [legalAccepted, setLegalAccepted] = useState(true);

  useEffect(() => {
    if (!setup) return;
    const { store, appConfig, sections: dbSections } = setup;
    const savedSettings = (appConfig.settings || {}) as Record<string, any>;
    const hydratedThemeColor = appConfig.theme_color || TOKEN_HEX.neutral900;
    const hydratedBgColor = appConfig.background_color || TOKEN_HEX.white;
    const hydratedTextColor = (savedSettings.textColor as string) || TOKEN_HEX.neutral900;
    const hydratedThemeId = (savedSettings.themeId as BrandedAppThemeChoiceId) || "classic";
    const hydratedHeadingFont =
      (savedSettings.themeHeadingFont as string) || setup.brandKit?.headingFont || "";
    const hydratedBodyFont =
      (savedSettings.themeBodyFont as string) || setup.brandKit?.bodyFont || "";

    setAppName(appConfig.app_name || store?.name || "Meu App");
    setShortName(appConfig.short_name || (store?.name || "App").slice(0, 16));
    setDescription(appConfig.description || "");
    setTemplateId(appConfig.template_id);
    setIsAppEnabled(appConfig.is_app_enabled);
    setPublishToMarketplace(store?.waesy_marketplace_enabled !== false);
    setThemeColor(hydratedThemeColor);
    setBackgroundColor(hydratedBgColor);
    setTextColor(hydratedTextColor);
    setThemeId(hydratedThemeId);
    setThemeHeadingFont(hydratedHeadingFont);
    setThemeBodyFont(hydratedBodyFont);
    setLogoSquareUrl(appConfig.logo_square_url || store?.logo_url || null);
    setIcon192Url(appConfig.icon_192_url || store?.logo_url || null);
    setIcon512Url(appConfig.icon_512_url || store?.logo_url || null);
    setMaskableIcon512Url(appConfig.maskable_icon_512_url || null);
    setCoverUrl(appConfig.cover_url || store?.banner_url || null);
    setEntryAnimation(appConfig.entry_animation || "pulse");
    setDisplayMode(appConfig.display_mode || "standalone");
    setCustomDomain(appConfig.custom_domain || store?.custom_domain || "");
    setCustomDomainStatus(appConfig.custom_domain_status || "pending_dns");
    setOmniPageId(appConfig.omni_page_id || null);
    setAllowCustomerSelfSignup(appConfig.allow_customer_self_signup !== false);
    setCityTargetingEnabled(Boolean(appConfig.city_targeting_enabled));
    setNicheFeatures(appConfig.niche_features || {});
    setNavigationTabs(appConfig.navigation_tabs || []);
    setSections(dbSections || []);
    setSavedFingerprint(
      JSON.stringify({
        appName: appConfig.app_name || store?.name || "Meu App",
        shortName: appConfig.short_name || (store?.name || "App").slice(0, 16),
        description: appConfig.description || "",
        templateId: appConfig.template_id,
        isAppEnabled: appConfig.is_app_enabled,
        publishToMarketplace: store?.waesy_marketplace_enabled !== false,
        themeId: hydratedThemeId,
        themeColor: hydratedThemeColor,
        backgroundColor: hydratedBgColor,
        textColor: hydratedTextColor,
        themeHeadingFont: hydratedHeadingFont,
        themeBodyFont: hydratedBodyFont,
        logoSquareUrl: appConfig.logo_square_url || store?.logo_url || null,
        coverUrl: appConfig.cover_url || store?.banner_url || null,
        entryAnimation: appConfig.entry_animation || "pulse",
        displayMode: appConfig.display_mode || "standalone",
        customDomain: appConfig.custom_domain || store?.custom_domain || "",
        omniPageId: appConfig.omni_page_id || null,
        allowCustomerSelfSignup: appConfig.allow_customer_self_signup !== false,
        cityTargetingEnabled: Boolean(appConfig.city_targeting_enabled),
        nicheFeatures: appConfig.niche_features || {},
        tabs: (appConfig.navigation_tabs || []).map((t: any) => `${t.id}:${t.label}:${t.enabled}:${t.order ?? ""}`),
        sections: (dbSections || []).map(
          (s: any, idx: number) =>
            `${s.id}:${idx}:${s.section_type}:${s.title}:${s.is_active}:${s.layout_mode}:${s.source_type}:${s.source_id ?? ""}:${s.tab_id || "home"}:${s.city_filter ?? ""}`,
        ),
      }),
    );
  }, [setup]);

  const currentFingerprint = useMemo(
    () =>
      JSON.stringify({
        appName,
        shortName,
        description,
        templateId,
        isAppEnabled,
        publishToMarketplace,
        themeId,
        themeColor,
        backgroundColor,
        textColor,
        themeHeadingFont,
        themeBodyFont,
        logoSquareUrl,
        coverUrl,
        entryAnimation,
        displayMode,
        customDomain,
        omniPageId,
        allowCustomerSelfSignup,
        cityTargetingEnabled,
        nicheFeatures,
        tabs: navigationTabs.map((t) => `${t.id}:${t.label}:${t.enabled}:${t.order ?? ""}`),
        sections: sections.map(
          (s, idx) =>
            `${s.id}:${idx}:${s.section_type}:${s.title}:${s.is_active}:${s.layout_mode}:${s.source_type}:${s.source_id ?? ""}:${s.tab_id || "home"}:${s.city_filter ?? ""}`,
        ),
      }),
    [
      appName,
      shortName,
      description,
      templateId,
      isAppEnabled,
      publishToMarketplace,
      themeId,
      themeColor,
      backgroundColor,
      textColor,
      themeHeadingFont,
      themeBodyFont,
      logoSquareUrl,
      coverUrl,
      entryAnimation,
      displayMode,
      customDomain,
      omniPageId,
      allowCustomerSelfSignup,
      cityTargetingEnabled,
      nicheFeatures,
      navigationTabs,
      sections,
    ],
  );
  const hasUnsavedChanges = Boolean(savedFingerprint && currentFingerprint !== savedFingerprint);
  const pendingSavedFingerprintRef = useRef<string | null>(null);

  const { mutate: saveAll, isPending: isSaving } = useMutation({
    mutationFn: saveBrandedAppConfigAndSectionsFn,
    onSuccess: (res) => {
      if (pendingSavedFingerprintRef.current) {
        setSavedFingerprint(pendingSavedFingerprintRef.current);
        pendingSavedFingerprintRef.current = null;
      }
      toast.success(
        `App Oficial publicado e sincronizado (versão ${res.cacheVersion})! Os clientes recebem as mudanças automaticamente.`,
      );
      queryClient.invalidateQueries({ queryKey: ["workspace-branded-app-setup"] });
      if (setup?.store?.slug) {
        queryClient.invalidateQueries({ queryKey: ["branded-app", setup.store.slug] });
      }
    },
    onError: (err: unknown) => {
      pendingSavedFingerprintRef.current = null;
      toast.error(err instanceof Error ? err.message : "Erro ao salvar configurações do App.");
    },
  });

  const handleSave = () => {
    pendingSavedFingerprintRef.current = currentFingerprint;
    saveAll({
      data: {
        storeId: setup?.store?.id,
        appName: appName.trim() || "Meu App",
        shortName: shortName.trim() || "App",
        description: description.trim() || null,
        templateId,
        isAppEnabled,
        isPublished: true,
        publishToMarketplace,
        themeColor,
        backgroundColor,
        logoSquareUrl,
        icon192Url,
        icon512Url,
        maskableIcon512Url,
        coverUrl,
        splashImageUrl: logoSquareUrl,
        entryAnimation,
        displayMode,
        orientation: "portrait",
        customDomain: customDomain.trim() || null,
        customDomainStatus: customDomainStatus.trim() || "pending_dns",
        omniPageId: omniPageId || null,
        allowCustomerSelfSignup,
        cityTargetingEnabled,
        navigationTabs,
        nicheFeatures,
        syncBrandKit,
        settings: {
          ...(setup?.appConfig?.settings || {}),
          themeId,
          textColor,
          themeHeadingFont,
          themeBodyFont,
        },
        sections: sections.map((s, idx) => ({
          id: s.id,
          section_type: s.section_type,
          section_order: idx,
          title: s.title,
          is_active: s.is_active,
          layout_mode: s.layout_mode,
          source_type: s.source_type,
          source_id: s.source_id ?? null,
          tab_id: s.tab_id || "home",
          city_filter: s.city_filter ?? null,
          items_limit: s.items_limit || 12,
          config: s.config || {},
        })),
      },
    });
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!isSaving) handleSave();
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [hasUnsavedChanges, isSaving, currentFingerprint]);

  const handleIconBundleUploaded = (urls: AppIconBundleUrls) => {
    setLogoSquareUrl(urls.logoSquareUrl);
    setIcon192Url(urls.icon192Url);
    setIcon512Url(urls.icon512Url);
    setMaskableIcon512Url(urls.maskable512Url);
    toast.success("Logo proporcionalizada nos tamanhos 192px, 512px e Maskable!");
  };

  const handleApplyTemplatePreset = () => {
    if (!setup?.store?.id) return;
    const starter = buildStarterTemplateData(setup.store.id, templateId, nicheFeatures);
    setNavigationTabs(starter.tabs);
    setSections(starter.sections);
    toast.success("Abas e seções padrão do modelo carregadas. Clique em Publicar para aplicar.");
  };

  const handleAddSection = () => {
    if (!setup?.store?.id) return;
    setSections((prev) => [
      ...prev,
      {
        id: `new-sec-${Date.now()}`,
        store_id: setup.store.id,
        section_type: "product_rail",
        section_order: prev.length,
        title: "Nova Seção no App",
        is_active: true,
        layout_mode: "carousel",
        source_type: "all",
        source_id: null,
        tab_id: "home",
        items_limit: 12,
        config: {},
      },
    ]);
  };

  const moveSection = (index: number, delta: -1 | 1) => {
    setSections((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[target];
      copy[target] = copy[index];
      copy[index] = temp;
      return copy;
    });
  };

  const moveTab = (index: number, delta: -1 | 1) => {
    setNavigationTabs((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[target];
      copy[target] = copy[index];
      copy[index] = temp;
      return copy.map((t, idx) => ({ ...t, order: idx }));
    });
  };

  const handleSelectVisualTheme = (choice: WixVisualThemeId | "brand_kit") => {
    if (choice === "brand_kit" && !setup?.brandKit) {
      toast.error("Configure seu Brand Kit antes de importar a identidade.");
      return;
    }
    const resolved = resolveVisualThemeSelection(choice, setup?.brandKit);
    setThemeId(resolved.themeId);
    setThemeColor(resolved.themeColor);
    setBackgroundColor(resolved.backgroundColor);
    setTextColor(resolved.textColor);
    setThemeHeadingFont(resolved.headingFont);
    setThemeBodyFont(resolved.bodyFont);

    if (choice === "brand_kit" && setup?.brandKit) {
      const brandLogo = setup.brandKit.iconUrl || setup.brandKit.mainLogoUrl || null;
      if (brandLogo) {
        setLogoSquareUrl(brandLogo);
        setIcon192Url(brandLogo);
        setIcon512Url(brandLogo);
      }
      if (setup.brandKit.coverUrl && !coverUrl) {
        setCoverUrl(setup.brandKit.coverUrl);
      }
      toast.success("Brand Kit Oficial aplicado no preview.");
    }
  };

  const handleToggleOtaSearch = (enabled: boolean) => {
    const storeId = setup?.store?.id || "store";
    const updated = applyTourismOtaToggleState({
      storeId,
      enabled,
      nicheFeatures,
      sections,
      navigationTabs,
    });
    setNicheFeatures(updated.nicheFeatures);
    setSections(updated.sections);
    setNavigationTabs(updated.navigationTabs);
  };

  const handleToggleTourismSection = (
    sectionType: "tourism_cvc_dock" | "banner_carousel",
    enabled: boolean,
  ) => {
    const storeId = setup?.store?.id || "store";
    setSections((prev) => {
      const exists = prev.some((s) => s.section_type === sectionType);
      if (exists) {
        return prev.map((s) =>
          s.section_type === sectionType ? { ...s, is_active: enabled } : s,
        );
      }
      if (!enabled) return prev;
      const newSec: BrandedAppSectionDTO =
        sectionType === "tourism_cvc_dock"
          ? {
              id: `tpl-${Date.now()}-dock`,
              store_id: storeId,
              section_type: "tourism_cvc_dock",
              section_order: 0,
              title: "Canais de Viagem",
              is_active: true,
              layout_mode: "carousel",
              source_type: "tourism",
              tab_id: "home",
              items_limit: 9,
              config: {},
            }
          : {
              id: `tpl-${Date.now()}-banners`,
              store_id: storeId,
              section_type: "banner_carousel",
              section_order: prev.length,
              title: "Destaques e Campanhas",
              is_active: true,
              layout_mode: "carousel",
              source_type: "all",
              tab_id: "home",
              items_limit: 6,
              config: {},
            };
      return sectionType === "tourism_cvc_dock" ? [newSec, ...prev] : [...prev, newSec];
    });
  };

  const handlePreviewSectionSelected = (secId: string) => {
    setSelectedSectionId(secId);
    setActiveTool("sections");
    const found = sections.find((s) => s.id === secId);
    if (found?.title) {
      toast.info(`Editando seção: ${found.title}`);
    }
    setTimeout(() => {
      sectionCardRefs.current[secId]?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }, 80);
  };

  const livePreviewBundle = useMemo<BrandedAppRuntimeBundleDTO | null>(() => {
    if (!setup?.store || !setup?.appConfig) return null;
    const storeRow = setup.store as Record<string, any>;
    return {
      store: {
        id: storeRow.id,
        name: storeRow.name,
        slug: storeRow.slug,
        description: description || storeRow.description || null,
        phone: storeRow.phone || null,
        whatsapp: storeRow.whatsapp || null,
        email: storeRow.email || null,
        address: storeRow.address || null,
        city: storeRow.city || null,
        state: storeRow.state || null,
        latitude: storeRow.latitude ?? null,
        longitude: storeRow.longitude ?? null,
        logo_url: storeRow.logo_url || null,
        banner_url: storeRow.banner_url || null,
        category: storeRow.category || null,
        primary_niche_id: storeRow.primary_niche_id || null,
        is_verified: Boolean(storeRow.is_verified),
        waesy_marketplace_enabled: publishToMarketplace,
        publish_to_marketplace: publishToMarketplace,
        custom_domain: customDomain || null,
        cnpj: storeRow.cnpj || null,
        website: storeRow.website || null,
        instagram: storeRow.instagram || null,
        ai_knowledge_base: null,
        ai_sales_agent_enabled: storeRow.ai_sales_agent_enabled !== false,
        payment_instructions: storeRow.payment_instructions || null,
        has_pix_key: Boolean(storeRow.pix_key),
        settings: storeRow.settings || {},
      },
      brandKit: setup.brandKit
        ? {
            ...setup.brandKit,
            headingFont: themeHeadingFont || setup.brandKit.headingFont,
            bodyFont: themeBodyFont || setup.brandKit.bodyFont,
          }
        : themeHeadingFont || themeBodyFont
          ? {
              headingFont: themeHeadingFont || null,
              bodyFont: themeBodyFont || null,
            }
          : null,
      appConfig: {
        ...setup.appConfig,
        app_name: appName,
        short_name: shortName,
        description,
        template_id: templateId,
        is_app_enabled: isAppEnabled,
        theme_color: themeColor,
        background_color: backgroundColor,
        logo_square_url: logoSquareUrl,
        icon_192_url: icon192Url,
        icon_512_url: icon512Url,
        maskable_icon_512_url: maskableIcon512Url,
        cover_url: coverUrl,
        entry_animation: entryAnimation,
        display_mode: displayMode,
        custom_domain: customDomain || null,
        custom_domain_status: customDomainStatus || "pending_dns",
        omni_page_id: omniPageId || null,
        allow_customer_self_signup: allowCustomerSelfSignup,
        city_targeting_enabled: cityTargetingEnabled,
        navigation_tabs: navigationTabs,
        niche_features: nicheFeatures,
        settings: {
          ...(setup.appConfig.settings || {}),
          themeId,
          textColor,
          themeHeadingFont,
          themeBodyFont,
        },
      },
      sections: sections.map((s, idx) => ({ ...s, section_order: idx })),
      categories: setup.categories || [],
      collections: (setup.collections || []).map((c: any) => ({
        id: String(c.id),
        name: String(c.name || ""),
        slug: String(c.slug || ""),
        description: c.description ?? null,
        cover_url: c.cover_url ?? null,
        product_ids: Array.isArray(c.product_ids) ? c.product_ids : [],
      })),
      products: setup.previewData?.products || [],
      services: setup.previewData?.services || [],
      bookingResources: [],
      classifieds: setup.previewData?.classifieds || [],
      tourismItems: setup.previewData?.tourismItems || [],
      events: setup.previewData?.events || [],
      banners: setup.previewData?.banners || [],
      flyers: [],
      jobs: [],
      reviews: [],
      posts: [],
      leadForms: setup.forms || [],
      omniDocuments: setup.omniDocuments || [],
    };
  }, [
    setup,
    appName,
    shortName,
    description,
    templateId,
    isAppEnabled,
    publishToMarketplace,
    themeId,
    themeColor,
    backgroundColor,
    textColor,
    themeHeadingFont,
    themeBodyFont,
    logoSquareUrl,
    icon192Url,
    icon512Url,
    maskableIcon512Url,
    coverUrl,
    entryAnimation,
    displayMode,
    customDomain,
    customDomainStatus,
    omniPageId,
    allowCustomerSelfSignup,
    cityTargetingEnabled,
    navigationTabs,
    nicheFeatures,
    sections,
  ]);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (isError || !setup) {
    return (
      <ErrorState
        title="Não foi possível carregar o configurador do App"
        description="Tente recarregar suas configurações da loja e do catálogo."
        onRetry={() => refetch()}
      />
    );
  }

  const storeSlug = setup?.store?.slug || "";
  const publicAppPath = `/app/${storeSlug}`;
  const fullAppUrl =
    typeof window !== "undefined" ? `${window.location.origin}${publicAppPath}` : publicAppPath;

  const otaEnabled = isTourismOtaEnabled(nicheFeatures);
  const safeHex = (raw: string, fallback: string) =>
    /^#[0-9a-f]{6}$/i.test(String(raw || "").trim()) ? raw.trim() : fallback;
  const safeThemeColor = safeHex(themeColor, TOKEN_HEX.neutral900);
  const safeTextColor = safeHex(textColor, TOKEN_HEX.neutral900);
  const safeBackgroundColor = safeHex(backgroundColor, TOKEN_HEX.white);

  return (
    <div className="space-y-4 pb-8">
      {/* Barra Superior Compacta estilo Wix Studio (Salvar sempre visível) */}
      <div className="sticky top-0 z-30 bg-background border-b border-border py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-lg font-semibold tracking-tight text-foreground truncate">
            App Oficial
          </h1>
          <Badge variant={hasUnsavedChanges ? "outline" : "secondary"} className="text-xs shrink-0">
            {hasUnsavedChanges ? "Alterações não salvas" : "Salvo"}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {storeSlug && (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  navigator.clipboard.writeText(fullAppUrl);
                  toast.success("Link do App Oficial copiado!");
                }}
                className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Copy className="size-4" />
                <span>Copiar Link</span>
              </Button>
              <Button
                asChild
                variant="outline"
                className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <a href={publicAppPath} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="size-4" />
                  <span>Abrir App</span>
                </a>
              </Button>
            </>
          )}
          <Button
            type="button"
            variant="default"
            disabled={isSaving}
            onClick={handleSave}
            className="h-11 min-h-11 px-5 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CheckCircle2 className="size-4" />
            <span>{isSaving ? "Salvando..." : "Salvar"}</span>
          </Button>
        </div>
      </div>

      {/* WIX BRANDED APP STUDIO — SPLIT FIXO FULL-HEIGHT (Rail Esquerda 4 Ícones + Drawer 340-380px + Celular SEMPRE Visível) */}
      <div className="waesy-app-studio-split">
        {/* 1. Rail Fina Esquerda (4 ferramentas limpas) */}
        <nav
          aria-label="Ferramentas do Studio do App"
          className="waesy-app-studio-rail rounded-2xl border border-border bg-card p-2"
        >
          {(
            [
              { id: "design", label: "Design & Tema", shortLabel: "Design", icon: Palette },
              { id: "sections", label: "Seções", shortLabel: "Seções", icon: Layers },
              { id: "tabs", label: "Abas", shortLabel: "Abas", icon: LayoutGrid },
              { id: "domain", label: "Domínio & Config", shortLabel: "Domínio", icon: Globe },
            ] as const
          ).map((tool) => {
            const Icon = tool.icon;
            const isSelected = activeTool === tool.id;
            return (
              <Button
                key={tool.id}
                type="button"
                variant={isSelected ? "secondary" : "ghost"}
                aria-label={tool.label}
                aria-pressed={isSelected}
                onClick={() => setActiveTool(tool.id)}
                className={cn(
                  "h-auto min-h-14 px-3 py-2 lg:w-full lg:px-1 rounded-lg flex flex-row lg:flex-col items-center justify-center gap-2 lg:gap-1 shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected
                    ? "bg-primary/10 text-primary hover:bg-primary/15 border border-primary/30"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
                )}
              >
                <Icon className="size-5 shrink-0" />
                <span className="text-xs font-semibold leading-tight text-center">
                  <span className="lg:hidden">{tool.label}</span>
                  <span className="hidden lg:inline">{tool.shortLabel}</span>
                </span>
              </Button>
            );
          })}
        </nav>

        {/* 2. Painel Contextual de Edição (340–380px no desktop) */}
        <aside
          aria-label="Painel contextual do editor"
          className="waesy-app-studio-drawer space-y-6 pb-8"
        >
          {activeTool === "design" && (
            <div className="space-y-6">
              {/* Seletor Visual de Temas (Padrão Wix Studio) */}
              <section className="space-y-3 pb-5 border-b border-border/60">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-foreground">Design &amp; Tema</h2>
                  <Badge variant="outline" className="text-xs">
                    {themeId === "brand_kit"
                      ? "Brand Kit"
                      : WIX_VISUAL_THEMES.find((t) => t.id === themeId)?.label || "Custom"}
                  </Badge>
                </div>

                {/* Cards Visuais de Tema: Nome na fonte do tema + 2 blocos de cor */}
                <div className="grid grid-cols-2 gap-2">
                  {WIX_VISUAL_THEMES.map((preset) => {
                    const isActive = themeId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectVisualTheme(preset.id)}
                        className={cn(
                          "min-h-16 p-3 rounded-xl border text-left space-y-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          isActive
                            ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                            : "border-border bg-card hover:bg-muted/40",
                        )}
                      >
                        <span className={cn("text-sm text-foreground block truncate", preset.fontClass)}>
                          {preset.label}
                        </span>
                        <span className="flex items-center gap-1">
                          <span
                            style={{ "--dyn-bg": preset.primary } as React.CSSProperties}
                            className="size-4 rounded border border-border waesy-dyn-bg"
                          />
                          <span
                            style={{ "--dyn-bg": preset.background } as React.CSSProperties}
                            className="size-4 rounded border border-border waesy-dyn-bg"
                          />
                        </span>
                      </button>
                    );
                  })}

                  {/* Card Usar Brand Kit Oficial */}
                  <button
                    type="button"
                    disabled={!setup.brandKit}
                    onClick={() => handleSelectVisualTheme("brand_kit")}
                    className={cn(
                      "min-h-16 p-3 rounded-xl border text-left space-y-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:cursor-not-allowed",
                      themeId === "brand_kit"
                        ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                        : "border-border bg-card hover:bg-muted/40",
                    )}
                  >
                    <span className="text-xs font-semibold text-foreground block truncate">
                      Usar Brand Kit Oficial
                    </span>
                    <span className="flex items-center gap-1">
                      <span
                        style={
                          {
                            "--dyn-bg": setup.brandKit?.primaryColor || TOKEN_HEX.neutral900,
                          } as React.CSSProperties
                        }
                        className="size-4 rounded border border-border waesy-dyn-bg"
                      />
                      <span
                        style={
                          {
                            "--dyn-bg": setup.brandKit?.backgroundColor || TOKEN_HEX.white,
                          } as React.CSSProperties
                        }
                        className="size-4 rounded border border-border waesy-dyn-bg"
                      />
                    </span>
                  </button>
                </div>

                {/* Ajuste Fino: Primária, Texto, Fundo */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <label className="space-y-1 text-xs">
                    <span className="text-muted-foreground block font-medium">Primária</span>
                    <input
                      type="color"
                      aria-label="Cor Primária"
                      value={safeThemeColor}
                      onChange={(e) => {
                        setThemeColor(e.target.value);
                        setThemeId("custom");
                      }}
                      className="h-11 w-full rounded-lg border border-border bg-background p-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="text-muted-foreground block font-medium">Texto</span>
                    <input
                      type="color"
                      aria-label="Cor do Texto"
                      value={safeTextColor}
                      onChange={(e) => {
                        setTextColor(e.target.value);
                        setThemeId("custom");
                      }}
                      className="h-11 w-full rounded-lg border border-border bg-background p-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="text-muted-foreground block font-medium">Fundo</span>
                    <input
                      type="color"
                      aria-label="Cor de Fundo"
                      value={safeBackgroundColor}
                      onChange={(e) => {
                        setBackgroundColor(e.target.value);
                        setThemeId("custom");
                      }}
                      className="h-11 w-full rounded-lg border border-border bg-background p-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-muted-foreground">Espelhar no Brand Kit</span>
                  <Switch checked={syncBrandKit} onCheckedChange={setSyncBrandKit} />
                </div>
              </section>

              {/* Modelo do Aplicativo */}
              <section className="space-y-3 pb-5 border-b border-border/60">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-foreground">Modelo do App</h2>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleApplyTemplatePreset}
                    className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <RefreshCw className="size-3.5" />
                    <span>Aplicar Padrão</span>
                  </Button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {TEMPLATE_OPTIONS.map((tpl) => {
                    const selected = templateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setTemplateId(tpl.id)}
                        className={cn(
                          "p-3 rounded-xl border text-left space-y-2 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          selected
                            ? "border-primary bg-primary/5"
                            : "border-border bg-card hover:bg-muted/40",
                        )}
                      >
                        <TemplateWireframePreview id={tpl.id} selected={selected} />
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-foreground block truncate">
                            {tpl.label}
                          </span>
                          <span className="text-xs text-muted-foreground block truncate">
                            {tpl.tag}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Recursos de Turismo OTA (Switch Único de Buscador OTA) */}
              {templateId === "tourism_cvc" && (
                <section className="space-y-3 pb-5 border-b border-border/60">
                  <h2 className="text-sm font-semibold text-foreground">Turismo OTA</h2>

                  <div className="divide-y divide-border/60 rounded-xl border border-border bg-card px-3">
                    <div className="py-3 flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-foreground">
                        Exibir Buscador de Viagens OTA
                      </span>
                      <Switch
                        aria-label="Exibir Buscador de Viagens OTA"
                        checked={otaEnabled}
                        onCheckedChange={handleToggleOtaSearch}
                      />
                    </div>

                    <div className="py-3 flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-foreground">
                        Dock de Atalhos Turísticos
                      </span>
                      <Switch
                        aria-label="Dock de Atalhos Turísticos"
                        checked={sections.some((s) => s.section_type === "tourism_cvc_dock" && s.is_active)}
                        onCheckedChange={(v) => handleToggleTourismSection("tourism_cvc_dock", v)}
                      />
                    </div>

                    <div className="py-3 flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-foreground">
                        Carrossel de Banners e Ofertas
                      </span>
                      <Switch
                        aria-label="Carrossel de Banners e Ofertas"
                        checked={sections.some((s) => s.section_type === "banner_carousel" && s.is_active)}
                        onCheckedChange={(v) => handleToggleTourismSection("banner_carousel", v)}
                      />
                    </div>

                    <div className="py-3 flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-foreground">
                        Botão Viagens Corporativas
                      </span>
                      <Switch
                        checked={nicheFeatures.enableCorporateTravel !== false}
                        onCheckedChange={(v) =>
                          setNicheFeatures((prev) => ({ ...prev, enableCorporateTravel: v }))
                        }
                      />
                    </div>
                  </div>

                  {nicheFeatures.enableCorporateTravel !== false && (
                    <div className="space-y-3 pt-1">
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Rótulo Corporativo</Label>
                        <Input
                          value={nicheFeatures.corporateAppLabel || ""}
                          onChange={(e) =>
                            setNicheFeatures((prev) => ({
                              ...prev,
                              corporateAppLabel: e.target.value,
                            }))
                          }
                          placeholder="Acessar Viagens Corporativas"
                          className="h-11 min-h-11 rounded-xl text-xs bg-card"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">URL Externa Corporativa</Label>
                        <Input
                          value={nicheFeatures.corporateAppUrl || ""}
                          onChange={(e) =>
                            setNicheFeatures((prev) => ({
                              ...prev,
                              corporateAppUrl: e.target.value,
                            }))
                          }
                          placeholder="https://corporativo.suaagencia.com.br"
                          className="h-11 min-h-11 rounded-xl text-xs bg-card"
                        />
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Canais Ativos & Recursos (Lista Plana com Divisores — Zero Containeritis) */}
              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-foreground">Canais &amp; Módulos</h2>

                <div className="divide-y divide-border/60 rounded-xl border border-border bg-card px-3">
                  <div className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">
                        App Oficial (/app/{storeSlug})
                      </p>
                    </div>
                    <Switch checked={isAppEnabled} onCheckedChange={setIsAppEnabled} />
                  </div>

                  <div className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">
                        Marketplace (/loja/{storeSlug})
                      </p>
                    </div>
                    <Switch
                      checked={publishToMarketplace}
                      onCheckedChange={setPublishToMarketplace}
                    />
                  </div>

                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-foreground">
                      Aba Minha Área
                    </span>
                    <Switch
                      checked={nicheFeatures.enableClientPortal !== false}
                      onCheckedChange={(v) =>
                        setNicheFeatures((prev) => ({ ...prev, enableClientPortal: v }))
                      }
                    />
                  </div>

                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-foreground">
                      Convite de Instalação PWA
                    </span>
                    <Switch
                      checked={nicheFeatures.enableInstallPrompt !== false}
                      onCheckedChange={(v) =>
                        setNicheFeatures((prev) => ({ ...prev, enableInstallPrompt: v }))
                      }
                    />
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* FERRAMENTA 2: SEÇÕES DA VITRINE (Click-to-Edit Bidirecional) */}
          {activeTool === "sections" && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-foreground">Seções</h2>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleAddSection}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus className="size-4" />
                  <span>Nova Seção</span>
                </Button>
              </div>

              <div className="space-y-3">
                {sections.length === 0 && (
                  <EmptyState
                    title="Nenhuma seção criada"
                    description="Adicione uma seção para compor a tela inicial do aplicativo."
                  />
                )}
                {sections.map((sec, idx) => {
                  const isFocused = selectedSectionId === sec.id;
                  return (
                    <div
                      key={sec.id}
                      ref={(el) => {
                        sectionCardRefs.current[sec.id] = el;
                      }}
                      className={cn(
                        "p-3 rounded-xl border bg-card space-y-3 transition-colors",
                        isFocused
                          ? "border-primary ring-2 ring-primary/30"
                          : "border-border hover:border-foreground/30",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() =>
                              setSections((prev) =>
                                prev.map((s) =>
                                  s.id === sec.id ? { ...s, is_active: !s.is_active } : s,
                                ),
                              )
                            }
                            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {sec.is_active ? (
                              <Eye className="size-4 text-primary" />
                            ) : (
                              <EyeOff className="size-4 text-muted-foreground" />
                            )}
                            <span>{sec.is_active ? "Ativa" : "Oculta"}</span>
                          </Button>
                          <Button
                            type="button"
                            variant={isFocused ? "secondary" : "ghost"}
                            onClick={() => setSelectedSectionId(sec.id)}
                            className="h-11 min-h-11 px-2 rounded-lg text-xs font-mono cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            #{idx + 1}{isFocused ? " · Editando" : ""}
                          </Button>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            type="button"
                            variant="ghost"
                            aria-label="Mover seção para cima"
                            disabled={idx === 0}
                            onClick={() => moveSection(idx, -1)}
                            className="size-11 min-h-11 min-w-11 p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <ArrowUp className="size-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            aria-label="Mover seção para baixo"
                            disabled={idx === sections.length - 1}
                            onClick={() => moveSection(idx, 1)}
                            className="size-11 min-h-11 min-w-11 p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <ArrowDown className="size-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            aria-label="Remover seção"
                            onClick={() => {
                              setSections((prev) => prev.filter((s) => s.id !== sec.id));
                              if (selectedSectionId === sec.id) setSelectedSectionId(null);
                            }}
                            className="size-11 min-h-11 min-w-11 p-0 text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3">
                        <div className="space-y-1">
                          <Label className="text-xs font-semibold">Título</Label>
                          <Input
                            value={sec.title || ""}
                            onChange={(e) =>
                              setSections((prev) =>
                                prev.map((s) => (s.id === sec.id ? { ...s, title: e.target.value } : s)),
                              )
                            }
                            className="h-11 min-h-11 rounded-xl text-xs"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-xs font-semibold">Bloco</Label>
                            <Select
                              value={sec.section_type}
                              onValueChange={(val) =>
                                setSections((prev) =>
                                  prev.map((s) =>
                                    s.id === sec.id
                                      ? { ...s, section_type: val as BrandedAppSectionType }
                                      : s,
                                  ),
                                )
                              }
                            >
                              <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {SECTION_TYPE_OPTIONS.map((opt) => (
                                  <SelectItem key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-1">
                            <Label className="text-xs font-semibold">Formato</Label>
                            <Select
                              value={sec.layout_mode}
                              onValueChange={(val) =>
                                setSections((prev) =>
                                  prev.map((s) =>
                                    s.id === sec.id
                                      ? { ...s, layout_mode: val as AppSectionLayoutMode }
                                      : s,
                                  ),
                                )
                              }
                            >
                              <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {LAYOUT_MODE_OPTIONS.map((opt) => (
                                  <SelectItem key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-xs font-semibold">Origem dos Dados</Label>
                            <Select
                              value={sec.source_type}
                              onValueChange={(val) =>
                                setSections((prev) =>
                                  prev.map((s) =>
                                    s.id === sec.id
                                      ? { ...s, source_type: val as AppSectionSourceType, source_id: null }
                                      : s,
                                  ),
                                )
                              }
                            >
                              <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="all">Todo o Catálogo</SelectItem>
                                <SelectItem value="featured">Destaques</SelectItem>
                                <SelectItem value="offers">Em Oferta</SelectItem>
                                <SelectItem value="category">Categoria</SelectItem>
                                <SelectItem value="collection">Coleção</SelectItem>
                                <SelectItem value="services">Serviços</SelectItem>
                                <SelectItem value="tourism">Turismo</SelectItem>
                                <SelectItem value="events">Eventos</SelectItem>
                                <SelectItem value="classifieds">Portfólio</SelectItem>
                                <SelectItem value="form">Formulário</SelectItem>
                                <SelectItem value="api_quoter">Buscador OTA</SelectItem>
                                <SelectItem value="corporate_cta">Corporativo</SelectItem>
                                <SelectItem value="omni">Omni Builder</SelectItem>
                                <SelectItem value="jobs">Vagas</SelectItem>
                                <SelectItem value="news">Notícias / Blog</SelectItem>
                                <SelectItem value="reviews">Avaliações</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-1">
                            <Label className="text-xs font-semibold">Aba</Label>
                            <Select
                              value={sec.tab_id || "home"}
                              onValueChange={(val) =>
                                setSections((prev) =>
                                  prev.map((s) => (s.id === sec.id ? { ...s, tab_id: val } : s)),
                                )
                              }
                            >
                              <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {navigationTabs.map((t) => (
                                  <SelectItem key={t.id} value={t.id}>
                                    {t.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        {sec.source_type === "category" && (
                          <div className="space-y-1">
                            <Label className="text-xs font-semibold">Categoria</Label>
                            <Select
                              value={sec.source_id || ""}
                              onValueChange={(val) =>
                                setSections((prev) =>
                                  prev.map((s) => (s.id === sec.id ? { ...s, source_id: val } : s)),
                                )
                              }
                            >
                              <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs">
                                <SelectValue placeholder="Escolha a categoria" />
                              </SelectTrigger>
                              <SelectContent>
                                {(setup?.categories || []).map((c: any) => (
                                  <SelectItem key={c.id} value={c.id}>
                                    {c.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}

                        {sec.source_type === "collection" && (
                          <div className="space-y-1">
                            <Label className="text-xs font-semibold">Coleção</Label>
                            <Select
                              value={sec.source_id || ""}
                              onValueChange={(val) =>
                                setSections((prev) =>
                                  prev.map((s) => (s.id === sec.id ? { ...s, source_id: val } : s)),
                                )
                              }
                            >
                              <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs">
                                <SelectValue placeholder="Escolha a coleção" />
                              </SelectTrigger>
                              <SelectContent>
                                {(setup?.collections || []).map((col: any) => (
                                  <SelectItem key={col.id} value={col.id}>
                                    {col.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}

                        {(sec.source_type === "form" ||
                          sec.section_type === "lead_form" ||
                          sec.section_type === "survey_form") && (
                          <div className="space-y-1">
                            <Label className="text-xs font-semibold">Formulário</Label>
                            <Select
                              value={sec.source_id || ""}
                              onValueChange={(val) =>
                                setSections((prev) =>
                                  prev.map((s) => (s.id === sec.id ? { ...s, source_id: val } : s)),
                                )
                              }
                            >
                              <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs">
                                <SelectValue placeholder="Escolha um formulário" />
                              </SelectTrigger>
                              <SelectContent>
                                {(setup?.forms || []).map((f: any) => (
                                  <SelectItem key={f.id} value={f.id}>
                                    {f.title}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}

                        {sec.section_type === "omni_document" && (
                          <div className="space-y-1">
                            <Label className="text-xs font-semibold">Página Omni Builder</Label>
                            <Select
                              value={sec.source_id || String(sec.config?.omni_document_id || "")}
                              onValueChange={(val) =>
                                setSections((prev) =>
                                  prev.map((s) =>
                                    s.id === sec.id
                                      ? {
                                          ...s,
                                          source_type: "omni",
                                          source_id: val,
                                          config: { ...(s.config || {}), omni_document_id: val },
                                        }
                                      : s,
                                  ),
                                )
                              }
                            >
                              <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs">
                                <SelectValue placeholder="Escolha uma página" />
                              </SelectTrigger>
                              <SelectContent>
                                {(setup?.omniDocuments || []).map((doc) => (
                                  <SelectItem key={doc.id} value={doc.id}>
                                    {doc.title} ({doc.slug || "página"})
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}

                        {sec.section_type === "omni_block" && (
                          <div className="space-y-1">
                            <Label className="text-xs font-semibold">Bloco Omni Builder</Label>
                            <Select
                              value={String(sec.config?.omni_block_id || sec.source_id || "")}
                              onValueChange={(val) =>
                                setSections((prev) =>
                                  prev.map((s) =>
                                    s.id === sec.id
                                      ? {
                                          ...s,
                                          source_type: "omni",
                                          source_id: val,
                                          config: { ...(s.config || {}), omni_block_id: val },
                                        }
                                      : s,
                                  ),
                                )
                              }
                            >
                              <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs">
                                <SelectValue placeholder="Selecione um bloco" />
                              </SelectTrigger>
                              <SelectContent>
                                {getVisibleBuilderBlocks()
                                  .filter((blk) => isBrandedAppSafeOmniBlock(blk.id))
                                  .map((blk) => (
                                    <SelectItem key={blk.id} value={blk.id}>
                                      {blk.name} ({blk.category})
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}

                        {cityTargetingEnabled && (
                          <div className="space-y-1">
                            <Label className="text-xs font-semibold">Cidade Alvo</Label>
                            <Input
                              value={sec.city_filter || ""}
                              onChange={(e) =>
                                setSections((prev) =>
                                  prev.map((s) =>
                                    s.id === sec.id ? { ...s, city_filter: e.target.value || null } : s,
                                  ),
                                )
                              }
                              placeholder="Ex: Chapecó, Floripa"
                              className="h-11 min-h-11 rounded-xl text-xs"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* FERRAMENTA 3: ABAS */}
          {activeTool === "tabs" && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-foreground">Abas</h2>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setNavigationTabs((prev) => [
                      ...prev,
                      {
                        id: `tab-${Date.now()}`,
                        label: "Nova Aba",
                        icon: "LayoutGrid",
                        kind: "custom_section",
                        enabled: true,
                        order: prev.length,
                        show_in_bottom_nav: false,
                      },
                    ])
                  }
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus className="size-4" />
                  <span>Nova Aba</span>
                </Button>
              </div>

              <div className="space-y-3">
                {navigationTabs.map((tab, idx) => (
                  <div
                    key={tab.id}
                    className="p-3 rounded-xl border border-border bg-card space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs font-semibold text-foreground cursor-pointer">
                        <Switch
                          checked={tab.enabled !== false}
                          onCheckedChange={(v) =>
                            setNavigationTabs((prev) =>
                              prev.map((t) => (t.id === tab.id ? { ...t, enabled: v } : t)),
                            )
                          }
                        />
                        <span className="truncate">{tab.label || "Aba"}</span>
                      </label>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          variant={activePreviewTabId === tab.id ? "secondary" : "outline"}
                          aria-label={`Visualizar tela ${tab.label}`}
                          onClick={() => {
                            setActivePreviewTabId(tab.id);
                            setPreviewMode("app");
                          }}
                          className="h-11 min-h-11 px-2 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Eye className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          aria-label="Mover aba para cima"
                          onClick={() => moveTab(idx, -1)}
                          disabled={idx === 0}
                          className="size-11 min-h-11 min-w-11 p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <ArrowUp className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          aria-label="Mover aba para baixo"
                          onClick={() => moveTab(idx, 1)}
                          disabled={idx === navigationTabs.length - 1}
                          className="size-11 min-h-11 min-w-11 p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <ArrowDown className="size-4" />
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        value={tab.label}
                        onChange={(e) =>
                          setNavigationTabs((prev) =>
                            prev.map((t) => (t.id === tab.id ? { ...t, label: e.target.value } : t)),
                          )
                        }
                        aria-label="Nome da aba"
                        className="h-11 min-h-11 rounded-xl text-xs font-semibold"
                      />
                      <Select
                        value={tab.kind}
                        onValueChange={(val: AppNavTabKind) =>
                          setNavigationTabs((prev) =>
                            prev.map((t) =>
                              t.id === tab.id
                                ? {
                                    ...t,
                                    kind: val,
                                    icon:
                                      val === "omni_match"
                                        ? "Flame"
                                        : val === "home"
                                          ? "Home"
                                          : val === "catalog"
                                            ? "LayoutGrid"
                                            : val === "quoter"
                                              ? "Search"
                                              : val === "corporate"
                                                ? "Briefcase"
                                                : val === "forms"
                                                  ? "ClipboardText"
                                                  : val === "client_portal" || val === "profile"
                                                    ? "User"
                                                    : val === "jobs"
                                                      ? "Briefcase"
                                                      : val === "news"
                                                        ? "Newspaper"
                                                        : val === "about"
                                                          ? "Info"
                                                          : t.icon,
                                  }
                                : t,
                            ),
                          )
                        }
                      >
                        <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs font-semibold">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(TAB_KIND_LABELS).map(([k, label]) => (
                            <SelectItem key={k} value={k}>
                              {label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground pt-1 border-t border-border/60 cursor-pointer">
                      <span>Fixar na Barra Inferior</span>
                      <Switch
                        checked={tab.show_in_bottom_nav !== false}
                        onCheckedChange={(v) =>
                          setNavigationTabs((prev) =>
                            prev.map((t) =>
                              t.id === tab.id ? { ...t, show_in_bottom_nav: v } : t,
                            ),
                          )
                        }
                      />
                    </label>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-border/60 flex flex-wrap items-center gap-2">
                <Button
                  asChild
                  variant="outline"
                  className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Link to="/workspace/builder" search={{ doc: undefined }}>
                    <LayoutTemplate className="size-4" />
                    <span>Omni Builder</span>
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="ghost"
                  className="h-11 min-h-11 px-3 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Link to="/workspace/catalogo">Catálogo</Link>
                </Button>
                <Button
                  asChild
                  variant="ghost"
                  className="h-11 min-h-11 px-3 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Link to="/workspace/eventos">Eventos</Link>
                </Button>
              </div>
            </section>
          )}

          {/* FERRAMENTA 4: DOMÍNIO & CONFIG (Identidade, Telemetria PWA & Termos) */}
          {activeTool === "domain" && (
            <div className="space-y-4">
              <div className="flex items-center gap-1 rounded-xl bg-muted/50 p-1">
                {(
                  [
                    { id: "identity", label: "Domínio" },
                    { id: "telemetry", label: "Instalações" },
                    { id: "governance", label: "Termos" },
                  ] as const
                ).map((sub) => (
                  <Button
                    key={sub.id}
                    type="button"
                    variant={domainSubTab === sub.id ? "secondary" : "ghost"}
                    onClick={() => setDomainSubTab(sub.id)}
                    className={cn(
                      "flex-1 h-11 min-h-11 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      domainSubTab === sub.id
                        ? "bg-background text-foreground hover:bg-background"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {sub.label}
                  </Button>
                ))}
              </div>

              {domainSubTab === "identity" && (
                <BrandedAppIdentityDomainPanel
                  storeId={setup.store.id}
                  storeSlug={storeSlug}
                  storeName={setup.store.name || appName}
                  appName={appName}
                  onAppNameChange={setAppName}
                  shortName={shortName}
                  onShortNameChange={setShortName}
                  description={description}
                  onDescriptionChange={setDescription}
                  themeColor={themeColor}
                  onThemeColorChange={setThemeColor}
                  backgroundColor={backgroundColor}
                  onBackgroundColorChange={setBackgroundColor}
                  logoSquareUrl={logoSquareUrl}
                  onLogoSquareUrlChange={setLogoSquareUrl}
                  coverUrl={coverUrl}
                  onCoverUrlChange={setCoverUrl}
                  onIconBundleUploaded={handleIconBundleUploaded}
                  entryAnimation={entryAnimation}
                  onEntryAnimationChange={setEntryAnimation}
                  displayMode={displayMode}
                  onDisplayModeChange={setDisplayMode}
                  customDomain={customDomain}
                  onCustomDomainChange={setCustomDomain}
                  customDomainStatus={customDomainStatus}
                  onCustomDomainStatusChange={setCustomDomainStatus}
                  omniPageId={omniPageId}
                  onOmniPageIdChange={setOmniPageId}
                  omniDocuments={setup.omniDocuments || []}
                  allowCustomerSelfSignup={allowCustomerSelfSignup}
                  onAllowCustomerSelfSignupChange={setAllowCustomerSelfSignup}
                  cityTargetingEnabled={cityTargetingEnabled}
                  onCityTargetingEnabledChange={setCityTargetingEnabled}
                />
              )}

              {domainSubTab === "telemetry" && (
                <BrandedAppTelemetryPanel
                  telemetry={telemetry}
                  isLoading={telemetryLoading}
                  isError={telemetryError}
                  onRetry={() => refetchTelemetry()}
                  appUrl={
                    customDomain.trim() && customDomainStatus === "active"
                      ? `https://${customDomain.trim()}`
                      : fullAppUrl
                  }
                  storeName={setup?.store?.name || appName}
                />
              )}

              {domainSubTab === "governance" && (
                <PwaLegalDisclaimer
                  storeName={setup?.store?.name || appName}
                  checked={legalAccepted}
                  onCheckedChange={setLegalAccepted}
                />
              )}
            </div>
          )}
        </aside>

        {/* 3. Palco Central/Direito Persistente: BrandedAppDeviceStage SEMPRE visível em 100% das abas */}
        <section
          aria-label="Palco de prévia do aplicativo"
          className="waesy-app-studio-stage"
        >
          <BrandedAppDeviceStage
            slug={storeSlug}
            cacheVersion={setup?.appConfig?.cache_version || 1}
            liveBundle={livePreviewBundle}
            previewMode={previewMode}
            onPreviewModeChange={setPreviewMode}
            previewDevice={previewDevice}
            onPreviewDeviceChange={setPreviewDevice}
            activeTabId={activePreviewTabId}
            selectedSectionId={selectedSectionId}
            appUrl={
              customDomain.trim() && customDomainStatus === "active"
                ? `https://${customDomain.trim()}`
                : fullAppUrl
            }
            customDomainStatus={customDomainStatus}
            cityTargetingEnabled={cityTargetingEnabled}
            onSelectSection={handlePreviewSectionSelected}
          />
        </section>
      </div>
    </div>
  );
}
