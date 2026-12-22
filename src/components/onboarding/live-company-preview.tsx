import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import {
  Building2,
  Calendar,
  ExternalLink,
  Globe,
  Home,
  Instagram,
  LayoutGrid,
  Link2,
  Loader2,
  MapPin,
  Monitor,
  Phone,
  Search,
  ShieldCheck,
  Smartphone,
  Store,
  User,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SegmentedControl } from "@/design-system/components";
import { cn } from "@/lib/utils";
import type { AppNavTabConfig, BrandedAppTemplateId } from "@/types/branded-app";
import type { MagicOnboardingResult } from "@/services/magic-onboarding.functions";
import { buildDefaultStoreBiolinks } from "@/lib/onboarding/company-autofill";
import { BRANDED_APP_NATIVE_TEMPLATES } from "@/lib/branded-app-templates-library";
import {
  buildDefaultSectionsForVerticalPreset,
  buildDefaultTabsForVerticalPreset,
  mapVerticalPresetToBaseTemplate,
  type BrandedAppPresetKey,
} from "@/lib/branded-app-defaults";
import {
  getOnboardingNicheCopy,
  getOnboardingPresetPalette,
  resolveVerticalPresetForOnboarding,
} from "@/lib/onboarding/niche-onboarding-defaults";

const MOBILE_STAGE_WIDTH = 390;
const DESKTOP_STAGE_WIDTH = 1280;

export interface LiveCompanyPreviewProps {
  name: string;
  slug: string;
  categoryLabel: string;
  CategoryIcon: ComponentType<{ className?: string }>;
  city: string;
  state: string;
  formattedAddress?: string;
  phone: string;
  instagram?: string;
  website?: string;
  bio: string;
  tagline?: string;
  logoUrl?: string;
  bannerUrl?: string;
  brandColors: {
    primary: string;
    secondary: string;
    accent: string;
  };
  brandTypography?: {
    heading?: string;
    body?: string;
  };
  moodboardStyle?: string;
  appTemplateId: BrandedAppTemplateId;
  verticalPresetId?: BrandedAppPresetKey;
  niche?: string;
  brandDomain?: string;
  brandName?: string;
  enableApiQuoter?: boolean;
  enableCorporateTravel?: boolean;
  extractedProducts: Array<{
    name: string;
    description: string;
    price_cents: number;
    category?: string;
    selected: boolean;
  }>;
  isExtractingAi?: boolean;
  aiResult?: MagicOnboardingResult | null;
}

export function LiveCompanyPreview({
  name,
  slug,
  categoryLabel,
  CategoryIcon,
  city,
  state,
  formattedAddress,
  phone,
  instagram,
  website,
  bio,
  tagline,
  logoUrl,
  bannerUrl,
  brandColors,
  brandTypography,
  moodboardStyle,
  appTemplateId,
  verticalPresetId,
  niche,
  brandDomain,
  brandName,
  enableApiQuoter = false,
  enableCorporateTravel = false,
  extractedProducts,
  isExtractingAi = false,
  aiResult,
}: LiveCompanyPreviewProps) {
  const [surface, setSurface] = useState<"app" | "biolink" | "marketplace">("app");
  const [viewportMode, setViewportMode] = useState<"mobile" | "desktop">("mobile");
  const [marketplaceTab, setMarketplaceTab] = useState<"vitrine" | "sobre" | "posts">("vitrine");
  const stageWellRef = useRef<HTMLDivElement | null>(null);
  const deviceFrameRef = useRef<HTMLDivElement | null>(null);
  const [stageWidth, setStageWidth] = useState(MOBILE_STAGE_WIDTH);
  const [deviceHeight, setDeviceHeight] = useState(640);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const el = stageWellRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setStageWidth(Math.max(240, w - 24));
      }
    };
    updateWidth();
    if (typeof ResizeObserver !== "undefined") {
      const obs = new ResizeObserver(updateWidth);
      obs.observe(el);
      return () => obs.disconnect();
    }
    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const el = deviceFrameRef.current;
    if (!el) return;
    const updateHeight = () => {
      const h = el.offsetHeight;
      if (h > 0) setDeviceHeight(h);
    };
    updateHeight();
    if (typeof ResizeObserver !== "undefined") {
      const obs = new ResizeObserver(updateHeight);
      obs.observe(el);
      return () => obs.disconnect();
    }
  }, [surface, viewportMode, name, bio, tagline, logoUrl, bannerUrl, extractedProducts, isExtractingAi]);

  const targetFrameWidth =
    viewportMode === "desktop" && surface !== "biolink"
      ? DESKTOP_STAGE_WIDTH
      : MOBILE_STAGE_WIDTH;

  const activeScale = useMemo(() => {
    const raw = stageWidth / targetFrameWidth;
    const minScale = viewportMode === "desktop" ? 0.25 : 0.62;
    return Math.max(minScale, Math.min(1, Number(raw.toFixed(4))));
  }, [stageWidth, targetFrameWidth, viewportMode]);
  const scaledHeight = Math.round(deviceHeight * activeScale);

  const fontStyle: React.CSSProperties = {
    fontFamily: brandTypography?.body || undefined,
  };
  const headingStyle: React.CSSProperties = {
    fontFamily: brandTypography?.heading || undefined,
  };

  const activeProducts = extractedProducts.filter((p) => p.selected && p.name.trim());
  const activePresetKey: BrandedAppPresetKey =
    verticalPresetId ||
    resolveVerticalPresetForOnboarding({
      category: categoryLabel,
      niche,
      templateId: appTemplateId,
    });
  const baseTemplateId = mapVerticalPresetToBaseTemplate(activePresetKey);
  const presetPalette = getOnboardingPresetPalette(activePresetKey);
  const nicheCopy = getOnboardingNicheCopy(activePresetKey, niche || categoryLabel);
  const effectivePrimary = brandColors.primary || presetPalette.primary;
  const effectiveSecondary = brandColors.secondary || presetPalette.secondary;
  const previewHost = (brandDomain || "waesy.com.br").replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const isTourismPreset = baseTemplateId === "tourism_cvc";
  const previewNicheFeatures = {
    enableApiQuoter: isTourismPreset && enableApiQuoter,
    enableOtaSearch: isTourismPreset && enableApiQuoter,
    enableCorporateTravel: isTourismPreset && enableCorporateTravel,
    enableClientPortal: true,
    enableInstallPrompt: true,
  };
  const biolinkItems = buildDefaultStoreBiolinks({
    slug,
    phone,
    instagram,
    website,
    city,
    state,
  });

  const renderPreviewTabIcon = (kind: AppNavTabConfig["kind"]) => {
    switch (kind) {
      case "home":
        return <Home className="size-3.5 shrink-0" />;
      case "quoter":
        return <Search className="size-3.5 shrink-0" />;
      case "client_portal":
      case "profile":
        return <User className="size-3.5 shrink-0" />;
      case "about":
        return <Building2 className="size-3.5 shrink-0" />;
      case "catalog":
      default:
        return baseTemplateId === "services_agenda" ? (
          <Calendar className="size-3.5 shrink-0" />
        ) : (
          <LayoutGrid className="size-3.5 shrink-0" />
        );
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <SegmentedControl
          size="sm"
          value={surface}
          onChange={(val) => setSurface(val as "app" | "biolink" | "marketplace")}
          options={[
            { id: "app", label: "App Oficial", icon: <Smartphone className="size-3.5" /> },
            { id: "biolink", label: "Bio Link", icon: <Link2 className="size-3.5" /> },
            { id: "marketplace", label: "Marketplace", icon: <Store className="size-3.5" /> },
          ]}
        />

        <SegmentedControl
          size="sm"
          value={viewportMode}
          onChange={(val) => setViewportMode(val as "mobile" | "desktop")}
          options={[
            { id: "mobile", label: "390px", icon: <Smartphone className="size-3.5" /> },
            { id: "desktop", label: "1280px", icon: <Monitor className="size-3.5" /> },
          ]}
        />
      </div>

      <div
        ref={stageWellRef}
        className="rounded-2xl bg-muted/30 p-3 flex justify-center overflow-hidden"
      >
        {surface === "app" && (
          <div
            style={{ height: `${scaledHeight}px` }}
            className="w-full flex justify-center overflow-hidden"
          >
            <div
              ref={deviceFrameRef}
              style={{
                width: `${targetFrameWidth}px`,
                transform: activeScale < 1 ? `scale(${activeScale})` : undefined,
                transformOrigin: "top center",
                ...fontStyle,
              }}
              className={cn(
                "border border-border bg-background overflow-hidden shrink-0",
                moodboardStyle === "minimalista" || moodboardStyle === "tecnologico"
                  ? "rounded-2xl"
                  : moodboardStyle === "editorial"
                    ? "rounded-xl"
                    : "rounded-3xl",
              )}
            >
              <div className="px-4 py-3 bg-muted/50 border-b border-border/60 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldCheck className="size-3.5 text-success-strong shrink-0" />
                  <span className="text-xs font-mono text-muted-foreground truncate">
                    {previewHost}/app/{slug}
                  </span>
                </div>
                <Badge variant="secondary" className="text-xs shrink-0">
                  {viewportMode === "desktop" ? "Web App · 1280px" : "PWA · 390px"}
                </Badge>
              </div>

              {isExtractingAi && (
                <div className="px-3 py-2 bg-primary/10 border-b border-primary/20 flex items-center gap-2 text-xs text-primary font-medium">
                  <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none shrink-0" />
                  <span className="truncate">Sincronizando identidade e catálogo...</span>
                </div>
              )}

              {/* Cabeçalho Real do App Próprio (Alinhado com /app/:slug & App Studio) */}
              <div className="px-4 py-3 bg-background border-b border-border/60 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="size-10 rounded-xl overflow-hidden bg-muted shrink-0 flex items-center justify-center">
                    {logoUrl ? (
                      <img src={logoUrl} alt={name || "Logo"} className="size-full object-cover" />
                    ) : (
                      <span
                        className="size-full flex items-center justify-center text-sm font-bold text-primary-foreground waesy-dyn-bg"
                        style={{ "--dyn-bg": effectivePrimary } as React.CSSProperties}
                      >
                        {name ? name.charAt(0).toUpperCase() : (brandName ? brandName.charAt(0).toUpperCase() : "W")}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 style={headingStyle} className="text-sm font-semibold text-foreground truncate leading-tight">
                      {name || "Nome da Sua Empresa"}
                    </h3>
                    <p className="text-2xs text-muted-foreground uppercase tracking-wide flex items-center gap-1 mt-1 truncate">
                      <MapPin className="size-3 shrink-0" />
                      <span>{city || "Cidade"}, {state}</span>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="size-8 rounded-lg border border-border/60 bg-background flex items-center justify-center text-muted-foreground">
                    <ExternalLink className="size-3.5" />
                  </span>
                </div>
              </div>

              {/* Capa 21:9 Full-Bleed (Sem moldura colorida ao redor) */}
              {bannerUrl && (
                <div className="w-full aspect-21/9 overflow-hidden bg-muted">
                  <img src={bannerUrl} alt="Capa do App" className="size-full object-cover" />
                </div>
              )}

              {/* Corpo do Preset Vertical Real (Alinhado com /app/:slug & App Studio) */}
              {(() => {
                const isDedicatedVerticalPreset =
                  activePresetKey === "wowbook_salons" ||
                  activePresetKey === "auto_workshop" ||
                  activePresetKey === "real_estate";
                const nativeTemplateIdMap: Partial<Record<BrandedAppTemplateId, string>> = {
                  tourism_cvc: "tpl_tourism_ota_pro",
                  delivery_ifood: "tpl_delivery_ifood_pro",
                  services_agenda: "tpl_beauty_clinic_pro",
                  digital_magazine: "tpl_editorial_magazine_pro",
                  news_portal: "tpl_editorial_magazine_pro",
                  ecommerce_retail: "tpl_waesy_super_vitrine",
                };
                const matchedTpl = isDedicatedVerticalPreset
                  ? undefined
                  : BRANDED_APP_NATIVE_TEMPLATES.find(
                      (t) => t.id === nativeTemplateIdMap[baseTemplateId],
                    );
                const presetSections = buildDefaultSectionsForVerticalPreset(
                  "preview",
                  activePresetKey,
                  previewNicheFeatures,
                );
                const displaySections = isDedicatedVerticalPreset
                  ? presetSections.filter((s) => s.section_type !== "banner_carousel" && s.section_type !== "infinite_feed")
                  : (matchedTpl?.sections?.slice(1, 4) || presetSections.slice(1, 4));
                const heroSec = matchedTpl?.sections?.[0];
                const defaultTabs = buildDefaultTabsForVerticalPreset(
                  activePresetKey,
                  previewNicheFeatures,
                )
                  .filter((t) => t.enabled && t.show_in_bottom_nav)
                  .slice(0, 4);
                const presetBadgeLabel =
                  activePresetKey === "wowbook_salons"
                    ? "WowBook"
                    : activePresetKey === "auto_workshop"
                      ? "Oficina & Auto"
                      : activePresetKey === "real_estate"
                        ? "Imobiliária"
                        : matchedTpl?.badge || categoryLabel;
                const heroBadgeText = isDedicatedVerticalPreset
                  ? nicheCopy.heroBadge
                  : heroSec?.config?.badge || nicheCopy.heroBadge;
                const heroTitleText =
                  tagline ||
                  (isDedicatedVerticalPreset ? nicheCopy.heroTitle : heroSec?.title || nicheCopy.heroTitle);
                const heroSubtitleText =
                  bio ||
                  (isDedicatedVerticalPreset
                    ? nicheCopy.heroSubtitle
                    : heroSec?.config?.subtitle || nicheCopy.heroSubtitle);
                const heroCtaText = isDedicatedVerticalPreset
                  ? nicheCopy.heroCtaLabel
                  : heroSec?.config?.ctaLabel || nicheCopy.heroCtaLabel;

                return (
                  <>
                    <div className="p-4 space-y-4">
                      {/* Hero Principal sincronizado com a vertical */}
                      <div className="rounded-xl bg-muted/30 p-4 space-y-3">
                        <Badge
                          variant="secondary"
                          className="text-2xs"
                          style={{
                            backgroundColor: effectiveSecondary,
                            color: effectivePrimary,
                          }}
                        >
                          {heroBadgeText}
                        </Badge>
                        <div className="space-y-1">
                          <h4 style={headingStyle} className="text-sm font-semibold text-foreground">
                            {heroTitleText}
                          </h4>
                          <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
                            {heroSubtitleText}
                          </p>
                        </div>
                        <div
                          className="h-10 px-4 rounded-xl inline-flex items-center justify-center text-xs font-semibold text-primary-foreground waesy-dyn-bg"
                          style={{ "--dyn-bg": effectivePrimary } as React.CSSProperties}
                        >
                          {heroCtaText}
                        </div>
                      </div>

                      {/* Seções Reais do Preset + Ofertas */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-foreground truncate">
                            {displaySections[0]?.title || "Destaques do App"}
                          </span>
                          <span className="text-xs text-muted-foreground shrink-0">
                            {activeProducts.length > 0 ? `${activeProducts.length} itens` : presetBadgeLabel}
                          </span>
                        </div>
                        {activeProducts.length > 0 ? (
                          <div className="divide-y divide-border/60 border border-border/50 rounded-xl px-3">
                            {activeProducts.slice(0, 3).map((prod, i) => (
                              <div
                                key={`app-prod-${i}`}
                                className="py-2 flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-foreground truncate">{prod.name}</p>
                                  <p className="text-xs text-muted-foreground truncate">
                                    {prod.description || categoryLabel}
                                  </p>
                                </div>
                                <span
                                  className="text-xs font-mono font-semibold shrink-0 waesy-dyn-fg"
                                  style={{ "--dyn-fg": effectivePrimary } as React.CSSProperties}
                                >
                                  {prod.price_cents > 0
                                    ? (prod.price_cents / 100).toLocaleString("pt-BR", {
                                        style: "currency",
                                        currency: "BRL",
                                      })
                                    : "Consultar"}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {displaySections.slice(0, 3).map((sec, idx) => (
                              <div
                                key={`sec-prev-${idx}`}
                                className="px-3 py-2 rounded-xl bg-muted/25 flex items-center justify-between gap-2"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  {sec.section_type === "specialist_team_grid" ? (
                                    <Users className="size-3.5 text-muted-foreground shrink-0" />
                                  ) : sec.section_type === "featured_services" ||
                                    sec.section_type === "booking_calendar" ? (
                                    <Calendar className="size-3.5 text-muted-foreground shrink-0" />
                                  ) : (
                                    <LayoutGrid className="size-3.5 text-muted-foreground shrink-0" />
                                  )}
                                  <span className="text-xs font-medium text-foreground truncate">
                                    {sec.title}
                                  </span>
                                </div>
                                <span className="text-2xs text-muted-foreground shrink-0">
                                  {sec.section_type === "reviews_showcase"
                                    ? "Sem avaliações"
                                    : sec.section_type === "featured_services"
                                      ? "Catálogo"
                                      : sec.section_type === "specialist_team_grid"
                                        ? "Equipe"
                                        : "Seção"}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Barra Inferior Real de Abas do App Próprio */}
                    <div className="px-3 py-2 bg-background border-t border-border/60 grid grid-cols-4 gap-1 text-2xs font-semibold text-muted-foreground"> {/* design-lint-ignore DL-29 reason:"Grade compacta intencional de calendario, swatches, barra inferior ou controles do editor" expiry:"2027-12-31" */}
                      {defaultTabs.map((tab, idx) => (
                        <span
                          key={tab.id}
                          className={cn(
                            "flex flex-col items-center justify-center gap-1 py-1 rounded-lg truncate",
                            idx === 0 && "font-bold",
                          )}
                          style={idx === 0 ? { color: effectivePrimary } : undefined}
                        >
                          {renderPreviewTabIcon(tab.kind)}
                          <span className="truncate max-w-full">{tab.label}</span>
                        </span>
                      ))}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        )}

        {surface === "biolink" && (
          <div
            style={{ height: `${scaledHeight}px` }}
            className="w-full flex justify-center overflow-hidden"
          >
            <div
              ref={deviceFrameRef}
              style={{
                width: `${MOBILE_STAGE_WIDTH}px`,
                transform: activeScale < 1 ? `scale(${activeScale})` : undefined,
                transformOrigin: "top center",
                ...fontStyle,
              }}
              className={cn(
                "border border-border bg-background overflow-hidden shrink-0",
                moodboardStyle === "minimalista" || moodboardStyle === "tecnologico"
                  ? "rounded-2xl"
                  : moodboardStyle === "editorial"
                    ? "rounded-xl"
                    : "rounded-3xl",
              )}
            >
              <div className="px-4 py-3 bg-muted/50 border-b border-border/60 flex items-center justify-between gap-2">
                <span className="text-xs font-mono text-muted-foreground truncate">
                  {previewHost}/@{slug}
                </span>
                <Badge variant="outline" className="text-xs shrink-0">
                  Bio Link
                </Badge>
              </div>

              <div className="p-5 space-y-5 text-center">
                <div className="flex flex-col items-center space-y-3">
                  <div className="size-20 rounded-full bg-muted/40 flex items-center justify-center overflow-hidden">
                    {logoUrl ? (
                      <img src={logoUrl} alt={name || "Logo"} className="size-full object-cover" />
                    ) : (
                      <span className="text-xl font-bold text-foreground">
                        {name ? name.charAt(0).toUpperCase() : "W"}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-foreground">
                      {name || "Nome da Sua Empresa"}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {tagline || categoryLabel}
                    </p>
                  </div>
                  {bio && (
                    <p className="text-xs text-muted-foreground whitespace-pre-line break-words leading-relaxed max-w-xs">
                      {bio}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  {biolinkItems.map((link) => {
                    const Icon =
                      link.icon === "whatsapp"
                        ? Phone
                        : link.icon === "instagram"
                        ? Instagram
                        : link.icon === "globe"
                        ? Globe
                        : link.icon === "map"
                        ? MapPin
                        : Store;
                    return (
                      <div
                        key={link.id}
                        className={cn(
                          "w-full h-11 px-4 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold",
                          link.highlight
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted/50 text-foreground"
                        )}
                        style={
                          link.highlight && brandColors.primary
                            ? { backgroundColor: brandColors.primary }
                            : undefined
                        }
                      >
                        <span className="flex items-center gap-3 truncate">
                          <Icon className="size-4 shrink-0" />
                          <span className="truncate">{link.title}</span>
                        </span>
                        <ExternalLink className="size-3.5 opacity-70 shrink-0" />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {surface === "marketplace" && (
          <div
            style={{ height: viewportMode === "desktop" ? `${scaledHeight}px` : undefined }}
            className="w-full flex justify-center overflow-hidden"
          >
          <div
            ref={viewportMode === "desktop" ? deviceFrameRef : undefined}
            style={
              viewportMode === "desktop"
                ? {
                    width: `${DESKTOP_STAGE_WIDTH}px`,
                    transform: activeScale < 1 ? `scale(${activeScale})` : undefined,
                    transformOrigin: "top center",
                    ...fontStyle,
                  }
                : fontStyle
            }
            className="w-full rounded-2xl border border-border bg-card overflow-hidden shrink-0"
          >
            {bannerUrl && (
              <div className="w-full aspect-21/9 bg-muted overflow-hidden border-b border-border/40">
                <img src={bannerUrl} alt="Capa da Empresa" className="size-full object-cover select-none" />
              </div>
            )}
            <div className="p-4 sm:p-5 bg-card border-b border-border/40">
              <div className="flex items-center justify-between gap-4">
                <div className="size-16 rounded-xl bg-muted/40 p-2 overflow-hidden flex items-center justify-center shrink-0">
                  {logoUrl ? (
                    <img src={logoUrl} alt={name || "Logo"} className="max-w-full max-h-full object-contain select-none" />
                  ) : (
                    <div className="size-full bg-foreground text-background flex items-center justify-center font-semibold text-xl select-none rounded-lg">
                      {name ? name.charAt(0).toUpperCase() : "E"}
                    </div>
                  )}
                </div>
                <Badge className="bg-primary/10 text-primary border-primary/20 text-xs font-medium gap-1 rounded-xl">
                  <CategoryIcon className="size-3" />
                  <span>{categoryLabel}</span>
                </Badge>
              </div>
            </div>

            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold text-base text-foreground tracking-tight truncate">
                      {name || "Nome da Sua Empresa"}
                    </h3>
                    <ShieldCheck className="size-4 text-primary" />
                  </div>
                  <span className="text-xs font-mono text-muted-foreground block truncate">
                    @{slug}
                  </span>
                </div>

                <Badge variant="secondary" className="text-xs font-medium gap-1 shrink-0 rounded-xl">
                  <ShieldCheck className="size-3" />
                  <span>Ativo</span>
                </Badge>
              </div>

              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <MapPin className="size-3 text-primary shrink-0" />
                <span>{city || "Cidade"}, {state}</span>
                {formattedAddress && <span className="truncate">• {formattedAddress}</span>}
              </p>

              {bio && (
                <p className="text-xs text-muted-foreground whitespace-pre-line break-words leading-relaxed">
                  {bio}
                </p>
              )}

              <div className="pt-2 border-t border-border/40 flex items-center justify-between gap-2">
                <span className="text-xs font-mono text-muted-foreground">
                  {phone || "Telefone não informado"}
                </span>
                <div className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold">
                  WhatsApp
                </div>
              </div>

              <div className="pt-1 flex items-center gap-4 text-xs font-semibold text-muted-foreground border-t border-border/30">
                {(
                  [
                    { id: "vitrine", label: "Vitrine" },
                    { id: "sobre", label: "Sobre & DNA" },
                    { id: "posts", label: "Posts" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMarketplaceTab(tab.id)}
                    className={cn(
                      "h-11 min-h-11 inline-flex items-center px-1 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xs",
                      marketplaceTab === tab.id
                        ? "text-foreground border-b-2 border-primary"
                        : "hover:text-foreground"
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {marketplaceTab === "vitrine" && activeProducts.length > 0 && (
                <div className="space-y-2 pt-1">
                  {activeProducts.slice(0, 3).map((p, i) => (
                    <div key={`mkt-prod-${i}`} className="p-2 rounded-lg bg-muted/40 flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-foreground truncate">{p.name}</span>
                      <span className="font-mono font-semibold text-primary shrink-0">
                        {p.price_cents > 0
                          ? (p.price_cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
                          : "Sob consulta"}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {marketplaceTab === "sobre" && (
                <div className="space-y-2 pt-1 text-xs text-muted-foreground">
                  {aiResult?.brand_dna?.positioning_statement && (
                    <p className="text-foreground">{aiResult.brand_dna.positioning_statement}</p>
                  )}
                  {aiResult?.brand_dna?.tone_of_voice && (
                    <p>Tom de voz: <strong className="text-foreground">{aiResult.brand_dna.tone_of_voice}</strong></p>
                  )}
                  {!aiResult?.brand_dna?.positioning_statement && !aiResult?.brand_dna?.tone_of_voice && (
                    <p>DNA da marca exibido após a importação.</p>
                  )}
                </div>
              )}

              {marketplaceTab === "posts" && (
                <div className="pt-1">
                  {aiResult?.captured_posts && aiResult.captured_posts.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {aiResult.captured_posts.slice(0, 3).map((post, i) => (
                        <div key={`mkt-post-${i}`} className="aspect-square rounded-lg overflow-hidden bg-muted">
                          <img src={post.imageUrl} alt={post.title || "Post"} className="size-full object-cover" />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">Nenhum post capturado.</p>
                  )}
                </div>
              )}
            </div>
          </div>
          </div>
        )}
      </div>
    </div>
  );
}
