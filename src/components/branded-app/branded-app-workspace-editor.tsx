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
  ArrowLeft,
  ExternalLink,
  Copy,
  CheckCircle2,
  Eye,
  EyeOff,
  LayoutTemplate,
  RefreshCw,
  Home,
  PanelLeftClose,
  PanelLeftOpen,
  Smartphone,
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
import { ImageUpload, type AppIconBundleUrls } from "@/components/ui/image-upload";
import { Textarea } from "@/components/ui/textarea";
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
import {
  buildDefaultSectionsForTemplate,
  buildDefaultTabsForTemplate,
} from "@/lib/branded-app-defaults";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { cn } from "@/lib/utils";
import type {
  AppEntryAnimation,
  AppNavTabConfig,
  AppNavTabKind,
  AppSectionLayoutMode,
  AppSectionSourceType,
  BrandedAppCustomCard,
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
  { value: "custom_text_block", label: "Bloco de Texto & CTA" },
  { value: "lead_form", label: "Formulário de Captura (Lead)" },
  { value: "survey_form", label: "Pesquisa / Enquete no App" },
  { value: "tourism_cvc_dock", label: "Barra Rápida de Viagens" },
  { value: "travel_api_quoter", label: "Cotador Direto na API (Turismo)" },
  { value: "corporate_travel_cta", label: "Botão Viagens Corporativas" },
  { value: "events_rail", label: "Agenda de Eventos" },
  { value: "delivery_menu", label: "Cardápio Completo (Delivery)" },
  { value: "promotional_flyers", label: "Encartes e Tabloides" },
  { value: "coupons_grid", label: "Cupons de Desconto" },
  { value: "gift_cards", label: "Vales-Presente (Gift Cards)" },
  { value: "contact_hours", label: "Sobre, Horários & Como Chegar" },
  { value: "brand_story", label: "História da Marca & Contato" },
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

function resolveDefaultSourceForSectionType(
  sectionType: BrandedAppSectionType,
  fallback: AppSectionSourceType,
): AppSectionSourceType {
  switch (sectionType) {
    case "featured_services":
      return "services";
    case "category_items":
      return "category";
    case "collection_items":
      return "collection";
    case "lead_form":
    case "survey_form":
      return "form";
    case "travel_api_quoter":
      return "api_quoter";
    case "corporate_travel_cta":
      return "corporate_cta";
    case "tourism_cvc_dock":
      return "tourism";
    case "events_rail":
      return "events";
    case "omni_block":
    case "omni_document":
      return "omni";
    case "jobs_board":
      return "jobs";
    case "news_feed":
      return "news";
    case "reviews_showcase":
      return "reviews";
    case "highlight_cards":
    case "custom_text_block":
    case "custom_domain_cta":
      return "custom";
    default:
      return fallback;
  }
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
  const [drawerCollapsed, setDrawerCollapsed] = useState(false);
  const [mobilePane, setMobilePane] = useState<"editor" | "preview">("editor");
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
    queryKey: ["store-pwa-telemetry", setup?.store?.id || "active"],
    queryFn: () => getPwaTelemetryMetrics({ data: { storeId: setup?.store?.id } }),
    enabled: Boolean(setup?.store?.id),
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

    const hydratedLegalAccepted = savedSettings.legalAccepted !== false;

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
    setLegalAccepted(hydratedLegalAccepted);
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
        legalAccepted: hydratedLegalAccepted,
        nicheFeatures: appConfig.niche_features || {},
        tabs: (appConfig.navigation_tabs || []).map(
          (t: any) =>
            `${t.id}:${t.label}:${t.kind}:${t.enabled}:${t.order ?? ""}:${t.show_in_bottom_nav !== false}:${t.target_url ?? ""}:${t.target_category_id ?? ""}:${t.target_form_id ?? ""}`,
        ),
        sections: (dbSections || []).map(
          (s: any, idx: number) =>
            `${s.id}:${idx}:${s.section_type}:${s.title}:${s.is_active}:${s.layout_mode}:${s.source_type}:${s.source_id ?? ""}:${s.tab_id || "home"}:${s.city_filter ?? ""}:${s.items_limit ?? 12}:${JSON.stringify(s.config || {})}`,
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
        legalAccepted,
        nicheFeatures,
        tabs: navigationTabs.map(
          (t) =>
            `${t.id}:${t.label}:${t.kind}:${t.enabled}:${t.order ?? ""}:${t.show_in_bottom_nav !== false}:${t.target_url ?? ""}:${t.target_category_id ?? ""}:${t.target_form_id ?? ""}`,
        ),
        sections: sections.map(
          (s, idx) =>
            `${s.id}:${idx}:${s.section_type}:${s.title}:${s.is_active}:${s.layout_mode}:${s.source_type}:${s.source_id ?? ""}:${s.tab_id || "home"}:${s.city_filter ?? ""}:${s.items_limit ?? 12}:${JSON.stringify(s.config || {})}`,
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
      legalAccepted,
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
    if (!legalAccepted) {
      setActiveTool("domain");
      setDomainSubTab("governance");
      setDrawerCollapsed(false);
      setMobilePane("editor");
      toast.error("Aceite os Termos Gerais e a Política de Privacidade antes de publicar.");
      return;
    }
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
          legalAccepted: true,
          legalAcceptedAt: new Date().toISOString(),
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
    const defaultTabs = buildDefaultTabsForTemplate(templateId, nicheFeatures);
    const defaultSections = buildDefaultSectionsForTemplate(
      setup.store.id,
      templateId,
      nicheFeatures,
    );
    setNavigationTabs(defaultTabs);
    setSections(defaultSections);
    toast.success("Abas e seções padrão do modelo carregadas. Clique em Salvar para aplicar.");
  };

  const handleAddSection = () => {
    if (!setup?.store?.id) return;
    const newSecId = `new-sec-${Date.now()}`;
    const targetTabId = activePreviewTabId || "home";
    setSections((prev) => [
      ...prev,
      {
        id: newSecId,
        store_id: setup.store.id,
        section_type: "product_rail",
        section_order: prev.length,
        title: "Nova Seção no App",
        is_active: true,
        layout_mode: "carousel",
        source_type: "all",
        source_id: null,
        tab_id: targetTabId,
        items_limit: 12,
        config: {},
      },
    ]);
    setSelectedSectionId(newSecId);
    setPreviewMode("app");
    setTimeout(() => {
      sectionCardRefs.current[newSecId]?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }, 60);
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
    setDrawerCollapsed(false);
    setMobilePane("editor");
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
      <div className="w-full min-h-dvh bg-background flex flex-col">
        <div className="h-14 border-b border-border px-4 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <Skeleton className="size-9 rounded-lg" />
            <Skeleton className="h-6 w-40 rounded-lg" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-11 w-28 rounded-lg" />
            <Skeleton className="h-11 w-24 rounded-lg" />
          </div>
        </div>
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-0 overflow-hidden">
          <div className="lg:col-span-5 border-r border-border p-6 space-y-4">
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-48 w-full rounded-2xl" />
            <Skeleton className="h-48 w-full rounded-2xl" />
          </div>
          <div className="lg:col-span-7 bg-muted/25 p-8 flex items-center justify-center">
            <Skeleton className="h-96 w-80 rounded-3xl" />
          </div>
        </div>
      </div>
    );
  }

  if (isError || !setup) {
    return (
      <div className="w-full min-h-dvh bg-background flex flex-col">
        <header className="h-14 border-b border-border px-4 flex items-center gap-3 shrink-0">
          <Link
            to="/workspace"
            aria-label="Voltar ao painel"
            className="size-11 min-h-11 min-w-11 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <span className="text-sm font-bold text-foreground">App Studio</span>
        </header>
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full">
            <ErrorState
              title="Não foi possível carregar o configurador do App"
              description="Tente recarregar suas configurações da loja e do catálogo."
              onRetry={() => refetch()}
            />
          </div>
        </div>
      </div>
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

  const activeToolTitle =
    activeTool === "design"
      ? "Design & Tema"
      : activeTool === "sections"
        ? "Seções do App"
        : activeTool === "tabs"
          ? "Abas & Navegação"
          : "Domínio & Config";

  return (
    <div className="relative w-full flex-1 min-h-0 flex flex-col bg-background text-foreground lg:h-dvh lg:overflow-hidden">
      {/* Barra Superior Fullpage estilo OmniBuilder (Salvar sempre visível) */}
      <header className="h-14 sticky top-0 z-30 bg-background border-b border-border px-3 sm:px-4 flex items-center justify-between gap-2 shrink-0 min-w-0">
        <div className="flex-1 flex items-center gap-2 min-w-0 overflow-hidden">
          <Link
            to="/workspace"
            aria-label="Voltar ao painel"
            title="Voltar ao painel"
            className="size-11 min-h-11 min-w-11 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="size-4" />
          </Link>

          <div className="hidden sm:flex items-center gap-2 px-3 py-1 rounded-lg bg-muted text-foreground border border-border text-xs font-bold tracking-tight shrink-0">
            <Smartphone className="size-3.5 text-primary" />
            <span>App Studio</span>
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-sm font-bold tracking-tight text-foreground truncate max-w-36 sm:max-w-56">
              {appName || "App Oficial"}
            </h1>
            {storeSlug && (
              <span className="hidden xl:inline text-xs font-mono text-muted-foreground truncate max-w-44">
                {publicAppPath}
              </span>
            )}
          </div>

          <div className="hidden md:flex items-center gap-2 px-2 py-1 rounded-md bg-muted/40 border border-border/50 text-xs font-medium shrink-0">
            <span
              className={cn(
                "size-2 rounded-full",
                isSaving
                  ? "bg-primary animate-pulse motion-reduce:animate-none"
                  : hasUnsavedChanges
                    ? "bg-warning"
                    : "bg-success",
              )}
            />
            <span className="text-muted-foreground">
              {isSaving ? "Salvando..." : hasUnsavedChanges ? "Alterações não salvas" : "Salvo"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => setMobilePane((prev) => (prev === "editor" ? "preview" : "editor"))}
            className="lg:hidden h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Eye className="size-4" />
            <span>{mobilePane === "editor" ? "Prévia" : "Editar"}</span>
          </Button>

          {storeSlug && (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  navigator.clipboard.writeText(fullAppUrl);
                  toast.success("Link do App Oficial copiado!");
                }}
                aria-label="Copiar Link do App"
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Copy className="size-4" />
                <span className="hidden sm:inline">Copiar Link</span>
              </Button>
              <Button
                asChild
                variant="outline"
                className="hidden sm:inline-flex h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
            className="h-11 min-h-11 px-4 sm:px-5 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CheckCircle2 className="size-4" />
            <span>{isSaving ? "Salvando..." : "Salvar"}</span>
          </Button>
        </div>
      </header>

      {/* WAESY APP STUDIO — FULLPAGE SPLIT ESTILO OMNIBUILDER (Rail Acoplada + Inspector Espaçoso + Palco Full-Bleed) */}
      <div
        className="waesy-app-studio-split"
        data-drawer-mode={activeTool === "domain" ? "wide" : "default"}
        data-drawer-collapsed={drawerCollapsed ? "true" : "false"}
      >
        {/* 1. Rail Acoplada Esquerda (Padrão OmniBuilder Docked Rail) */}
        <nav
          aria-label="Ferramentas do Studio do App"
          className="waesy-app-studio-rail bg-rail border-b lg:border-b-0 lg:border-r border-sidebar-border px-2 py-2 lg:px-1 lg:py-3 items-center lg:justify-between shrink-0 select-none z-20"
        >
          <div className="flex flex-row lg:flex-col items-center gap-1 lg:w-full">
            {(
              [
                { id: "design", label: "Design & Tema", shortLabel: "Design", icon: Palette },
                { id: "sections", label: "Seções", shortLabel: "Seções", icon: Layers },
                { id: "tabs", label: "Abas", shortLabel: "Abas", icon: LayoutGrid },
                { id: "domain", label: "Domínio & Config", shortLabel: "Domínio", icon: Globe },
              ] as const
            ).map((tool) => {
              const Icon = tool.icon;
              const isSelected = activeTool === tool.id && !drawerCollapsed;
              return (
                <Button
                  key={tool.id}
                  type="button"
                  variant={isSelected ? "secondary" : "ghost"}
                  aria-label={tool.label}
                  aria-pressed={isSelected}
                  onClick={() => {
                    if (activeTool === tool.id && drawerCollapsed) {
                      setDrawerCollapsed(false);
                    } else {
                      setActiveTool(tool.id);
                      setDrawerCollapsed(false);
                    }
                    setMobilePane("editor");
                  }}
                  className={cn(
                    "h-auto min-h-12 px-3 py-2 lg:w-full lg:px-1 rounded-xl flex flex-row lg:flex-col items-center justify-center gap-2 lg:gap-1 shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected
                      ? "bg-rail-active text-foreground border border-border/80 hover:bg-rail-active"
                      : "text-muted-foreground hover:text-foreground hover:bg-rail-hover",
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
          </div>

          <div className="hidden lg:flex flex-col items-center gap-1 pt-2 border-t border-sidebar-border w-full shrink-0">
            <button
              type="button"
              onClick={() => setDrawerCollapsed((prev) => !prev)}
              aria-label={drawerCollapsed ? "Expandir painel lateral" : "Recolher painel lateral"}
              title={drawerCollapsed ? "Expandir painel lateral" : "Recolher painel lateral"}
              className="size-11 min-h-11 min-w-11 rounded-xl flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-rail-hover transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {drawerCollapsed ? (
                <PanelLeftOpen className="size-5" />
              ) : (
                <PanelLeftClose className="size-5" />
              )}
            </button>
            <Link
              to="/workspace/builder"
              search={{ doc: undefined }}
              aria-label="Abrir Omni Builder"
              title="Abrir Omni Builder"
              className="size-11 min-h-11 min-w-11 rounded-xl flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-rail-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <LayoutTemplate className="size-5" />
            </Link>
            <Link
              to="/workspace"
              aria-label="Painel Workspace"
              title="Painel Workspace"
              className="size-11 min-h-11 min-w-11 rounded-xl flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-rail-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Home className="size-5" />
            </Link>
          </div>
        </nav>

        {/* 2. Painel Contextual de Edição (Espaçoso 400px–576px, zero compressão) */}
        <aside
          aria-label="Painel contextual do editor"
          className={cn(
            "waesy-app-studio-drawer bg-card lg:border-r border-border flex flex-col",
            drawerCollapsed && "lg:hidden",
            mobilePane === "preview" && "hidden lg:flex",
          )}
        >
          <div className="sticky top-0 z-10 bg-card border-b border-border/70 px-4 lg:px-6 py-3 flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-foreground truncate">{activeToolTitle}</h2>
            </div>
            <button
              type="button"
              onClick={() => setDrawerCollapsed(true)}
              aria-label="Recolher painel de edição"
              title="Recolher painel"
              className="hidden lg:flex size-11 min-h-11 min-w-11 rounded-lg items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PanelLeftClose className="size-4" />
            </button>
          </div>

          <div className="p-4 lg:p-6 space-y-6 pb-12">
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
                            : "border-border bg-background hover:bg-muted/40",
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
                        : "border-border bg-background hover:bg-muted/40",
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
                            : "border-border bg-background hover:bg-muted/40",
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

                  <div className="divide-y divide-border/60 rounded-xl border border-border bg-background px-3">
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
                          className="h-11 min-h-11 rounded-xl text-xs bg-background"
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
                          className="h-11 min-h-11 rounded-xl text-xs bg-background"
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
                        "p-3 rounded-xl border bg-background space-y-3 transition-colors",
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
                            onClick={() => {
                              setSelectedSectionId(sec.id);
                              setActivePreviewTabId(sec.tab_id || "home");
                              setPreviewMode("app");
                            }}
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
                              onValueChange={(val) => {
                                const nextType = val as BrandedAppSectionType;
                                setSections((prev) =>
                                  prev.map((s) =>
                                    s.id === sec.id
                                      ? {
                                          ...s,
                                          section_type: nextType,
                                          source_type: resolveDefaultSourceForSectionType(
                                            nextType,
                                            s.source_type,
                                          ),
                                          source_id: null,
                                        }
                                      : s,
                                  ),
                                );
                              }}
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
                                <SelectItem value="custom">Conteúdo Editorial</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-1">
                            <Label className="text-xs font-semibold">Aba</Label>
                            <Select
                              value={sec.tab_id || "home"}
                              onValueChange={(val) => {
                                setSections((prev) =>
                                  prev.map((s) => (s.id === sec.id ? { ...s, tab_id: val } : s)),
                                );
                                setActivePreviewTabId(val);
                                setPreviewMode("app");
                              }}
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

                        <div className="space-y-1">
                          <Label className="text-xs font-semibold">Limite de Itens</Label>
                          <Select
                            value={String(sec.items_limit || 12)}
                            onValueChange={(val) =>
                              setSections((prev) =>
                                prev.map((s) =>
                                  s.id === sec.id ? { ...s, items_limit: Number(val) || 12 } : s,
                                ),
                              )
                            }
                          >
                            <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {[4, 6, 8, 10, 12, 16, 24, 36].map((qty) => (
                                <SelectItem key={qty} value={String(qty)}>
                                  {qty} itens
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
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
                          <div className="space-y-2">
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
                            {(sec.source_id || sec.config?.omni_document_id) && (
                              <Button
                                asChild
                                variant="outline"
                                className="w-full h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <Link
                                  to="/workspace/builder/$documentId/editor"
                                  params={{
                                    documentId: String(
                                      sec.source_id || sec.config?.omni_document_id || "",
                                    ),
                                  }}
                                  search={{ from: "pwa" }}
                                >
                                  <ExternalLink className="size-4" />
                                  <span>Editar no Omni Builder</span>
                                </Link>
                              </Button>
                            )}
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

                        {(sec.section_type === "highlight_cards" ||
                          sec.section_type === "custom_text_block") && (() => {
                          const cards: BrandedAppCustomCard[] = Array.isArray(sec.config?.cards)
                            ? sec.config.cards
                            : [];
                          const updateSectionConfig = (
                            patch: Record<string, unknown>,
                          ) =>
                            setSections((prev) =>
                              prev.map((s) =>
                                s.id === sec.id
                                  ? { ...s, config: { ...(s.config || {}), ...patch } }
                                  : s,
                              ),
                            );

                          return (
                            <div className="space-y-3 pt-2 border-t border-border/60">
                              <div className="space-y-1">
                                <Label className="text-xs font-semibold">Subtítulo / Texto</Label>
                                <Textarea
                                  value={String(sec.config?.subtitle || "")}
                                  onChange={(e) =>
                                    updateSectionConfig({
                                      subtitle: e.target.value || undefined,
                                    })
                                  }
                                  placeholder="Mensagem editorial ou resumo do bloco"
                                  rows={2}
                                  className="rounded-xl text-xs"
                                />
                              </div>

                              {cards.length === 0 && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div className="space-y-1">
                                    <Label className="text-xs font-semibold">Texto do Botão</Label>
                                    <Input
                                      value={String(sec.config?.ctaLabel || "")}
                                      onChange={(e) =>
                                        updateSectionConfig({
                                          ctaLabel: e.target.value || undefined,
                                        })
                                      }
                                      placeholder="Ex: Saiba Mais"
                                      className="h-11 min-h-11 rounded-xl text-xs"
                                    />
                                  </div>
                                  <div className="space-y-1">
                                    <Label className="text-xs font-semibold">Link do Botão</Label>
                                    <Input
                                      value={String(sec.config?.ctaUrl || "")}
                                      onChange={(e) =>
                                        updateSectionConfig({
                                          ctaUrl: e.target.value || undefined,
                                        })
                                      }
                                      placeholder="https://... ou /app/..."
                                      className="h-11 min-h-11 rounded-xl text-xs"
                                    />
                                  </div>
                                </div>
                              )}

                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-foreground">
                                  Cards do Bloco ({cards.length})
                                </span>
                                <Button
                                  type="button"
                                  variant="outline"
                                  onClick={() =>
                                    updateSectionConfig({
                                      cards: [
                                        ...cards,
                                        {
                                          id: `card-${Date.now()}`,
                                          title: `Destaque ${cards.length + 1}`,
                                          subtitle: null,
                                          tag: null,
                                          imageUrl: null,
                                          linkUrl: null,
                                        },
                                      ],
                                    })
                                  }
                                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <Plus className="size-4" />
                                  <span>Adicionar Card</span>
                                </Button>
                              </div>

                              {cards.map((card, cardIdx) => (
                                <div
                                  key={card.id || cardIdx}
                                  className="space-y-2 pt-3 border-t border-border/60"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-semibold text-muted-foreground">
                                      Card #{cardIdx + 1}
                                    </span>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      aria-label={`Remover card ${cardIdx + 1}`}
                                      onClick={() =>
                                        updateSectionConfig({
                                          cards: cards.filter((_, i) => i !== cardIdx),
                                        })
                                      }
                                      className="size-11 min-h-11 min-w-11 p-0 text-destructive hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                      <Trash2 className="size-4" />
                                    </Button>
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <Input
                                      value={card.title || ""}
                                      onChange={(e) =>
                                        updateSectionConfig({
                                          cards: cards.map((c, i) =>
                                            i === cardIdx ? { ...c, title: e.target.value } : c,
                                          ),
                                        })
                                      }
                                      placeholder="Título do card"
                                      className="h-11 min-h-11 rounded-xl text-xs font-semibold"
                                    />
                                    <Input
                                      value={card.tag || ""}
                                      onChange={(e) =>
                                        updateSectionConfig({
                                          cards: cards.map((c, i) =>
                                            i === cardIdx
                                              ? { ...c, tag: e.target.value || null }
                                              : c,
                                          ),
                                        })
                                      }
                                      placeholder="Selo (opcional)"
                                      className="h-11 min-h-11 rounded-xl text-xs"
                                    />
                                  </div>
                                  <Input
                                    value={card.subtitle || ""}
                                    onChange={(e) =>
                                      updateSectionConfig({
                                        cards: cards.map((c, i) =>
                                          i === cardIdx
                                            ? { ...c, subtitle: e.target.value || null }
                                            : c,
                                        ),
                                      })
                                    }
                                    placeholder="Descrição curta"
                                    className="h-11 min-h-11 rounded-xl text-xs"
                                  />
                                  <Input
                                    value={card.linkUrl || ""}
                                    onChange={(e) =>
                                      updateSectionConfig({
                                        cards: cards.map((c, i) =>
                                          i === cardIdx
                                            ? { ...c, linkUrl: e.target.value || null }
                                            : c,
                                        ),
                                      })
                                    }
                                    placeholder="Link do card (https://...)"
                                    className="h-11 min-h-11 rounded-xl text-xs"
                                  />
                                  <ImageUpload
                                    value={card.imageUrl || ""}
                                    onChange={(url) =>
                                      updateSectionConfig({
                                        cards: cards.map((c, i) =>
                                          i === cardIdx ? { ...c, imageUrl: url || null } : c,
                                        ),
                                      })
                                    }
                                    bucket="store-assets"
                                    aspectPreset="banner"
                                    label="Imagem do Card"
                                  />
                                </div>
                              ))}
                            </div>
                          );
                        })()}

                        {(sec.section_type === "custom_domain_cta" ||
                          sec.section_type === "corporate_travel_cta") && (
                          <div className="space-y-2 pt-2 border-t border-border/60">
                            <div className="space-y-1">
                              <Label className="text-xs font-semibold">Descrição do Chamado</Label>
                              <Input
                                value={String(sec.config?.subtitle || "")}
                                onChange={(e) =>
                                  setSections((prev) =>
                                    prev.map((s) =>
                                      s.id === sec.id
                                        ? {
                                            ...s,
                                            config: {
                                              ...(s.config || {}),
                                              subtitle: e.target.value || undefined,
                                            },
                                          }
                                        : s,
                                    ),
                                  )
                                }
                                placeholder="Subtítulo exibido ao cliente"
                                className="h-11 min-h-11 rounded-xl text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-xs font-semibold">Rótulo do Botão</Label>
                              <Input
                                value={String(sec.config?.ctaLabel || "")}
                                onChange={(e) =>
                                  setSections((prev) =>
                                    prev.map((s) =>
                                      s.id === sec.id
                                        ? {
                                            ...s,
                                            config: {
                                              ...(s.config || {}),
                                              ctaLabel: e.target.value || undefined,
                                            },
                                          }
                                        : s,
                                    ),
                                  )
                                }
                                placeholder={
                                  sec.section_type === "custom_domain_cta"
                                    ? "Acessar Minha Área"
                                    : "Acessar Viagens Corporativas"
                                }
                                className="h-11 min-h-11 rounded-xl text-xs"
                              />
                            </div>
                            {sec.section_type === "corporate_travel_cta" && (
                              <div className="space-y-1">
                                <Label className="text-xs font-semibold">
                                  Link Externo Corporativo (opcional)
                                </Label>
                                <Input
                                  value={String(sec.config?.ctaUrl || "")}
                                  onChange={(e) =>
                                    setSections((prev) =>
                                      prev.map((s) =>
                                        s.id === sec.id
                                          ? {
                                              ...s,
                                              config: {
                                                ...(s.config || {}),
                                                ctaUrl: e.target.value || undefined,
                                              },
                                            }
                                          : s,
                                      ),
                                    )
                                  }
                                  placeholder="https://portal.suaempresa.com.br"
                                  className="h-11 min-h-11 rounded-xl text-xs"
                                />
                              </div>
                            )}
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
                <div className="space-y-1 min-w-0">
                  <h2 className="text-sm font-semibold text-foreground">Abas</h2>
                  <p className="text-xs text-muted-foreground">
                    {
                      navigationTabs.filter(
                        (t) => t.enabled !== false && t.show_in_bottom_nav !== false,
                      ).length
                    }
                    /5 na barra inferior
                  </p>
                </div>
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
                    className="p-3 rounded-xl border border-border bg-background space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs font-semibold text-foreground cursor-pointer min-w-0">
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
                        {tab.id !== "home" && (
                          <Button
                            type="button"
                            variant="ghost"
                            aria-label={`Remover aba ${tab.label}`}
                            onClick={() => {
                              setNavigationTabs((prev) => prev.filter((t) => t.id !== tab.id));
                              setSections((prev) =>
                                prev.map((s) =>
                                  s.tab_id === tab.id ? { ...s, tab_id: "home" } : s,
                                ),
                              );
                              if (activePreviewTabId === tab.id) {
                                setActivePreviewTabId("home");
                              }
                            }}
                            className="size-11 min-h-11 min-w-11 p-0 text-destructive hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        )}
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

                    {(tab.kind === "external_url" || tab.kind === "custom_section") && (
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">
                          {tab.kind === "external_url"
                            ? "URL de Destino"
                            : "URL de Redirecionamento (opcional)"}
                        </Label>
                        <Input
                          value={tab.target_url || ""}
                          onChange={(e) =>
                            setNavigationTabs((prev) =>
                              prev.map((t) =>
                                t.id === tab.id
                                  ? { ...t, target_url: e.target.value || null }
                                  : t,
                              ),
                            )
                          }
                          placeholder={
                            tab.kind === "external_url"
                              ? "https://seusite.com.br ou #secao"
                              : "Deixe vazio para usar seções da aba"
                          }
                          className="h-11 min-h-11 rounded-xl text-xs"
                        />
                      </div>
                    )}

                    {tab.kind === "catalog" && (
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Categoria Padrão</Label>
                        <Select
                          value={tab.target_category_id || "__all__"}
                          onValueChange={(val) =>
                            setNavigationTabs((prev) =>
                              prev.map((t) =>
                                t.id === tab.id
                                  ? {
                                      ...t,
                                      target_category_id: val === "__all__" ? null : val,
                                    }
                                  : t,
                              ),
                            )
                          }
                        >
                          <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs">
                            <SelectValue placeholder="Todo o catálogo" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__all__">Todo o catálogo</SelectItem>
                            {(setup?.categories || []).map((cat: any) => (
                              <SelectItem key={cat.id} value={cat.id}>
                                {cat.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    {tab.kind === "forms" && (
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Formulário Padrão</Label>
                        <Select
                          value={tab.target_form_id || "__all__"}
                          onValueChange={(val) =>
                            setNavigationTabs((prev) =>
                              prev.map((t) =>
                                t.id === tab.id
                                  ? {
                                      ...t,
                                      target_form_id: val === "__all__" ? null : val,
                                    }
                                  : t,
                              ),
                            )
                          }
                        >
                          <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs">
                            <SelectValue placeholder="Todos os formulários" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__all__">Todos os formulários</SelectItem>
                            {(setup?.forms || []).map((form: any) => (
                              <SelectItem key={form.id} value={form.id}>
                                {form.title}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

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
                  <Link to="/workspace/catalogo/produtos">Catálogo</Link>
                </Button>
                <Button
                  asChild
                  variant="ghost"
                  className="h-11 min-h-11 px-3 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Link to="/workspace/eventos">Eventos</Link>
                </Button>
                <Button
                  asChild
                  variant="ghost"
                  className="h-11 min-h-11 px-3 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Link to="/workspace/marketing/brand-kit">Brand Kit</Link>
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
          </div>
        </aside>

        {/* 3. Palco Central/Direito Persistente: BrandedAppDeviceStage SEMPRE visível em 100% das abas */}
        <section
          aria-label="Palco de prévia do aplicativo"
          className={cn(
            "waesy-app-studio-stage bg-muted/25",
            mobilePane === "editor" && "hidden lg:flex",
          )}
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
