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
  Home,
  PanelLeftClose,
  Smartphone,
  SlidersHorizontal,
  Store,
  Undo2,
  Redo2,
  Share2,
  QrCode,
  GripVertical,
} from "lucide-react";
import { toast } from "sonner";
import { notifyOnboardingProgressUpdated } from "@/lib/onboarding-sync";
import { EmptyState, ErrorState } from "@/components/state/states";
import {
  BrandedAppDeviceStage,
  type StageSectionQuickAction,
} from "@/components/branded-app/branded-app-device-stage";
import { getVerticalPresetById, type BrandedAppVerticalPresetId } from "@/components/branded-app/studio/template-live-token-preview";
import { BrandedAppTelemetryPanel } from "@/components/branded-app/studio/branded-app-telemetry-panel";
import { BrandedAppIdentityDomainPanel } from "@/components/branded-app/studio/branded-app-identity-domain-panel";
import { BrandedAppMediaLibraryPanel } from "@/components/branded-app/studio/branded-app-media-library-panel";
import { BrandedAppSeoPanel } from "@/components/branded-app/studio/branded-app-seo-panel";
import { BrandedAppCmsThemeSection } from "@/components/branded-app/studio/branded-app-cms-theme-section";
import { BrandedAppSectionPicker } from "@/components/branded-app/studio/branded-app-section-picker";
import {
  BrandedAppTemplateGallery,
  type TemplateApplyMode,
} from "@/components/branded-app/studio/branded-app-template-gallery";
import { BrandedAppSectionInspector } from "@/components/branded-app/studio/branded-app-section-inspector";
import { BrandedAppChromeInspector } from "@/components/branded-app/studio/branded-app-chrome-inspector";
import {
  BrandedAppAiPanel,
  type BrandedAppAiApplyScopes,
} from "@/components/branded-app/studio/BrandedAppAiPanel";
import { BrandedAppStudioRail } from "@/components/branded-app/studio/BrandedAppStudioRail";
import { QuickStoreEditorDialog } from "@/components/workspace/quick-store-editor-dialog";
import {
  AppThemeConfigSchema,
  validateAppDocumentIntegrity,
  type AppSurfaceStyle,
  type AppThemeConfig,
} from "@/features/branded-app/model/app-document.schema";
import { hydrateAppDocumentFromLegacy } from "@/features/branded-app/model/app-document.adapter";
import {
  createNativeAppSection,
  getAllBrandedAppSections,
  getBrandedAppSectionMeta,
} from "@/lib/branded-app-sections-registry";
import {
  materializeTemplateSectionsForApp,
  resolveBaseTemplateIdForTemplate,
  resolveRecommendedTemplateForNiche,
} from "@/lib/branded-app-templates-library";
import type { GeneratedBrandedAppBlueprintDTO } from "@/services/branded-app/app-ai-architect.functions";
import { generateQrCodeDataUri } from "@/lib/qr-code";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
import { PwaLegalDisclaimer } from "@/components/pwa/PwaLegalDisclaimer";
import {
  getWorkspaceBrandedAppSetupFn,
  saveBrandedAppConfigAndSectionsFn,
} from "@/services/branded-app.functions";
import { getPwaTelemetryMetrics } from "@/services/pwa.functions";
import {
  APP_BOTTOM_NAV_STYLE_OPTIONS,
  APP_HEADER_STYLE_OPTIONS,
  CURATED_APP_PALETTES,
  WIX_VISUAL_THEMES,
  applyTourismOtaToggleState,
  isTourismOtaEnabled,
  resolveVisualThemeSelection,
  type BrandedAppThemeChoiceId,
  type CuratedPaletteThemeId,
  type WixVisualThemeId,
} from "@/lib/branded-app-studio-themes";
import {
  buildDefaultSectionsForTemplate,
  buildDefaultTabsForTemplate,
} from "@/lib/branded-app-defaults";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { cn } from "@/lib/utils";
import {
  APP_BOTTOM_NAV_STYLE_LIST,
  type AppBottomNavStyle,
  type AppEntryAnimation,
  AppHeaderStyle,
  AppNavTabConfig,
  AppNavTabKind,
  AppSectionLayoutMode,
  AppSectionSourceType,
  BrandedAppChromeOverrides,
  BrandedAppNicheFeatures,
  BrandedAppReusableVitrineTemplateDTO,
  BrandedAppRuntimeBundleDTO,
  BrandedAppSectionDTO,
  BrandedAppSectionType,
  BrandedAppSelectedTarget,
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
  magazine: "Revista Digital",
  field_rep: "Representante / Vendas",
  omni_match: "OmniMatch / Tinder",
  about: "Sobre & Contato",
  custom_section: "Seção Extra",
  external_url: "Link Externo",
};

const SECTION_TYPE_OPTIONS: Array<{ value: BrandedAppSectionType; label: string }> =
  getAllBrandedAppSections().map((s) => ({ value: s.id, label: s.label }));

const LAYOUT_MODE_OPTIONS: Array<{ value: AppSectionLayoutMode; label: string }> = [
  { value: "carousel", label: "Carrossel Horizontal" },
  { value: "grid", label: "Grade (Grid)" },
  { value: "list", label: "Lista Compacta" },
  { value: "bento", label: "Mosaico Destaque (Bento)" },
  { value: "dock", label: "Dock de Atalhos" },
  { value: "infinite", label: "Scroll Infinito" },
];

function resolveDefaultSourceForSectionType(
  sectionType: BrandedAppSectionType,
  fallback: AppSectionSourceType,
): AppSectionSourceType {
  return getBrandedAppSectionMeta(sectionType)?.defaultSourceType || fallback;
}

type WixStudioToolId = "design" | "sections" | "tabs" | "media" | "seo" | "ai" | "domain";
type DomainSubTabId = "identity" | "telemetry" | "governance";

interface StudioHistorySnapshot {
  sections: BrandedAppSectionDTO[];
  navigationTabs: AppNavTabConfig[];
  templateId: BrandedAppTemplateId;
  themeId: BrandedAppThemeChoiceId;
  themeColor: string;
  backgroundColor: string;
  textColor: string;
  themeHeadingFont: string;
  themeBodyFont: string;
  themeBorderRadius: string;
  themeSurfaceStyle: AppSurfaceStyle;
  globalButtons: AppThemeConfig["buttons"];
  headerStyle: AppHeaderStyle;
  bottomNavStyle: AppBottomNavStyle;
  chromeOverrides: BrandedAppChromeOverrides;
}

export interface BrandedAppWorkspaceEditorProps {
  initialTab?:
    | "template"
    | "sections"
    | "media"
    | "seo"
    | "ai"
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
  if (initialTab === "media") return { tool: "media", domainSub: "identity" };
  if (initialTab === "seo") return { tool: "seo", domainSub: "identity" };
  if (initialTab === "ai") return { tool: "ai", domainSub: "identity" };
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
  const [mobilePane, setMobilePane] = useState<"editor" | "preview" | "inspector">("editor");
  const [previewMode, setPreviewMode] = useState<"app" | "splash">("app");
  const [previewDevice, setPreviewDevice] = useState<"mobile" | "desktop">("mobile");
  const [activePreviewTabId, setActivePreviewTabId] = useState<string | undefined>(undefined);
  const [sectionTabFilter, setSectionTabFilter] = useState<string>("all");
  const [syncBrandKit, setSyncBrandKit] = useState(false);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [selectedTarget, setSelectedTarget] = useState<BrandedAppSelectedTarget>(null);
  const [showSectionPicker, setShowSectionPicker] = useState(false);
  const [insertAfterSectionId, setInsertAfterSectionId] = useState<string | null>(null);
  const [draggingSectionId, setDraggingSectionId] = useState<string | null>(null);
  const [dragOverSectionId, setDragOverSectionId] = useState<string | null>(null);
  const [appliedStudioTemplateId, setAppliedStudioTemplateId] = useState<string | null>(null);
  const [historyPast, setHistoryPast] = useState<StudioHistorySnapshot[]>([]);
  const [historyFuture, setHistoryFuture] = useState<StudioHistorySnapshot[]>([]);
  const [quickStoreDialogOpen, setQuickStoreDialogOpen] = useState(false);
  const [verticalPresetId, setVerticalPresetId] = useState<BrandedAppVerticalPresetId>("standard_catalog");
  const [themeId, setThemeId] = useState<BrandedAppThemeChoiceId>("classic");
  const [themeHeadingFont, setThemeHeadingFont] = useState<string>("");
  const [themeBodyFont, setThemeBodyFont] = useState<string>("");
  const [themeBorderRadius, setThemeBorderRadius] = useState<string>("0.75rem");
  const [themeSurfaceStyle, setThemeSurfaceStyle] = useState<AppSurfaceStyle>("clean");
  const [globalButtons, setGlobalButtons] = useState<AppThemeConfig["buttons"]>(
    () => AppThemeConfigSchema.parse({}).buttons,
  );
  const [headerStyle, setHeaderStyle] = useState<AppHeaderStyle>("discovery_greeting");
  const [bottomNavStyle, setBottomNavStyle] = useState<AppBottomNavStyle>("floating_pill");
  const [chromeOverrides, setChromeOverrides] = useState<BrandedAppChromeOverrides>({});
  const [pendingDeleteTabId, setPendingDeleteTabId] = useState<string | null>(null);
  const [faviconUrl, setFaviconUrl] = useState<string>("");
  const [textColor, setTextColor] = useState<string>(TOKEN_HEX.neutral900);
  const [savedFingerprint, setSavedFingerprint] = useState<string>("");
  const [saveConflictMessage, setSaveConflictMessage] = useState<string | null>(null);
  const [localDraftSavedAt, setLocalDraftSavedAt] = useState<string | null>(null);
  const [restorableDraft, setRestorableDraft] = useState<{
    savedAt: string;
    appName?: string;
    shortName?: string;
    description?: string;
    templateId?: BrandedAppTemplateId;
    verticalPresetId?: BrandedAppVerticalPresetId | null;
    themeId?: BrandedAppThemeChoiceId;
    sections: BrandedAppSectionDTO[];
    navigationTabs: AppNavTabConfig[];
    themeColor?: string;
    backgroundColor?: string;
    textColor?: string;
    themeHeadingFont?: string;
    themeBodyFont?: string;
    themeBorderRadius?: string;
    themeSurfaceStyle?: AppSurfaceStyle;
    globalButtons?: AppThemeConfig["buttons"];
    headerStyle?: AppHeaderStyle;
    bottomNavStyle?: AppBottomNavStyle;
    chromeOverrides?: BrandedAppChromeOverrides;
    faviconUrl?: string;
    customDomain?: string;
    nicheFeatures?: BrandedAppNicheFeatures;
  } | null>(null);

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
  const [appName, setAppName] = useState("Meu App");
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
    const hydratedBorderRadius =
      (savedSettings.themeBorderRadius as string) || "0.75rem";
    const rawSurfaceStyle = String(savedSettings.themeSurfaceStyle || "clean");
    const hydratedSurfaceStyle: AppSurfaceStyle =
      rawSurfaceStyle === "flat" ||
      rawSurfaceStyle === "clean" ||
      rawSurfaceStyle === "outlined" ||
      rawSurfaceStyle === "elevated" ||
      rawSurfaceStyle === "editorial" ||
      rawSurfaceStyle === "dark_luxury"
        ? rawSurfaceStyle
        : "clean";
    const rawHeaderStyle = String(savedSettings.headerStyle || "discovery_greeting");
    const hydratedHeaderStyle: AppHeaderStyle =
      rawHeaderStyle === "superapp" ||
      rawHeaderStyle === "editorial" ||
      rawHeaderStyle === "classic" ||
      rawHeaderStyle === "immersive" ||
      rawHeaderStyle === "discovery_greeting" ||
      rawHeaderStyle === "cover_profile" ||
      rawHeaderStyle === "immersive_bleed" ||
      rawHeaderStyle === "editorial_typo" ||
      rawHeaderStyle === "compact" ||
      rawHeaderStyle === "minimal_detail"
        ? rawHeaderStyle
        : "discovery_greeting";
    const hydratedGlobalButtons =
      savedSettings.globalButtons && typeof savedSettings.globalButtons === "object"
        ? AppThemeConfigSchema.parse({ buttons: savedSettings.globalButtons }).buttons
        : AppThemeConfigSchema.parse({}).buttons;
    setGlobalButtons(hydratedGlobalButtons);
    const hydratedChromeOverrides: BrandedAppChromeOverrides =
      savedSettings.chromeOverrides && typeof savedSettings.chromeOverrides === "object"
        ? (savedSettings.chromeOverrides as BrandedAppChromeOverrides)
        : {};
    const rawBottomNavStyle = String(savedSettings.bottomNavStyle || "floating_pill");
    const hydratedBottomNavStyle: AppBottomNavStyle = (
      APP_BOTTOM_NAV_STYLE_LIST as readonly string[]
    ).includes(rawBottomNavStyle)
      ? (rawBottomNavStyle as AppBottomNavStyle)
      : "floating_pill";
    const hydratedFaviconUrl =
      typeof savedSettings.faviconUrl === "string" ? savedSettings.faviconUrl : "";
    const hydratedVerticalPreset = getVerticalPresetById(
      (savedSettings.verticalPresetId as string) || appConfig.template_id,
    ).id;

    const hydratedLegalAccepted = savedSettings.legalAccepted !== false;

    setAppName(appConfig.app_name || store?.name || "Meu App");
    setShortName(appConfig.short_name || (store?.name || "App").slice(0, 16));
    setDescription(appConfig.description || "");
    setTemplateId(appConfig.template_id);
    setVerticalPresetId(hydratedVerticalPreset);
    setIsAppEnabled(appConfig.is_app_enabled);
    setPublishToMarketplace(store?.waesy_marketplace_enabled !== false);
    setThemeColor(hydratedThemeColor);
    setBackgroundColor(hydratedBgColor);
    setTextColor(hydratedTextColor);
    setThemeId(hydratedThemeId);
    setThemeHeadingFont(hydratedHeadingFont);
    setThemeBodyFont(hydratedBodyFont);
    setThemeBorderRadius(hydratedBorderRadius);
    setThemeSurfaceStyle(hydratedSurfaceStyle);
    setHeaderStyle(hydratedHeaderStyle);
    setBottomNavStyle(hydratedBottomNavStyle);
    setChromeOverrides(hydratedChromeOverrides);
    setFaviconUrl(hydratedFaviconUrl);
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
        verticalPresetId: hydratedVerticalPreset,
        isAppEnabled: appConfig.is_app_enabled,
        publishToMarketplace: store?.waesy_marketplace_enabled !== false,
        themeId: hydratedThemeId,
        themeColor: hydratedThemeColor,
        backgroundColor: hydratedBgColor,
        textColor: hydratedTextColor,
        themeHeadingFont: hydratedHeadingFont,
        themeBodyFont: hydratedBodyFont,
        themeBorderRadius: hydratedBorderRadius,
        themeSurfaceStyle: hydratedSurfaceStyle,
        globalButtons: hydratedGlobalButtons,
        headerStyle: hydratedHeaderStyle,
        bottomNavStyle: hydratedBottomNavStyle,
        chromeOverrides: hydratedChromeOverrides,
        faviconUrl: hydratedFaviconUrl,
        logoSquareUrl: appConfig.logo_square_url || store?.logo_url || null,
        coverUrl: appConfig.cover_url || store?.banner_url || null,
        entryAnimation: appConfig.entry_animation || "pulse",
        displayMode: appConfig.display_mode || "standalone",
        customDomain: appConfig.custom_domain || store?.custom_domain || "",
        customDomainStatus: appConfig.custom_domain_status || "pending_dns",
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
        verticalPresetId,
        isAppEnabled,
        publishToMarketplace,
        themeId,
        themeColor,
        backgroundColor,
        textColor,
        themeHeadingFont,
        themeBodyFont,
        themeBorderRadius,
        themeSurfaceStyle,
        globalButtons,
        headerStyle,
        bottomNavStyle,
        chromeOverrides,
        faviconUrl,
        logoSquareUrl,
        coverUrl,
        entryAnimation,
        displayMode,
        customDomain,
        customDomainStatus,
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
      verticalPresetId,
      isAppEnabled,
      publishToMarketplace,
      themeId,
      themeColor,
      backgroundColor,
      textColor,
      themeHeadingFont,
      themeBodyFont,
      themeBorderRadius,
      themeSurfaceStyle,
      globalButtons,
      headerStyle,
      bottomNavStyle,
      chromeOverrides,
      faviconUrl,
      logoSquareUrl,
      coverUrl,
      entryAnimation,
      displayMode,
      customDomain,
      customDomainStatus,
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
  const draftStorageKey = setup?.store?.id ? `waesy:studio-draft:v1:${setup.store.id}` : null;

  // Detecta rascunho local pendente (isolado por tenant) após hidratação inicial
  useEffect(() => {
    if (typeof window === "undefined" || !draftStorageKey || !savedFingerprint) return;
    try {
      const raw = window.localStorage.getItem(draftStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        parsed.baseFingerprint === savedFingerprint &&
        Array.isArray(parsed.sections) &&
        Array.isArray(parsed.navigationTabs) &&
        typeof parsed.savedAt === "string"
      ) {
        setRestorableDraft(parsed);
      }
    } catch {
      // Ignora storage corrompido
    }
  }, [draftStorageKey, savedFingerprint]);

  // Autosave de rascunho local coalescido (800ms debounce — zero escrita por tecla, nunca publica sem clique)
  useEffect(() => {
    if (typeof window === "undefined" || !draftStorageKey || !savedFingerprint) return;
    if (!hasUnsavedChanges) {
      setLocalDraftSavedAt(null);
      return;
    }
    const timer = window.setTimeout(() => {
      try {
        const savedAt = new Date().toISOString();
        window.localStorage.setItem(
          draftStorageKey,
          JSON.stringify({
            baseFingerprint: savedFingerprint,
            savedAt,
            appName,
            shortName,
            description,
            templateId,
            verticalPresetId,
            themeId,
            sections,
            navigationTabs,
            themeColor,
            backgroundColor,
            textColor,
            themeHeadingFont,
            themeBodyFont,
            themeBorderRadius,
            themeSurfaceStyle,
            globalButtons,
            headerStyle,
            bottomNavStyle,
            chromeOverrides,
            faviconUrl,
            customDomain,
            nicheFeatures,
          }),
        );
        setLocalDraftSavedAt(savedAt);
        setRestorableDraft(null);
      } catch {
        // Ignora cota de localStorage
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [
    draftStorageKey,
    savedFingerprint,
    hasUnsavedChanges,
    currentFingerprint,
    appName,
    shortName,
    description,
    templateId,
    verticalPresetId,
    themeId,
    sections,
    navigationTabs,
    themeColor,
    backgroundColor,
    textColor,
    themeHeadingFont,
    themeBodyFont,
    themeBorderRadius,
    themeSurfaceStyle,
    globalButtons,
    headerStyle,
    bottomNavStyle,
    chromeOverrides,
    faviconUrl,
    customDomain,
    nicheFeatures,
  ]);

  const { mutate: saveAll, isPending: isSaving } = useMutation({
    mutationFn: saveBrandedAppConfigAndSectionsFn,
    onSuccess: (res) => {
      if (pendingSavedFingerprintRef.current) {
        setSavedFingerprint(pendingSavedFingerprintRef.current);
        pendingSavedFingerprintRef.current = null;
      }
      if (typeof window !== "undefined" && draftStorageKey) {
        try {
          window.localStorage.removeItem(draftStorageKey);
        } catch {
          // Ignora erro de storage
        }
      }
      setLocalDraftSavedAt(null);
      setRestorableDraft(null);
      setSaveConflictMessage(null);
      toast.success(
        `App publicado e sincronizado (versão ${res.cacheVersion})! Os clientes recebem as mudanças automaticamente.`,
      );
      queryClient.invalidateQueries({ queryKey: ["workspace-branded-app-setup"] });
      void notifyOnboardingProgressUpdated(setup?.store?.id);
      if (setup?.store?.slug) {
        queryClient.invalidateQueries({ queryKey: ["branded-app", setup.store.slug] });
      }
    },
    onError: (err: unknown) => {
      pendingSavedFingerprintRef.current = null;
      const message = err instanceof Error ? err.message : "Erro ao salvar configurações do App.";
      if (/conflito de revisão/i.test(message)) {
        setSaveConflictMessage(message);
      }
      toast.error(message);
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
        expectedCacheVersion:
          typeof setup?.appConfig?.cache_version === "number"
            ? setup.appConfig.cache_version
            : undefined,
        settings: {
          ...(setup?.appConfig?.settings || {}),
          themeId,
          verticalPresetId,
          textColor,
          themeHeadingFont,
          themeBodyFont,
          themeBorderRadius,
          themeSurfaceStyle,
          globalButtons,
          headerStyle,
          bottomNavStyle,
          chromeOverrides,
          faviconUrl: faviconUrl.trim() || null,
          appDocumentV2: (() => {
            if (!setup?.store?.id) return undefined;
            const doc = hydrateAppDocumentFromLegacy({
              storeId: setup.store.id,
              storeName: setup.store.name,
              appConfig: {
                ...setup.appConfig,
                app_name: appName.trim() || "Meu App",
                short_name: shortName.trim() || "App",
                template_id: templateId,
                theme_color: themeColor,
                background_color: backgroundColor,
                navigation_tabs: navigationTabs,
                settings: {
                  ...(setup.appConfig.settings || {}),
                  themeId,
                  textColor,
                  themeHeadingFont,
                  themeBodyFont,
                  themeBorderRadius,
                  themeSurfaceStyle,
                  globalButtons,
                  headerStyle,
                  bottomNavStyle,
                },
              },
              sections,
            });
            return validateAppDocumentIntegrity(doc).valid ? doc : undefined;
          })(),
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

  const captureHistorySnapshot = (): StudioHistorySnapshot => ({
    sections: structuredClone(sections),
    navigationTabs: structuredClone(navigationTabs),
    templateId,
    themeId,
    themeColor,
    backgroundColor,
    textColor,
    themeHeadingFont,
    themeBodyFont,
    themeBorderRadius,
    themeSurfaceStyle,
    globalButtons: structuredClone(globalButtons),
    headerStyle,
    bottomNavStyle,
    chromeOverrides: structuredClone(chromeOverrides),
  });

  const applyHistorySnapshot = (snap: StudioHistorySnapshot) => {
    setSections(snap.sections);
    setNavigationTabs(snap.navigationTabs);
    setTemplateId(snap.templateId);
    setThemeId(snap.themeId);
    setThemeColor(snap.themeColor);
    setBackgroundColor(snap.backgroundColor);
    setTextColor(snap.textColor);
    setThemeHeadingFont(snap.themeHeadingFont);
    setThemeBodyFont(snap.themeBodyFont);
    setThemeBorderRadius(snap.themeBorderRadius);
    setThemeSurfaceStyle(snap.themeSurfaceStyle);
    setGlobalButtons(snap.globalButtons);
    setHeaderStyle(snap.headerStyle);
    setBottomNavStyle(snap.bottomNavStyle);
    setChromeOverrides(snap.chromeOverrides);
  };

  const pushHistorySnapshot = () => {
    setHistoryPast((prev) => [...prev.slice(-29), captureHistorySnapshot()]);
    setHistoryFuture([]);
  };

  const handleUndo = () => {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryFuture((fut) => [captureHistorySnapshot(), ...fut.slice(0, 29)]);
    setHistoryPast((prev) => prev.slice(0, -1));
    applyHistorySnapshot(previous);
    toast.info("Alteração desfeita.");
  };

  const handleRedo = () => {
    if (historyFuture.length === 0) return;
    const [next, ...rest] = historyFuture;
    setHistoryPast((prev) => [...prev.slice(-29), captureHistorySnapshot()]);
    setHistoryFuture(rest);
    applyHistorySnapshot(next);
    toast.info("Alteração refeita.");
  };

  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditableField =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!isSaving) handleSaveRef.current();
        return;
      }
      if (!isEditableField && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if (!isEditableField && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (!isEditableField && e.key === "Escape" && (selectedSectionId || selectedTarget)) {
        e.preventDefault();
        setSelectedSectionId(null);
        setSelectedTarget(null);
        return;
      }
      if (!isEditableField && (e.key === "Delete" || e.key === "Backspace") && selectedSectionId) {
        e.preventDefault();
        const deletedId = selectedSectionId;
        pushHistorySnapshot();
        setSections((prev) =>
          prev.filter((s) => s.id !== deletedId).map((s, idx) => ({ ...s, section_order: idx })),
        );
        setSelectedSectionId(null);
        setSelectedTarget(null);
        toast.info("Seção removida. Pressione Ctrl+Z para desfazer.");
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
  }, [hasUnsavedChanges, isSaving, currentFingerprint, historyPast, historyFuture, sections, navigationTabs, selectedSectionId, selectedTarget]);

  const handleIconBundleUploaded = (urls: AppIconBundleUrls) => {
    setLogoSquareUrl(urls.logoSquareUrl);
    setIcon192Url(urls.icon192Url);
    setIcon512Url(urls.icon512Url);
    setMaskableIcon512Url(urls.maskable512Url);
    toast.success("Logo proporcionalizada nos tamanhos 192px, 512px e Maskable!");
  };

  const handleApplyNativeTemplate = (
    tpl: BrandedAppReusableVitrineTemplateDTO,
    mode: TemplateApplyMode,
  ) => {
    if (!setup?.store?.id) return;
    const targetTabId =
      (sectionTabFilter !== "all" ? sectionTabFilter : activePreviewTabId) || "home";
    const materialized = materializeTemplateSectionsForApp(tpl, {
      storeId: setup.store.id,
      tabId: targetTabId,
      startingOrder: mode === "replace_tab" ? 0 : sections.length,
    });
    if (materialized.length === 0) {
      toast.error("Este template não possui seções configuradas.");
      return;
    }
    pushHistorySnapshot();

    if (mode === "replace_tab" && targetTabId === "home") {
      const nextBaseTemplate = resolveBaseTemplateIdForTemplate(tpl);
      setTemplateId(nextBaseTemplate);
      setNavigationTabs(buildDefaultTabsForTemplate(nextBaseTemplate, nicheFeatures));
    }

    if (tpl.headerStyle) setHeaderStyle(tpl.headerStyle);
    if (tpl.bottomNavStyle) setBottomNavStyle(tpl.bottomNavStyle);

    setSections((prev) => {
      if (mode === "replace_tab") {
        const otherTabSections = prev.filter((s) => (s.tab_id || "home") !== targetTabId);
        return [...otherTabSections, ...materialized].map((s, idx) => ({
          ...s,
          section_order: idx,
        }));
      }
      return [...prev, ...materialized].map((s, idx) => ({
        ...s,
        section_order: idx,
      }));
    });
    if (tpl.theme) {
      if (tpl.theme.primaryColor) setThemeColor(tpl.theme.primaryColor);
      if (tpl.theme.backgroundColor) setBackgroundColor(tpl.theme.backgroundColor);
      if (tpl.theme.textColor) setTextColor(tpl.theme.textColor);
      if (tpl.theme.headingFont || tpl.theme.fontFamily) {
        setThemeHeadingFont(tpl.theme.headingFont || tpl.theme.fontFamily || "");
      }
      if (tpl.theme.bodyFont || tpl.theme.fontFamily) {
        setThemeBodyFont(tpl.theme.bodyFont || tpl.theme.fontFamily || "");
      }
      if (tpl.theme.borderRadius) setThemeBorderRadius(tpl.theme.borderRadius);
      if (tpl.theme.surfaceStyle) setThemeSurfaceStyle(tpl.theme.surfaceStyle);
      setThemeId("custom");
    }
    setAppliedStudioTemplateId(tpl.id);
    setSelectedSectionId(materialized[0].id);
    setSelectedTarget({ kind: "section", id: materialized[0].id });
    setActiveTool("sections");
    setActivePreviewTabId(targetTabId);
    setPreviewMode("app");
    toast.success(
      `Modelo "${tpl.title}" aplicado com ${materialized.length} seções. Clique em Salvar para publicar.`,
    );
  };

  const handleApplyAiBlueprint = (
    blueprint: GeneratedBrandedAppBlueprintDTO,
    scopes: BrandedAppAiApplyScopes = { theme: true, chrome: true, sections: true },
  ) => {
    if (!setup?.store?.id) return;
    const targetTabId =
      (sectionTabFilter !== "all" ? sectionTabFilter : activePreviewTabId) || "home";
    pushHistorySnapshot();

    const materialized: BrandedAppSectionDTO[] = blueprint.sections.map((bp, idx) =>
      createNativeAppSection(bp.section_type, {
        storeId: setup.store.id,
        tabId: targetTabId,
        sectionOrder: idx,
        title: bp.title,
        configOverride: {
          ...(bp.subtitle ? { subtitle: bp.subtitle } : {}),
          ...(bp.badge ? { badge: bp.badge } : {}),
          ...(bp.ctaLabel ? { ctaLabel: bp.ctaLabel } : {}),
          ...(bp.cards && bp.cards.length > 0 ? { cards: bp.cards } : {}),
        },
      }),
    );

    if (scopes.chrome) {
      setTemplateId(blueprint.baseTemplateId);
      setHeaderStyle(blueprint.headerStyle);
      setBottomNavStyle(blueprint.bottomNavStyle);
      if (targetTabId === "home") {
        setNavigationTabs(buildDefaultTabsForTemplate(blueprint.baseTemplateId, nicheFeatures));
      }
    }
    if (scopes.theme) {
      setThemeColor(blueprint.theme.primaryColor);
      setBackgroundColor(blueprint.theme.backgroundColor);
      setTextColor(blueprint.theme.textColor);
      setThemeHeadingFont(blueprint.theme.headingFont);
      setThemeBodyFont(blueprint.theme.bodyFont);
      setThemeBorderRadius(blueprint.theme.borderRadius);
      setThemeSurfaceStyle(blueprint.theme.surfaceStyle);
      setThemeId("custom");
    }

    if (scopes.sections) {
      setSections((prev) => {
        const otherTabSections = prev.filter((s) => (s.tab_id || "home") !== targetTabId);
        return [...otherTabSections, ...materialized].map((s, idx) => ({
          ...s,
          section_order: idx,
        }));
      });
      if (materialized[0]) {
        setSelectedSectionId(materialized[0].id);
        setSelectedTarget({ kind: "section", id: materialized[0].id });
      }
      setActiveTool("sections");
    }
    setActivePreviewTabId(targetTabId);
    setPreviewMode("app");
    toast.success("Arquitetura gerada aplicada ao rascunho! Use Ctrl+Z para desfazer se desejar.");
  };

  const handleInsertNativeSectionType = (type: BrandedAppSectionType) => {
    if (!setup?.store?.id) return;
    const targetTabId =
      (sectionTabFilter !== "all" ? sectionTabFilter : activePreviewTabId) || "home";
    const newSec = createNativeAppSection(type, {
      storeId: setup.store.id,
      tabId: targetTabId,
      sectionOrder: sections.length,
    });
    pushHistorySnapshot();
    setSections((prev) => {
      if (insertAfterSectionId) {
        const afterIdx = prev.findIndex((s) => s.id === insertAfterSectionId);
        if (afterIdx >= 0) {
          const copy = [...prev];
          copy.splice(afterIdx + 1, 0, newSec);
          return copy.map((s, i) => ({ ...s, section_order: i }));
        }
      }
      return [...prev, { ...newSec, section_order: prev.length }];
    });
    setInsertAfterSectionId(null);
    setSelectedSectionId(newSec.id);
    setSelectedTarget({ kind: "section", id: newSec.id });
    setShowSectionPicker(false);
    setActiveTool("sections");
    setActivePreviewTabId(targetTabId);
    setPreviewMode("app");
    setMobilePane("inspector");
    toast.success(`Seção "${newSec.title}" adicionada ao App.`);
    setTimeout(() => {
      sectionCardRefs.current[newSec.id]?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }, 60);
  };

  const handleStageTargetSelected = (target: BrandedAppSelectedTarget) => {
    setSelectedTarget(target);
    if (!target) {
      setSelectedSectionId(null);
      return;
    }
    if (target.kind === "header" || target.kind === "bottom_nav") {
      setSelectedSectionId(null);
      setMobilePane("inspector");
      return;
    }
    handlePreviewSectionSelected(target.id);
  };

  const handleStageSectionQuickAction = (
    secId: string,
    action: StageSectionQuickAction,
  ) => {
    if (action === "apply_recommended_template") {
      const recommended = resolveRecommendedTemplateForNiche(
        `${setup?.store?.primary_niche_id || ""} ${setup?.store?.category || ""} ${templateId}`,
      );
      handleApplyNativeTemplate(recommended, "replace_tab");
      return;
    }
    if (action === "open_section_picker") {
      setInsertAfterSectionId(null);
      setActiveTool("sections");
      setDrawerCollapsed(false);
      setShowSectionPicker(true);
      setMobilePane("editor");
      return;
    }
    if (action === "insert_after") {
      setInsertAfterSectionId(secId);
      setActiveTool("sections");
      setDrawerCollapsed(false);
      setShowSectionPicker(true);
      setMobilePane("editor");
      return;
    }

    const idx = sections.findIndex((s) => s.id === secId);
    if (idx < 0) return;
    if (action === "move_up") {
      moveSection(idx, -1);
      return;
    }
    if (action === "move_down") {
      moveSection(idx, 1);
      return;
    }
    if (action === "duplicate") {
      handleDuplicateSection(secId);
      return;
    }
    if (action === "toggle_active") {
      pushHistorySnapshot();
      setSections((prev) =>
        prev.map((s) => (s.id === secId ? { ...s, is_active: !s.is_active } : s)),
      );
      return;
    }
    if (action === "delete") {
      pushHistorySnapshot();
      setSections((prev) =>
        prev.filter((s) => s.id !== secId).map((s, idx) => ({ ...s, section_order: idx })),
      );
      if (selectedSectionId === secId) {
        setSelectedSectionId(null);
        setSelectedTarget(null);
      }
      toast.success("Seção removida.");
    }
  };

  const handleReorderSectionByDrag = (sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const fromIdx = sections.findIndex((s) => s.id === sourceId);
    const toIdx = sections.findIndex((s) => s.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    pushHistorySnapshot();
    setSections((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy.map((s, idx) => ({ ...s, section_order: idx }));
    });
  };

  const handleDuplicateSection = (secId: string) => {
    const idx = sections.findIndex((s) => s.id === secId);
    if (idx < 0) return;
    pushHistorySnapshot();
    const source = sections[idx];
    const clonedId = `dup-sec-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const cloned: BrandedAppSectionDTO = {
      ...structuredClone(source),
      id: clonedId,
      title: source.title ? `${source.title} (Cópia)` : "Seção (Cópia)",
    };
    setSections((prev) => {
      const copy = [...prev];
      copy.splice(idx + 1, 0, cloned);
      return copy.map((s, i) => ({ ...s, section_order: i }));
    });
    setSelectedSectionId(clonedId);
    toast.success("Seção duplicada.");
  };

  const handleApplyMediaToSelectedSection = (url: string) => {
    if (!selectedSectionId) {
      toast.error("Selecione uma seção na aba Seções antes de aplicar a imagem.");
      return;
    }
    const focusedChildId =
      selectedTarget?.kind === "section" ? selectedTarget.childNodeId || null : null;
    pushHistorySnapshot();
    setSections((prev) =>
      prev.map((s) => {
        if (s.id !== selectedSectionId) return s;
        const prevCards = Array.isArray(s.config?.cards) ? s.config.cards : [];
        if (prevCards.length > 0) {
          const matchedIdx = focusedChildId
            ? prevCards.findIndex(
                (c: any, idx: number) =>
                  c?.id === focusedChildId ||
                  `${s.id}-dock-${idx}` === focusedChildId ||
                  `${s.id}-tile-${idx}` === focusedChildId,
              )
            : -1;
          const targetIdx = matchedIdx >= 0 ? matchedIdx : 0;
          return {
            ...s,
            config: {
              ...(s.config || {}),
              ...(matchedIdx < 0 ? { coverUrl: url, imageUrl: url } : {}),
              cards: prevCards.map((c: any, idx: number) =>
                idx === targetIdx ? { ...c, imageUrl: url } : c,
              ),
            },
          };
        }
        return {
          ...s,
          config: {
            ...(s.config || {}),
            coverUrl: url,
            imageUrl: url,
          },
        };
      }),
    );
    toast.success(
      focusedChildId
        ? "Mídia aplicada ao item selecionado!"
        : "Mídia aplicada à seção selecionada!",
    );
  };

  const handleAddSection = () => {
    if (!setup?.store?.id) return;
    pushHistorySnapshot();
    const newSecId = `new-sec-${Date.now()}`;
    const targetTabId =
      (sectionTabFilter !== "all" ? sectionTabFilter : activePreviewTabId) || "home";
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
    setActivePreviewTabId(targetTabId);
    setPreviewMode("app");
    setTimeout(() => {
      sectionCardRefs.current[newSecId]?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }, 60);
  };

  const moveSection = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= sections.length) return;
    pushHistorySnapshot();
    setSections((prev) => {
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[target];
      copy[target] = copy[index];
      copy[index] = temp;
      return copy.map((s, i) => ({ ...s, section_order: i }));
    });
  };

  const moveTab = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= navigationTabs.length) return;
    pushHistorySnapshot();
    setNavigationTabs((prev) => {
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[target];
      copy[target] = copy[index];
      copy[index] = temp;
      return copy.map((t, idx) => ({ ...t, order: idx }));
    });
  };

  const handleSelectVisualTheme = (
    choice: WixVisualThemeId | CuratedPaletteThemeId | "brand_kit",
  ) => {
    if (choice === "brand_kit" && !setup?.brandKit) {
      toast.error("Configure sua Identidade Visual antes de importar as cores e logo.");
      return;
    }
    const resolved = resolveVisualThemeSelection(choice, setup?.brandKit);
    pushHistorySnapshot();
    setThemeId(resolved.themeId);
    setThemeColor(resolved.themeColor);
    setBackgroundColor(resolved.backgroundColor);
    setTextColor(resolved.textColor);
    setThemeHeadingFont(resolved.headingFont);
    setThemeBodyFont(resolved.bodyFont);
    if (resolved.borderRadius) setThemeBorderRadius(resolved.borderRadius);
    if (resolved.surfaceStyle) setThemeSurfaceStyle(resolved.surfaceStyle);
    if (resolved.headerStyle) setHeaderStyle(resolved.headerStyle);
    if (resolved.bottomNavStyle) setBottomNavStyle(resolved.bottomNavStyle);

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
      toast.success("Identidade Visual aplicada na prévia.");
    }
  };

  const handleToggleOtaSearch = (enabled: boolean) => {
    pushHistorySnapshot();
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
    pushHistorySnapshot();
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
    setMobilePane("inspector");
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
          verticalPresetId,
          textColor,
          themeHeadingFont,
          themeBodyFont,
          themeBorderRadius,
          themeSurfaceStyle,
          globalButtons,
          headerStyle,
          bottomNavStyle,
          chromeOverrides,
          faviconUrl: faviconUrl.trim() || null,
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
      bookingResources: setup.previewData?.bookingResources || [],
      classifieds: setup.previewData?.classifieds || [],
      tourismItems: setup.previewData?.tourismItems || [],
      events: setup.previewData?.events || [],
      banners: setup.previewData?.banners || [],
      flyers: setup.previewData?.flyers || [],
      jobs: setup.previewData?.jobs || [],
      reviews: setup.previewData?.reviews || [],
      posts: setup.previewData?.posts || [],
      stories: setup.previewData?.stories || [],
      hotOffers: setup.previewData?.hotOffers || [],
      coupons: setup.previewData?.coupons || [],
      giftCardProducts: setup.previewData?.giftCardProducts || [],
      leadForms: setup.forms || [],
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
    verticalPresetId,
    themeColor,
    backgroundColor,
    textColor,
    themeHeadingFont,
    themeBodyFont,
    themeBorderRadius,
    themeSurfaceStyle,
    globalButtons,
    headerStyle,
    bottomNavStyle,
    chromeOverrides,
    faviconUrl,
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

  const canonicalAppDocument = useMemo(() => {
    if (!livePreviewBundle) return null;
    return hydrateAppDocumentFromLegacy({
      storeId: livePreviewBundle.store.id,
      storeName: livePreviewBundle.store.name,
      appConfig: livePreviewBundle.appConfig,
      sections: livePreviewBundle.sections,
    });
  }, [livePreviewBundle]);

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

  const selectedSectionIndex = selectedSectionId
    ? sections.findIndex((s) => s.id === selectedSectionId)
    : -1;
  const selectedSection = selectedSectionIndex >= 0 ? sections[selectedSectionIndex] : null;
  const selectedChromeTarget =
    selectedTarget?.kind === "header" || selectedTarget?.kind === "bottom_nav"
      ? selectedTarget.kind
      : null;
  const isInspectorOpen = Boolean(selectedSection || selectedChromeTarget);
  const resolvedPublicUrl =
    customDomain.trim() && customDomainStatus === "active"
      ? `https://${customDomain.trim()}`
      : fullAppUrl;
  const filteredLayerSections =
    sectionTabFilter === "all"
      ? sections
      : sections.filter((s) => (s.tab_id || "home") === sectionTabFilter);

  const activeToolTitle =
    activeTool === "design"
      ? "Design & Modelos"
      : activeTool === "sections"
        ? "Seções & Camadas"
        : activeTool === "tabs"
          ? "Abas & Navegação"
          : activeTool === "media"
            ? "Banco de Mídias"
            : activeTool === "seo"
              ? "SEO & Buscas"
              : activeTool === "ai"
                ? "Arquiteto IA"
                : "Domínio & Config";

  return (
    <div className="relative w-full flex-1 min-h-0 flex flex-col bg-background text-foreground lg:h-dvh lg:overflow-hidden">
      {/* Barra Superior Minimalista Única (Zero Duplicação de URL/Botões) */}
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

          <h1 className="text-sm font-bold tracking-tight text-foreground truncate max-w-40 sm:max-w-64">
            {appName || "Aplicativo"}
          </h1>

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
              {isSaving
                ? "Publicando..."
                : hasUnsavedChanges
                  ? localDraftSavedAt
                    ? "Rascunho salvo"
                    : "Alterações não salvas"
                  : "Publicado"}
            </span>
          </div>

          {restorableDraft && !hasUnsavedChanges && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                pushHistorySnapshot();
                if (restorableDraft.appName) setAppName(restorableDraft.appName);
                if (restorableDraft.shortName) setShortName(restorableDraft.shortName);
                if (typeof restorableDraft.description === "string") setDescription(restorableDraft.description);
                if (restorableDraft.templateId) setTemplateId(restorableDraft.templateId);
                if (restorableDraft.verticalPresetId) setVerticalPresetId(restorableDraft.verticalPresetId);
                if (restorableDraft.themeId) setThemeId(restorableDraft.themeId);
                setSections(restorableDraft.sections);
                setNavigationTabs(restorableDraft.navigationTabs);
                if (restorableDraft.themeColor) setThemeColor(restorableDraft.themeColor);
                if (restorableDraft.backgroundColor) setBackgroundColor(restorableDraft.backgroundColor);
                if (restorableDraft.textColor) setTextColor(restorableDraft.textColor);
                if (typeof restorableDraft.themeHeadingFont === "string") setThemeHeadingFont(restorableDraft.themeHeadingFont);
                if (typeof restorableDraft.themeBodyFont === "string") setThemeBodyFont(restorableDraft.themeBodyFont);
                if (typeof restorableDraft.themeBorderRadius === "string") setThemeBorderRadius(restorableDraft.themeBorderRadius);
                if (restorableDraft.themeSurfaceStyle) setThemeSurfaceStyle(restorableDraft.themeSurfaceStyle);
                if (restorableDraft.globalButtons) setGlobalButtons(restorableDraft.globalButtons);
                if (restorableDraft.headerStyle) setHeaderStyle(restorableDraft.headerStyle);
                if (restorableDraft.bottomNavStyle) setBottomNavStyle(restorableDraft.bottomNavStyle);
                if (restorableDraft.chromeOverrides) setChromeOverrides(restorableDraft.chromeOverrides);
                if (typeof restorableDraft.faviconUrl === "string") setFaviconUrl(restorableDraft.faviconUrl);
                if (typeof restorableDraft.customDomain === "string") setCustomDomain(restorableDraft.customDomain);
                if (restorableDraft.nicheFeatures) setNicheFeatures(restorableDraft.nicheFeatures);
                setRestorableDraft(null);
                toast.success("Rascunho local restaurado.");
              }}
              className="hidden xl:inline-flex h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Restaurar Rascunho
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:flex items-center gap-1 pr-1 border-r border-border">
            <Button
              type="button"
              variant="ghost"
              aria-label="Desfazer (Ctrl+Z)"
              title="Desfazer (Ctrl+Z)"
              disabled={historyPast.length === 0}
              onClick={handleUndo}
              className="size-11 min-h-11 min-w-11 p-0 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Undo2 className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              aria-label="Refazer (Ctrl+Y)"
              title="Refazer (Ctrl+Y)"
              disabled={historyFuture.length === 0}
              onClick={handleRedo}
              className="size-11 min-h-11 min-w-11 p-0 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Redo2 className="size-4" />
            </Button>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setMobilePane((prev) =>
                prev === "editor"
                  ? "preview"
                  : prev === "preview" && isInspectorOpen
                    ? "inspector"
                    : "editor",
              )
            }
            className="lg:hidden h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Eye className="size-4" />
            <span>
              {mobilePane === "editor"
                ? "Prévia"
                : mobilePane === "preview" && isInspectorOpen
                  ? "Inspetor"
                  : "Editar"}
            </span>
          </Button>

          {storeSlug && (
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  aria-label="Compartilhar e abrir aplicativo"
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Share2 className="size-4" />
                  <span className="hidden sm:inline">Compartilhar</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 rounded-2xl p-4 space-y-4">
                <div className="space-y-1">
                  <p className="text-xs font-bold text-foreground">Link do App</p>
                  <p className="text-xs font-mono text-muted-foreground break-all bg-muted/50 rounded-lg px-3 py-2 border border-border/60">
                    {resolvedPublicUrl}
                  </p>
                </div>

                <div className="flex justify-center">
                  <div className="p-3 rounded-xl border border-border bg-background">
                    <img
                      src={generateQrCodeDataUri(resolvedPublicUrl)}
                      alt={`QR Code do app ${appName}`}
                      className="size-36"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard.writeText(resolvedPublicUrl);
                      toast.success("Link do aplicativo copiado!");
                    }}
                    className="h-11 min-h-11 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Copy className="size-4" />
                    <span>Copiar</span>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    className="h-11 min-h-11 rounded-xl text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <a href={resolvedPublicUrl} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="size-4" />
                      <span>Abrir App</span>
                    </a>
                  </Button>
                </div>

                <p className="text-xs text-muted-foreground flex items-center justify-center gap-1">
                  <QrCode className="size-3.5 text-primary" />
                  <span>Escaneie para testar e instalar no celular</span>
                </p>
              </PopoverContent>
            </Popover>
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

      {saveConflictMessage && (
        <div
          role="alert"
          data-testid="studio-save-conflict-banner"
          className="px-4 py-3 bg-destructive/10 border-b border-destructive/30 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0"
        >
          <span className="font-medium text-foreground">{saveConflictMessage}</span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSaveConflictMessage(null);
                void refetch();
              }}
              className="h-9 min-h-11 sm:min-h-0 px-3 text-xs font-semibold"
            >
              Recarregar Versão Publicada
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSaveConflictMessage(null)}
              className="h-9 min-h-11 sm:min-h-0 px-3 text-xs"
            >
              Fechar
            </Button>
          </div>
        </div>
      )}

      {/* WAESY APP STUDIO — WORKSTATION 3 ZONAS NATIVA (Rail + Painel + Palco + Inspetor Dedicado) */}
      <div
        className="waesy-app-studio-split"
        data-drawer-mode={activeTool === "domain" || activeTool === "ai" ? "wide" : "default"}
        data-drawer-collapsed={drawerCollapsed ? "true" : "false"}
        data-inspector-open={isInspectorOpen ? "true" : "false"}
      >
        {/* 1. Rail Acoplada Esquerda Nativa (Zero Botões Duplicados) */}
        <BrandedAppStudioRail
          activeTool={activeTool}
          drawerCollapsed={drawerCollapsed}
          onSelectTool={(toolId) => {
            if (activeTool === toolId && drawerCollapsed) {
              setDrawerCollapsed(false);
            } else {
              setActiveTool(toolId);
              setDrawerCollapsed(false);
            }
            setMobilePane("editor");
          }}
          onToggleCollapse={() => setDrawerCollapsed((prev) => !prev)}
        />

        {/* 2. Painel Contextual de Edição (Espaçoso, zero compressão) */}
        <aside
          aria-label="Painel contextual do editor"
          className={cn(
            "waesy-app-studio-drawer bg-card lg:border-r border-border flex flex-col",
            drawerCollapsed && "lg:hidden",
            mobilePane !== "editor" && "hidden lg:flex",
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
              {/* 1. Biblioteca de Templates & Vitrines Reutilizáveis no Topo */}
              <BrandedAppTemplateGallery
                storeId={setup.store.id}
                storeNiche={(setup.store as any)?.primary_niche_id || (setup.store as any)?.niche || (setup.store as any)?.segment || (setup.store as any)?.type}
                activeTemplateId={appliedStudioTemplateId}
                onApplyTemplate={handleApplyNativeTemplate}
              />

              {/* 2. Seletor Visual de Temas */}
              <section className="space-y-3 pb-5 border-b border-border/60">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-foreground">Design &amp; Tema</h2>
                  <Badge variant="outline" className="text-xs">
                    {themeId === "brand_kit"
                      ? "Identidade Visual"
                      : WIX_VISUAL_THEMES.find((t) => t.id === themeId)?.label || "Custom"}
                  </Badge>
                </div>

                {/* Paletas Curadas de Alto Impacto (Incluindo Dark Obsidian) */}
                <div className="space-y-2">
                  <span className="text-2xs font-bold uppercase tracking-wider text-muted-foreground block">
                    Paletas Curadas
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {CURATED_APP_PALETTES.map((pal) => {
                      const isActive = themeId === pal.id;
                      return (
                        <button
                          key={pal.id}
                          type="button"
                          onClick={() => handleSelectVisualTheme(pal.id)}
                          className={cn(
                            "p-3 rounded-xl border text-left space-y-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            isActive
                              ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                              : "border-border bg-background hover:bg-muted/40",
                          )}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className={cn("text-xs text-foreground truncate", pal.fontClass)}>
                              {pal.label}
                            </span>
                            <span className="flex items-center gap-1 shrink-0">
                              <span
                                style={{ "--dyn-bg": pal.primary } as React.CSSProperties}
                                className="size-3.5 rounded border border-border waesy-dyn-bg"
                              />
                              <span
                                style={{ "--dyn-bg": pal.background } as React.CSSProperties}
                                className="size-3.5 rounded border border-border waesy-dyn-bg"
                              />
                            </span>
                          </div>
                          <span className="text-2xs text-muted-foreground block truncate">
                            {pal.tagline}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Cards Visuais de Tema: Nome na fonte do tema + 2 blocos de cor */}
                <div className="space-y-2 pt-1">
                  <span className="text-2xs font-bold uppercase tracking-wider text-muted-foreground block">
                    Estilos Base &amp; Identidade Visual
                  </span>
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
                        Usar Identidade Visual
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
                  <span className="text-xs text-muted-foreground">Sincronizar com Identidade Visual</span>
                  <Switch checked={syncBrandKit} onCheckedChange={setSyncBrandKit} />
                </div>
              </section>

              {/* Tema CMS Avançado + 6 Superfícies + WCAG AA + Botões Globais */}
              <BrandedAppCmsThemeSection
                storeId={setup.store.id}
                primaryColor={safeThemeColor}
                backgroundColor={safeBackgroundColor}
                textColor={safeTextColor}
                headingFont={themeHeadingFont}
                bodyFont={themeBodyFont}
                borderRadius={themeBorderRadius}
                surfaceStyle={themeSurfaceStyle}
                globalButtons={globalButtons}
                logoUrl={logoSquareUrl}
                faviconUrl={faviconUrl}
                onHeadingFontChange={(val) => {
                  setThemeHeadingFont(val);
                  setThemeId("custom");
                }}
                onBodyFontChange={(val) => {
                  setThemeBodyFont(val);
                  setThemeId("custom");
                }}
                onBorderRadiusChange={setThemeBorderRadius}
                onSurfaceStyleChange={setThemeSurfaceStyle}
                onGlobalButtonsChange={(nextButtons) => {
                  pushHistorySnapshot();
                  setGlobalButtons(nextButtons);
                }}
                onFaviconUrlChange={setFaviconUrl}
                onImportFromCmsTheme={(cms) => {
                  setThemeColor(cms.primaryColor);
                  setBackgroundColor(cms.backgroundColor);
                  setTextColor(cms.textColor);
                  setThemeHeadingFont(cms.headingFont);
                  setThemeBodyFont(cms.bodyFont);
                  setThemeBorderRadius(cms.borderRadius);
                  if (cms.faviconUrl) setFaviconUrl(cms.faviconUrl);
                  setThemeId("custom");
                }}
              />

              {/* Estilo do Cabeçalho & Barra Inferior do App (Chrome Configurável) */}
              <section className="space-y-3 pb-5 border-b border-border/60">
                <h2 className="text-sm font-semibold text-foreground">Navegação &amp; Cabeçalho</h2>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Estilo do Cabeçalho</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {APP_HEADER_STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setHeaderStyle(opt.id)}
                        className={cn(
                          "h-11 min-h-11 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          headerStyle === opt.id
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-background text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Barra Inferior Mobile</Label>
                  <div className="flex items-center gap-2">
                    {APP_BOTTOM_NAV_STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setBottomNavStyle(opt.id)}
                        className={cn(
                          "flex-1 h-11 min-h-11 px-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          bottomNavStyle === opt.id
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-background text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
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

                <div className="divide-y divide-border/60 rounded-xl border border-border bg-background px-3">
                  <div className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">
                        Link público (/app/{storeSlug})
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

          {/* FERRAMENTA 2: SEÇÕES & CAMADAS POR PÁGINA (Estilo OmniEditor + Inspetor Dedicado à Direita) */}
          {activeTool === "sections" && (
            <section className="space-y-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-foreground">
                    Camadas ({filteredLayerSections.length})
                  </h2>
                  <Button
                    type="button"
                    variant={showSectionPicker ? "secondary" : "default"}
                    onClick={() => setShowSectionPicker((prev) => !prev)}
                    className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Plus className="size-4" />
                    <span>Adicionar Seção</span>
                  </Button>
                </div>
              </div>

              {/* Filtro por Aba / Página (Page & Block Builder por Página) */}
              <div
                aria-label="Filtrar seções por aba"
                className="flex items-center gap-1 flex-wrap pb-3 border-b border-border/60"
              >
                <button
                  type="button"
                  onClick={() => setSectionTabFilter("all")}
                  className={cn(
                    "h-11 min-h-11 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    sectionTabFilter === "all"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  Todas ({sections.length})
                </button>
                {navigationTabs
                  .filter((t) => t.enabled !== false)
                  .map((tab) => {
                    const count = sections.filter((s) => (s.tab_id || "home") === tab.id).length;
                    const isSelectedTab = sectionTabFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setSectionTabFilter(tab.id);
                          setActivePreviewTabId(tab.id);
                          setPreviewMode("app");
                        }}
                        className={cn(
                          "h-11 min-h-11 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          isSelectedTab
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-background text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {tab.label} ({count})
                      </button>
                    );
                  })}
              </div>

              {showSectionPicker && (
                <BrandedAppSectionPicker
                  storeNiche={(setup.store as any)?.primary_niche_id || (setup.store as any)?.niche || (setup.store as any)?.segment || (setup.store as any)?.type}
                  onSelectSectionType={handleInsertNativeSectionType}
                  onClose={() => setShowSectionPicker(false)}
                />
              )}

              <div className="space-y-2">
                {filteredLayerSections.length === 0 && (
                  <EmptyState
                    title="Nenhuma seção nesta aba"
                    description="Clique em Adicionar Seção ou escolha um Template / Vitrine na aba Design."
                  />
                )}
                {filteredLayerSections.map((sec) => {
                  const globalIdx = sections.findIndex((s) => s.id === sec.id);
                  const isFocused = selectedSectionId === sec.id;
                  const typeLabel =
                    getBrandedAppSectionMeta(sec.section_type)?.label || sec.section_type;
                  const tabLabel =
                    navigationTabs.find((t) => t.id === (sec.tab_id || "home"))?.label ||
                    sec.tab_id ||
                    "Início";

                  return (
                    <div
                      key={sec.id}
                      ref={(el) => {
                        sectionCardRefs.current[sec.id] = el;
                      }}
                      draggable
                      onDragStart={(e) => {
                        setDraggingSectionId(sec.id);
                        try {
                          e.dataTransfer.setData("text/plain", sec.id);
                          e.dataTransfer.effectAllowed = "move";
                        } catch {
                          // Ambiente sem dataTransfer completo
                        }
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dragOverSectionId !== sec.id) setDragOverSectionId(sec.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverSectionId === sec.id) setDragOverSectionId(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        let transferredId = draggingSectionId;
                        if (!transferredId) {
                          try {
                            transferredId = e.dataTransfer.getData("text/plain") || null;
                          } catch {
                            transferredId = null;
                          }
                        }
                        if (transferredId) {
                          handleReorderSectionByDrag(transferredId, sec.id);
                        }
                        setDraggingSectionId(null);
                        setDragOverSectionId(null);
                      }}
                      onDragEnd={() => {
                        setDraggingSectionId(null);
                        setDragOverSectionId(null);
                      }}
                      className={cn(
                        "p-3 rounded-xl border bg-background space-y-2 transition-colors",
                        dragOverSectionId === sec.id && draggingSectionId !== sec.id
                          ? "border-primary bg-primary/5"
                          : isFocused
                            ? "border-primary ring-2 ring-primary/30"
                            : "border-border hover:border-foreground/30",
                        draggingSectionId === sec.id && "opacity-60",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span
                          aria-hidden="true"
                          title="Arraste para reordenar"
                          className="pt-2 text-muted-foreground cursor-grab active:cursor-grabbing shrink-0"
                        >
                          <GripVertical className="size-4" />
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSectionId(sec.id);
                            setSelectedTarget({ kind: "section", id: sec.id });
                            setActivePreviewTabId(sec.tab_id || "home");
                            setPreviewMode("app");
                            setMobilePane("inspector");
                          }}
                          className="flex-1 min-w-0 min-h-11 text-left space-y-1 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-mono font-bold text-primary">
                              #{globalIdx + 1}
                            </span>
                            <span className="text-xs font-bold text-foreground break-words">
                              {sec.title || typeLabel}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 flex-wrap">
                            <Badge variant="outline" className="text-2xs">
                              {typeLabel}
                            </Badge>
                            <Badge variant="secondary" className="text-2xs">
                              {tabLabel}
                            </Badge>
                            {!sec.is_active && (
                              <Badge variant="outline" className="text-2xs text-muted-foreground">
                                Oculta
                              </Badge>
                            )}
                          </div>
                        </button>

                        <Button
                          type="button"
                          variant={isFocused ? "secondary" : "outline"}
                          onClick={() => {
                            setSelectedSectionId(sec.id);
                            setActivePreviewTabId(sec.tab_id || "home");
                            setPreviewMode("app");
                            setMobilePane("inspector");
                          }}
                          aria-label={`Inspecionar ${sec.title || typeLabel}`}
                          className="size-11 min-h-11 min-w-11 p-0 rounded-lg shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <SlidersHorizontal className="size-4" />
                        </Button>
                      </div>

                      <div className="flex items-center justify-between gap-1 pt-2 border-t border-border/50">
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            aria-label={sec.is_active ? "Ocultar seção" : "Exibir seção"}
                            onClick={() => {
                              pushHistorySnapshot();
                              setSections((prev) =>
                                prev.map((s) =>
                                  s.id === sec.id ? { ...s, is_active: !s.is_active } : s,
                                ),
                              );
                            }}
                            className="size-11 min-h-11 min-w-11 p-0 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {sec.is_active ? (
                              <Eye className="size-4 text-primary" />
                            ) : (
                              <EyeOff className="size-4 text-muted-foreground" />
                            )}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            aria-label="Duplicar seção"
                            title="Duplicar seção"
                            onClick={() => handleDuplicateSection(sec.id)}
                            className="size-11 min-h-11 min-w-11 p-0 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Copy className="size-4" />
                          </Button>
                        </div>

                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            aria-label="Mover seção para cima"
                            disabled={globalIdx <= 0}
                            onClick={() => moveSection(globalIdx, -1)}
                            className="size-11 min-h-11 min-w-11 p-0 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <ArrowUp className="size-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            aria-label="Mover seção para baixo"
                            disabled={globalIdx >= sections.length - 1}
                            onClick={() => moveSection(globalIdx, 1)}
                            className="size-11 min-h-11 min-w-11 p-0 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <ArrowDown className="size-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            aria-label="Remover seção"
                            onClick={() => {
                              pushHistorySnapshot();
                              setSections((prev) =>
                                prev
                                  .filter((s) => s.id !== sec.id)
                                  .map((s, idx) => ({ ...s, section_order: idx })),
                              );
                              if (selectedSectionId === sec.id) {
                                setSelectedSectionId(null);
                                setSelectedTarget(null);
                              }
                            }}
                            className="size-11 min-h-11 min-w-11 p-0 rounded-lg text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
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
                              const linkedCount = sections.filter(
                                (s) => (s.tab_id || "home") === tab.id,
                              ).length;
                              if (linkedCount > 0 && pendingDeleteTabId !== tab.id) {
                                setPendingDeleteTabId(tab.id);
                                return;
                              }
                              pushHistorySnapshot();
                              setNavigationTabs((prev) => prev.filter((t) => t.id !== tab.id));
                              setSections((prev) =>
                                prev.map((s) =>
                                  s.tab_id === tab.id ? { ...s, tab_id: "home" } : s,
                                ),
                              );
                              setPendingDeleteTabId(null);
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

                    {pendingDeleteTabId === tab.id && (
                      <div
                        data-testid="tab-delete-dependency-guard"
                        className="rounded-xl border border-destructive/40 bg-destructive/5 p-3 space-y-2"
                      >
                        <p className="text-xs font-semibold text-foreground">
                          Esta aba possui{" "}
                          {sections.filter((s) => (s.tab_id || "home") === tab.id).length} seção(ões) vinculada(s).
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="destructive"
                            onClick={() => {
                              pushHistorySnapshot();
                              setNavigationTabs((prev) => prev.filter((t) => t.id !== tab.id));
                              setSections((prev) =>
                                prev.map((s) =>
                                  s.tab_id === tab.id ? { ...s, tab_id: "home" } : s,
                                ),
                              );
                              setPendingDeleteTabId(null);
                              if (activePreviewTabId === tab.id) {
                                setActivePreviewTabId("home");
                              }
                              toast.info("Aba removida e seções realocadas para Início.");
                            }}
                            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer"
                          >
                            Mover p/ Início e Remover
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setPendingDeleteTabId(null)}
                            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer"
                          >
                            Cancelar
                          </Button>
                        </div>
                      </div>
                    )}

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

                    <ImageUpload
                      value={tab.icon_url || ""}
                      onChange={(url) =>
                        setNavigationTabs((prev) =>
                          prev.map((t) => (t.id === tab.id ? { ...t, icon_url: url || null } : t)),
                        )
                      }
                      bucket="store-assets"
                      aspectPreset="square"
                      accept="image/png, image/jpeg, image/webp, image/avif"
                      label="Ícone Personalizado da Aba (PNG/WebP opcional)"
                    />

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
                  <Link to="/workspace/marketing/brand-kit">Identidade Visual</Link>
                </Button>
              </div>
            </section>
          )}

          {/* FERRAMENTA 4: BANCO DE MÍDIAS (REG-31: listMediaAssets) */}
          {activeTool === "media" && (
            <BrandedAppMediaLibraryPanel
              storeId={setup.store.id}
              hasSelectedSection={Boolean(selectedSectionId)}
              onApplyAsLogo={(url) => {
                setLogoSquareUrl(url);
                setIcon192Url(url);
                setIcon512Url(url);
                toast.success("Logo do App atualizada no preview.");
              }}
              onApplyAsCover={(url) => {
                setCoverUrl(url);
                toast.success("Capa do App atualizada no preview.");
              }}
              onApplyToSelectedSection={handleApplyMediaToSelectedSection}
            />
          )}

          {/* FERRAMENTA 5: SEO & BUSCAS (REG-02: getStoreSeo / saveStoreSeo) */}
          {activeTool === "seo" && (
            <BrandedAppSeoPanel
              storeId={setup.store.id}
              storeSlug={storeSlug}
              appName={appName}
              appUrl={
                customDomain.trim() && customDomainStatus === "active"
                  ? `https://${customDomain.trim()}`
                  : fullAppUrl
              }
              fallbackDescription={description}
            />
          )}

          {/* FERRAMENTA 6: ARQUITETO IA REAL DO APP */}
          {activeTool === "ai" && (
            <BrandedAppAiPanel
              storeId={setup.store.id}
              storeName={setup.store.name || appName}
              currentDocument={canonicalAppDocument}
              onApplyBlueprint={handleApplyAiBlueprint}
              onOpenSectionPicker={() => {
                setActiveTool("sections");
                setShowSectionPicker(true);
              }}
              onOpenTemplates={() => setActiveTool("design")}
            />
          )}

          {/* FERRAMENTA 7: DOMÍNIO & CONFIG (Identidade, Telemetria PWA & Termos) */}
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
                <div className="space-y-5">
                  <div className="flex items-center justify-between gap-2 pb-4 border-b border-border/60">
                    <span className="text-xs font-semibold text-foreground">
                      Cadastro da Empresa
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setQuickStoreDialogOpen(true)}
                      className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Store className="size-4" />
                      <span>Editar Loja</span>
                    </Button>
                  </div>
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
                    allowCustomerSelfSignup={allowCustomerSelfSignup}
                    onAllowCustomerSelfSignupChange={setAllowCustomerSelfSignup}
                    cityTargetingEnabled={cityTargetingEnabled}
                    onCityTargetingEnabledChange={setCityTargetingEnabled}
                  />
                </div>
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

        {/* 3. Palco Central Persistente: BrandedAppDeviceStage SEMPRE visível em 100% das abas */}
        <section
          aria-label="Palco de prévia do aplicativo"
          className={cn(
            "waesy-app-studio-stage bg-muted/25",
            mobilePane !== "preview" && "hidden lg:flex",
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
            selectedTarget={selectedTarget}
            appUrl={
              customDomain.trim() && customDomainStatus === "active"
                ? `https://${customDomain.trim()}`
                : fullAppUrl
            }
            customDomainStatus={customDomainStatus}
            cityTargetingEnabled={cityTargetingEnabled}
            onSelectSection={handlePreviewSectionSelected}
            onSelectTarget={handleStageTargetSelected}
            onSectionQuickAction={handleStageSectionQuickAction}
            onActiveTabChange={setActivePreviewTabId}
          />
        </section>

        {/* 4. Inspetor Avançado Dedicado à Direita (Seção ou Chrome Cabeçalho/Barra Inferior) */}
        {selectedSection ? (
          <aside
            aria-label="Inspetor da seção selecionada"
            className={cn(
              "waesy-app-studio-inspector bg-card lg:border-l border-border",
              mobilePane !== "inspector" && "hidden lg:flex",
            )}
          >
            <BrandedAppSectionInspector
              section={selectedSection}
              sectionIndex={selectedSectionIndex}
              totalSections={sections.length}
              storeSlug={storeSlug}
              cityTargetingEnabled={cityTargetingEnabled}
              navigationTabs={navigationTabs}
              sectionTypeOptions={SECTION_TYPE_OPTIONS}
              layoutModeOptions={LAYOUT_MODE_OPTIONS}
              categories={setup?.categories || []}
              collections={setup?.collections || []}
              cmsCollections={setup?.previewData?.cmsCollections || []}
              forms={setup?.forms || []}
              selectedChildNodeId={
                selectedTarget?.kind === "section" ? selectedTarget.childNodeId ?? null : null
              }
              onClearChildSelection={() =>
                setSelectedTarget(
                  selectedSection ? { kind: "section", id: selectedSection.id, childNodeId: null } : null,
                )
              }
              resolveDefaultSourceForSectionType={resolveDefaultSourceForSectionType}
              onUpdateSection={(updater) =>
                setSections((prev) =>
                  prev.map((s) => (s.id === selectedSection.id ? updater(s) : s)),
                )
              }
              onSelectPreviewTab={(tabId) => {
                setActivePreviewTabId(tabId);
                setPreviewMode("app");
              }}
              onOpenMediaLibrary={() => {
                setActiveTool("media");
                setDrawerCollapsed(false);
                setMobilePane("editor");
              }}
              onMove={(delta) => moveSection(selectedSectionIndex, delta)}
              onDuplicate={() => handleDuplicateSection(selectedSection.id)}
              onRemove={() => {
                pushHistorySnapshot();
                setSections((prev) =>
                  prev
                    .filter((s) => s.id !== selectedSection.id)
                    .map((s, idx) => ({ ...s, section_order: idx })),
                );
                setSelectedSectionId(null);
                setSelectedTarget(null);
                setMobilePane("editor");
              }}
              onClose={() => {
                setSelectedSectionId(null);
                setSelectedTarget(null);
                setMobilePane("editor");
              }}
            />
          </aside>
        ) : selectedChromeTarget ? (
          <aside
            aria-label="Inspetor de navegação e cabeçalho"
            className={cn(
              "waesy-app-studio-inspector bg-card lg:border-l border-border",
              mobilePane !== "inspector" && "hidden lg:flex",
            )}
          >
            <BrandedAppChromeInspector
              target={selectedChromeTarget}
              appName={appName}
              shortName={shortName}
              logoSquareUrl={logoSquareUrl}
              coverUrl={coverUrl}
              headerStyle={headerStyle}
              bottomNavStyle={bottomNavStyle}
              chromeOverrides={chromeOverrides}
              navigationTabs={navigationTabs}
              onAppNameChange={setAppName}
              onShortNameChange={setShortName}
              onLogoChange={setLogoSquareUrl}
              onIconBundleUploaded={handleIconBundleUploaded}
              onCoverChange={setCoverUrl}
              onHeaderStyleChange={(val) => {
                pushHistorySnapshot();
                setHeaderStyle(val);
              }}
              onBottomNavStyleChange={(val) => {
                pushHistorySnapshot();
                setBottomNavStyle(val);
              }}
              onChromeOverridesChange={(patch) => {
                pushHistorySnapshot();
                setChromeOverrides((prev) => ({ ...prev, ...patch }));
              }}
              onToggleTabInBottomNav={(tabId, show) => {
                pushHistorySnapshot();
                setNavigationTabs((prev) =>
                  prev.map((t) => (t.id === tabId ? { ...t, show_in_bottom_nav: show } : t)),
                );
              }}
              onOpenFullTabsPanel={() => {
                setActiveTool("tabs");
                setDrawerCollapsed(false);
                setMobilePane("editor");
              }}
              onOpenIdentityPanel={() => {
                setActiveTool("domain");
                setDomainSubTab("identity");
                setDrawerCollapsed(false);
                setMobilePane("editor");
              }}
              onClose={() => {
                setSelectedTarget(null);
                setMobilePane("editor");
              }}
            />
          </aside>
        ) : (
          <aside
            aria-label="Inspetor de seleção"
            data-testid="studio-empty-inspector"
            className="hidden lg:flex waesy-app-studio-inspector bg-card lg:border-l border-border flex-col items-center p-6 text-center"
          >
            <div className="my-auto w-full flex flex-col items-center gap-5">
            <div className="size-12 rounded-2xl bg-muted/60 border border-border flex items-center justify-center text-muted-foreground">
              <SlidersHorizontal className="size-5" />
            </div>
            <div className="space-y-1 max-w-xs">
              <h2 className="text-sm font-bold text-foreground">Selecione uma seção</h2>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Clique em uma seção, no cabeçalho ou na barra inferior na prévia para editar propriedades.
              </p>
            </div>
            <div className="w-full max-w-xs grid grid-cols-1 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSelectedSectionId(null);
                  setSelectedTarget({ kind: "header" });
                  setMobilePane("inspector");
                }}
                className="w-full h-11 min-h-11 justify-start gap-2 rounded-xl text-xs font-semibold"
              >
                <SlidersHorizontal className="size-4 text-primary" />
                <span>Editar Cabeçalho</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSelectedSectionId(null);
                  setSelectedTarget({ kind: "bottom_nav" });
                  setMobilePane("inspector");
                }}
                className="w-full h-11 min-h-11 justify-start gap-2 rounded-xl text-xs font-semibold"
              >
                <LayoutGrid className="size-4 text-primary" />
                <span>Editar Barra Inferior</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setActiveTool("sections");
                  setDrawerCollapsed(false);
                  setShowSectionPicker(true);
                  setMobilePane("editor");
                }}
                className="w-full h-11 min-h-11 justify-start gap-2 rounded-xl text-xs font-semibold"
              >
                <Plus className="size-4 text-primary" />
                <span>Adicionar Seção</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setActiveTool("design");
                  setDrawerCollapsed(false);
                  setMobilePane("editor");
                }}
                className="w-full h-11 min-h-11 justify-start gap-2 rounded-xl text-xs font-semibold"
              >
                <Palette className="size-4 text-primary" />
                <span>Tema &amp; Botões</span>
              </Button>
            </div>
            </div>
          </aside>
        )}
      </div>

      {/* Gaveta de Edição Rápida da Loja (REG-32: QuickStoreEditorDialog) */}
      <QuickStoreEditorDialog
        open={quickStoreDialogOpen}
        onOpenChange={setQuickStoreDialogOpen}
        store={
          setup?.store
            ? {
                id: setup.store.id,
                name: setup.store.name || appName,
                slug: setup.store.slug,
                type: setup.store.primary_niche_id || undefined,
                logo_url: setup.store.logo_url || logoSquareUrl,
                banner_url: setup.store.banner_url || coverUrl,
                phone: setup.store.phone || null,
                email: setup.store.email || null,
                city: setup.store.city || null,
                state: setup.store.state || null,
                address: (setup.store as any).address || null,
                cnpj: (setup.store as any).cnpj || null,
                description: setup.store.description || null,
                settings: (setup.store.settings as Record<string, any>) || {},
              }
            : null
        }
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ["workspace-branded-app-setup"] });
          void refetch();
        }}
      />
    </div>
  );
}
