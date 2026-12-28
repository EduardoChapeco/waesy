import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  House,
  SquaresFour,
  MagnifyingGlass,
  Briefcase,
  ClipboardText,
  UserCircle,
  Info,
  ShoppingBag,
  ShareNetwork,
  ShieldCheck,
  MapPin,
  Storefront,
  ArrowSquareOut,
  Ticket,
  ChatCircleDots,
  Newspaper,
  BookOpen,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/state/states";
import { CartSheet } from "@/components/commerce/cart-sheet";
import { ProductModifiersModal, type SelectedModifier } from "@/components/pos/product-modifiers-modal";
import { ProductAiSdrChat } from "@/components/commerce/product-ai-sdr-chat";
import { BrandedAppBottomNav } from "@/components/branded-app/BrandedAppBottomNav";
import { BrandedAppUnitSwitcherBar } from "@/components/branded-app/BrandedAppUnitSwitcherBar";
import type { BrandedAppUnitSummaryDTO } from "@/types/branded-app";
const TicketPurchaseModal = lazy(() =>
  import("@/components/eventos/ticket-purchase-modal").then((m) => ({
    default: m.TicketPurchaseModal,
  })),
);
const TravelQuoteModal = lazy(() =>
  import("@/components/tourism/travel-quote-modal").then((m) => ({
    default: m.TravelQuoteModal,
  })),
);
const AdvancedStoryViewer = lazy(() =>
  import("@/components/stories/advanced-story-viewer").then((m) => ({
    default: m.AdvancedStoryViewer,
  })),
);
import { TourismDynamicSearchPanel } from "@/components/tourism/tourism-dynamic-search-panel";
import { CorporateVollConciergeView } from "@/components/tourism/corporate-voll-concierge-view";
import { LeadFormRenderer } from "@/components/leads/lead-form-renderer";
import { EventHorizontalCard } from "@/components/events/EventHorizontalCard";
import { AppInstallDrawer } from "@/components/branded-app/app-install-drawer";
import { WaesyNewsPortal } from "@/components/news/waesy-news-portal";
import { DigitalMagazineReader } from "@/components/news/digital-magazine-reader";
import {
  AppSectionsRenderer,
  BrandedProductItemCard,
  ClassifiedPortfolioCard,
  ServiceBookingCard,
} from "@/components/branded-app/app-sections-renderer";
import { AppClientPortalTab } from "@/components/branded-app/app-client-portal-tab";
import { AppDirectChatDrawer } from "@/components/branded-app/app-direct-chat-drawer";
import { AppCompanyInfoTab } from "@/components/branded-app/app-company-info-tab";
import { AppServiceBookingSheet } from "@/components/branded-app/app-service-booking-sheet";
import { AppProductDetailDrawer } from "@/components/branded-app/app-product-detail-drawer";
import {
  AppItemDetailDrawer,
  type BrandedAppInspectedEntity,
} from "@/components/branded-app/app-item-detail-drawer";
import { StoreAnalyticsInjector } from "@/components/analytics/StoreAnalyticsInjector";
import { HotFlameAvatar } from "@/components/branded-app/hot-flame-avatar";
import { AppHotOfferDetailSheet } from "@/components/branded-app/app-hot-offer-detail-sheet";
import { AppCheckoutSheet } from "@/components/branded-app/app-checkout-sheet";
import { getPublicHotOfferByIdFn } from "@/services/hot-offers.functions";
import { getClientStorePortalSummaryFn } from "@/services/branded-app.functions";
import { applyToBrandedAppJobFn } from "@/services/branded-app-portal-actions.functions";
import { resolveCommercialOperatingModel } from "@/lib/niches/niche-ssot";
import {
  resolveBrandedAppNicheTaxonomy,
  type PortalModuleKey,
} from "@/lib/branded-app-niche-taxonomy";
import { isBlockedGlobalWaesyUrl, isVideoMediaUrl, sanitizeBrandedAppHref } from "@/lib/branded-app-links";
import { AppContextualAuthCard } from "@/components/branded-app/app-contextual-auth-card";
import type { HotOfferDTO, HotFlameStyle } from "@/lib/tourism/hot-offer-sanitizer";
import { Flame } from "lucide-react";
import { OmniMatchDeckView } from "@/components/branded-app/omni-match-deck-view";
import { getMatchDeckBatchFn } from "@/services/match-engine.functions";
import { formatMoney } from "@/lib/money";
import {
  computeBrandedAppCssVars,
  normalizeAppHeaderStyleToChromeVariant,
  resolveRuntimeAppThemeTokens,
} from "@/lib/branded-app-studio-themes";
import { AppThemeScope } from "@/features/branded-app/theme/AppThemeScope";
import { AppChromeHeader } from "@/features/branded-app/runtime/chrome/AppChromeHeader";
import { AppThemeConfigSchema } from "@/features/branded-app/model/app-document.schema";
import { addToCart } from "@/services/cart.functions";
import { useCartContext } from "@/lib/cart-context";
import { cn } from "@/lib/utils";
import type {
  AppNavTabConfig,
  BrandedAppRuntimeBundleDTO,
  BrandedAppSelectedTarget,
} from "@/types/branded-app";

export interface BrandedAppShellProps {
  bundle: BrandedAppRuntimeBundleDTO;
  isPreview?: boolean;
  builderMode?: boolean;
  controlledTabId?: string;
  onTabChange?: (tabId: string) => void;
  controlledCity?: string | null;
  selectedSectionId?: string | null;
  selectedTarget?: BrandedAppSelectedTarget;
}

function renderTabIcon(kind: AppNavTabConfig["kind"], className?: string) {
  switch (kind) {
    case "home":
      return <House className={className} weight="bold" />;
    case "catalog":
      return <SquaresFour className={className} weight="bold" />;
    case "quoter":
      return <MagnifyingGlass className={className} weight="bold" />;
    case "corporate":
      return <Briefcase className={className} weight="bold" />;
    case "forms":
      return <ClipboardText className={className} weight="bold" />;
    case "client_portal":
    case "profile":
      return <UserCircle className={className} weight="bold" />;
    case "jobs":
      return <Briefcase className={className} weight="bold" />;
    case "news":
      return <Newspaper className={className} weight="bold" />;
    case "magazine":
      return <BookOpen className={className} weight="bold" />;
    case "about":
      return <Info className={className} weight="bold" />;
    case "field_rep":
      return <Briefcase className={className} weight="bold" />;
    case "omni_match":
      return <Flame className={className} />;
    default:
      return <SquaresFour className={className} weight="bold" />;
  }
}

export function BrandedAppShell({
  bundle,
  isPreview = false,
  builderMode = false,
  controlledTabId,
  onTabChange,
  controlledCity,
  selectedSectionId = null,
  selectedTarget = null,
}: BrandedAppShellProps) {
  const { store: rawStore, appConfig, sections, categories, leadForms } = bundle;
  const availableUnits = useMemo<BrandedAppUnitSummaryDTO[]>(
    () => (Array.isArray(bundle.units) ? bundle.units : []),
    [bundle.units],
  );
  const [activeUnitId, setActiveUnitId] = useState<string | null>(() => {
    if (availableUnits.length === 0) return null;
    if (typeof window !== "undefined") {
      const unitParam = new URLSearchParams(window.location.search).get("unidade");
      if (unitParam) {
        const match = availableUnits.find(
          (u) => u.slug === unitParam || u.id === unitParam,
        );
        if (match) return match.id;
      }
      try {
        const saved = sessionStorage.getItem(`waesy_app_unit:${rawStore.id}`);
        if (saved && availableUnits.some((u) => u.id === saved)) return saved;
      } catch {}
    }
    return availableUnits[0]?.id || null;
  });

  const activeUnit = useMemo<BrandedAppUnitSummaryDTO | null>(
    () => availableUnits.find((u) => u.id === activeUnitId) || availableUnits[0] || null,
    [availableUnits, activeUnitId],
  );

  // Sobrepõe o perfil real da unidade selecionada sobre o store & catálogo (Multi-Vitrine real)
  const store = useMemo(() => {
    if (!activeUnit || availableUnits.length <= 1) return rawStore;
    const unitAddress = [activeUnit.street, activeUnit.number, activeUnit.neighborhood]
      .filter(Boolean)
      .join(", ");
    return {
      ...rawStore,
      name: activeUnit.label || rawStore.name,
      logo_url: activeUnit.logo_url || rawStore.logo_url,
      banner_url: activeUnit.cover_url || rawStore.banner_url,
      description: activeUnit.description || rawStore.description,
      whatsapp: activeUnit.whatsapp_number || rawStore.whatsapp,
      phone: activeUnit.whatsapp_number || rawStore.phone,
      address: unitAddress || rawStore.address,
      city: activeUnit.city || rawStore.city,
      state: activeUnit.state || rawStore.state,
      settings: {
        ...(rawStore.settings || {}),
        ...(activeUnit.working_hours ? { working_hours: activeUnit.working_hours } : {}),
        allow_delivery: activeUnit.accepts_delivery !== false,
        allow_pickup: activeUnit.accepts_pickup !== false,
      },
    };
  }, [rawStore, activeUnit, availableUnits.length]);

  const effectiveBundle = useMemo(() => {
    if (!activeUnit || availableUnits.length <= 1) return bundle;
    const overridesForUnit = bundle.unitOverrides?.[activeUnit.id] || {};
    const invForUnit = activeUnit.inventory_location_id
      ? bundle.unitInventories?.[activeUnit.inventory_location_id]
      : undefined;

    const nowMs = Date.now();
    const mappedProducts = (bundle.products || [])
      .filter((p: any) => {
        const ov = overridesForUnit[p.id];
        if (!ov) return true;
        if (ov.is_available === false) return false;
        if (ov.paused_until && new Date(ov.paused_until).getTime() > nowMs) return false;
        return true;
      })
      .map((p: any) => {
        const ov = overridesForUnit[p.id];
        const unitStock = invForUnit ? invForUnit[p.id] : undefined;
        return {
          ...p,
          ...(ov?.price_override_cents != null
            ? { priceCents: ov.price_override_cents, price_cents: ov.price_override_cents }
            : {}),
          ...(typeof unitStock === "number" ? { unitStockQty: unitStock } : {}),
        };
      });

    return {
      ...bundle,
      store,
      products: mappedProducts,
    };
  }, [bundle, store, activeUnit, availableUnits.length]);

  const handleSelectAppUnit = useCallback(
    (unit: BrandedAppUnitSummaryDTO) => {
      if (unit.is_franchise && unit.store_slug && unit.store_slug !== rawStore.slug) {
        if (typeof window !== "undefined") {
          window.location.href = `/app/${encodeURIComponent(unit.store_slug)}`;
        }
        return;
      }
      setActiveUnitId(unit.id);
      if (typeof window !== "undefined") {
        try {
          sessionStorage.setItem(`waesy_app_unit:${rawStore.id}`, unit.id);
          const url = new URL(window.location.href);
          url.searchParams.set("unidade", unit.slug);
          window.history.replaceState({}, "", url.toString());
        } catch {}
      }
      toast.success(`Vitrine alterada para ${unit.label}`);
    },
    [rawStore.id, rawStore.slug],
  );
  const queryClient = useQueryClient();
  const taxonomy = useMemo(
    () => resolveBrandedAppNicheTaxonomy(appConfig.template_id, store.primary_niche_id),
    [appConfig.template_id, store.primary_niche_id],
  );
  const { globalCarts, setCartData, setIsCartOpen } = useCartContext();
  const [directChatOpen, setDirectChatOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const urlAccessParams = useMemo(() => {
    if (isPreview || typeof window === "undefined") {
      return { token: null as string | null, code: null as string | null };
    }
    const qs = new URLSearchParams(window.location.search);
    const token = (qs.get("token") || qs.get("magic_token") || "").trim() || null;
    const code = (qs.get("codigo") || qs.get("code") || "").trim() || null;
    return { token, code };
  }, [isPreview]);

  const storageKey = `waesy_app_portal_token:${store.id}`;
  const [portalAccessToken, setPortalAccessToken] = useState<string | null>(() => {
    if (urlAccessParams.token?.trim()) return urlAccessParams.token.trim();
    if (typeof window !== "undefined") {
      try {
        return sessionStorage.getItem(storageKey) || null;
      } catch {}
    }
    return null;
  });

  const { data: portalClient, isLoading: isLoadingPortal } = useQuery({
    queryKey: ["client-store-portal", store.id, portalAccessToken || "session"],
    queryFn: () =>
      getClientStorePortalSummaryFn({
        data: { storeId: store.id, accessToken: portalAccessToken || undefined },
      }),
    enabled: !isPreview,
    staleTime: 1000 * 60,
  });

  const commercialModel = useMemo(
    () => resolveCommercialOperatingModel(store.settings),
    [store.settings],
  );

  const isB2BGated = useMemo(() => {
    if (commercialModel === "distribuidora_b2b_rota") return true;
    if (store.settings?.is_b2b_distributor) return true;
    return (bundle.collections || []).some(
      (c: any) => c.visibility_scope === "b2b_restricted",
    );
  }, [commercialModel, store.settings, bundle.collections]);

  const isAuthenticatedClient = !isPreview && Boolean(portalClient?.authenticated);
  const clientPriceTableName = !isPreview ? portalClient?.assignedPriceTable?.name || null : null;
  const isFieldRep = Boolean(
    !isPreview &&
      portalClient?.authMode === "account" &&
      portalClient?.staffRole &&
      ["owner", "admin", "manager", "seller"].includes(portalClient.staffRole),
  );

  const activeTabs = useMemo(() => {
    const rawTabs =
      Array.isArray(appConfig.navigation_tabs) && appConfig.navigation_tabs.length > 0
        ? [...appConfig.navigation_tabs]
        : [
            { id: "home", label: "Início", icon: "Home", kind: "home" as const, enabled: true, order: 0, show_in_bottom_nav: true },
            { id: "catalogo", label: taxonomy.catalogTabLabel, icon: "LayoutGrid", kind: "catalog" as const, enabled: true, order: 1, show_in_bottom_nav: true },
            { id: "minha_area", label: taxonomy.portalTabLabel, icon: "User", kind: "client_portal" as const, enabled: true, order: 2, show_in_bottom_nav: true },
            { id: "empresa", label: "Empresa", icon: "Info", kind: "about" as const, enabled: true, order: 3, show_in_bottom_nav: true },
          ];

    if (isFieldRep && !rawTabs.some((t) => t.kind === "field_rep" || t.id === "campo")) {
      rawTabs.push({
        id: "campo",
        label: "Modo Campo",
        icon: "Briefcase",
        kind: "field_rep" as const,
        enabled: true,
        order: 99,
        show_in_bottom_nav: true,
      });
    }

    return rawTabs
      .filter((t) => t.enabled !== false)
      .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  }, [appConfig.navigation_tabs, isFieldRep, taxonomy]);

  const bottomTabs = useMemo(
    () =>
      activeTabs
        .filter((t) => {
          if (t.show_in_bottom_nav === false) return false;
          // "Minha Área" só aparece na barra inferior quando o cliente estiver autenticado
          // (ou durante edição no Construtor para permitir configurar a aba).
          if (t.kind === "client_portal" && !isAuthenticatedClient && !builderMode) {
            return false;
          }
          return true;
        })
        .slice(0, 5),
    [activeTabs, isAuthenticatedClient, builderMode],
  );

  const [activeTabId, setActiveTabId] = useState<string>(() => {
    if (!isPreview && typeof window !== "undefined") {
      const qs = new URLSearchParams(window.location.search);
      const requestedTab = qs.get("tab")?.trim().toLowerCase();
      if (requestedTab) {
        const directMatch = activeTabs.find((t) => t.id.toLowerCase() === requestedTab);
        if (directMatch) return directMatch.id;
        const aliasMap: Record<string, AppNavTabConfig["kind"]> = {
          inicio: "home",
          home: "home",
          catalogo: "catalog",
          catalog: "catalog",
          produtos: "catalog",
          servicos: "catalog",
          cotar: "quoter",
          quoter: "quoter",
          corporativo: "corporate",
          corporate: "corporate",
          formularios: "forms",
          forms: "forms",
          conta: "client_portal",
          portal: "client_portal",
          minha_area: "client_portal",
          perfil: "profile",
          profile: "profile",
          vagas: "jobs",
          empregos: "jobs",
          jobs: "jobs",
          noticias: "news",
          blog: "news",
          news: "news",
          empresa: "about",
          sobre: "about",
          match: "omni_match",
          omnimatch: "omni_match",
          descobrir: "omni_match",
        };
        const targetKind = aliasMap[requestedTab];
        const kindMatch = targetKind ? activeTabs.find((t) => t.kind === targetKind) : undefined;
        if (kindMatch) return kindMatch.id;
      }
      if (qs.get("token") || qs.get("magic_token") || qs.get("codigo") || qs.get("code")) {
        const portalTab = activeTabs.find((t) => t.kind === "client_portal");
        if (portalTab) return portalTab.id;
      }
    }
    return activeTabs[0]?.id || "home";
  });

  const activeTab = useMemo(
    () => activeTabs.find((t) => t.id === activeTabId) || activeTabs[0],
    [activeTabs, activeTabId],
  );
  const [tourismChannel, setTourismChannel] = useState<string>("pacotes");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogCategoryId, setCatalogCategoryId] = useState<string>("todas");
  const [selectedFormId, setSelectedFormId] = useState<string>(leadForms[0]?.id || "");
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [quoteDestination, setQuoteDestination] = useState("");
  const [quotePrefill, setQuotePrefill] = useState<any | null>(null);
  const [modifierProduct, setModifierProduct] = useState<any | null>(null);
  const [inspectedProduct, setInspectedProduct] = useState<any | null>(null);
  const [inspectedEntity, setInspectedEntity] = useState<BrandedAppInspectedEntity | null>(null);
  const [inspectedJob, setInspectedJob] = useState<any | null>(null);
  const [jobCandidateName, setJobCandidateName] = useState("");
  const [jobCandidateEmail, setJobCandidateEmail] = useState("");
  const [jobCandidatePhone, setJobCandidatePhone] = useState("");
  const [jobResumeUrl, setJobResumeUrl] = useState("");
  const [jobCoverLetter, setJobCoverLetter] = useState("");
  const [bookingService, setBookingService] = useState<any | null>(null);
  const [ticketModalState, setTicketModalState] = useState<{ event: any; lot: any } | null>(null);
  const [inAppCheckoutOpen, setInAppCheckoutOpen] = useState(false);
  const [portalInitialModule, setPortalInitialModule] = useState<PortalModuleKey | null>(null);
  const [visitorCity, setVisitorCity] = useState<string | null>(() => {
    if (controlledCity !== undefined) return controlledCity;
    if (typeof window !== "undefined") {
      const qsCity = new URLSearchParams(window.location.search).get("city")?.trim();
      if (qsCity) return qsCity;
      try {
        const storedGeo = window.localStorage.getItem("waesy_client_geo");
        if (storedGeo) {
          const parsed = JSON.parse(storedGeo);
          if (parsed?.city) return String(parsed.city);
        }
      } catch {}
    }
    return null;
  });

  const storeStories = useMemo(() => bundle.stories || [], [bundle.stories]);
  const storeHotOffers = useMemo(() => bundle.hotOffers || [], [bundle.hotOffers]);

  const [isStoryViewerOpen, setIsStoryViewerOpen] = useState(false);
  const [selectedHotOffer, setSelectedHotOffer] = useState<HotOfferDTO | null>(null);
  const [isOfferSheetOpen, setIsOfferSheetOpen] = useState(false);

  const [visitorSessionId] = useState<string>(() => {
    if (typeof window !== "undefined") {
      try {
        let sid = localStorage.getItem("waesy_visitor_session_id");
        if (!sid) {
          sid = "vs_" + Math.random().toString(36).substring(2, 12) + "_" + Date.now().toString(36);
          localStorage.setItem("waesy_visitor_session_id", sid);
        }
        return sid;
      } catch {}
    }
    return "vs_temp_" + Date.now().toString(36);
  });

  const { data: matchBatch } = useQuery({
    queryKey: ["omni-match-batch", store.id, visitorSessionId],
    queryFn: () =>
      getMatchDeckBatchFn({
        data: {
          storeSlug: store.slug,
          visitorSessionId,
          limit: 15,
        },
      }),
    enabled: activeTab?.kind === "omni_match",
    staleTime: 1000 * 60 * 5,
  });

  const storyGroups = useMemo<any[]>(() => {
    if (storeStories.length === 0) return [];
    return [
      {
        groupId: `store-${store.id}`,
        entityType: "store" as const,
        entityId: store.id,
        entityName: store.name,
        entityAvatarUrl: appConfig.logo_square_url || store.logo_url || null,
        isFollowing: false,
        isOfficialAmbassador: false,
        isSponsored: false,
        niche: store.primary_niche_id || "tourism",
        hasUnseenStories: false,
        store_id: store.id,
        store_name: store.name,
        store_avatar_url: appConfig.logo_square_url || store.logo_url || null,
        store_slug: store.slug,
        stories: storeStories.map((s: any) => ({
          id: s.id,
          store_id: store.id,
          author_profile_id: s.author_profile_id || null,
          creator_id: s.creator_id || null,
          media_url: s.media_url,
          link_url: s.link_url || null,
          link_cta: s.link_cta || s.link_label || "Ver Descrição da Oferta",
          story_kind: s.story_kind || "standard",
          hot_offer_id: s.hot_offer_id || null,
          source_proposal_id: s.source_proposal_id || null,
          offer_badge_label: s.offer_badge_label || null,
          offer_price_cents: s.offer_price_cents != null ? Number(s.offer_price_cents) : null,
          flame_style: s.flame_style || "pixel_fire",
          duration_seconds: s.duration_seconds || 8,
          is_long_format: Boolean(s.is_long_format),
          niche: store.primary_niche_id || "tourism",
          hashtags: [],
        })),
      },
    ];
  }, [storeStories, store.id, store.name, store.slug, store.logo_url, store.primary_niche_id, appConfig.logo_square_url]);

  const hasHotOfferStory = useMemo(
    () => storeStories.some((s: any) => s.story_kind === "hot_offer" || s.story_kind === "hot_black" || s.hot_offer_id),
    [storeStories]
  );

  const activeFlameStyle: HotFlameStyle = useMemo(() => {
    const custom = storeStories.find((s: any) => s.flame_style)?.flame_style;
    if (custom) return custom as HotFlameStyle;
    return hasHotOfferStory ? "pixel_fire" : "instagram_ring";
  }, [storeStories, hasHotOfferStory]);

  const handleOpenInternalOffer = useCallback(
    async (offerIdOrSlug: string) => {
      const trimmed = (offerIdOrSlug || "").trim();
      if (!trimmed) return;
      const foundLocal = storeHotOffers.find(
        (o: any) => o.id === trimmed || o.slug === trimmed
      );
      if (foundLocal) {
        setSelectedHotOffer(foundLocal as HotOfferDTO);
        setIsOfferSheetOpen(true);
        return;
      }
      try {
        const fetched = await getPublicHotOfferByIdFn({
          data: {
            storeSlug: store.slug,
            offerIdOrSlug: trimmed,
          },
        });
        if (fetched) {
          setSelectedHotOffer(fetched);
          setIsOfferSheetOpen(true);
        }
      } catch {
        // Fallback
      }
    },
    [storeHotOffers, store.slug]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const qsOffer = new URLSearchParams(window.location.search).get("offer")?.trim();
    if (qsOffer) {
      void handleOpenInternalOffer(qsOffer);
    }
  }, [handleOpenInternalOffer]);

  useEffect(() => {
    if (controlledTabId) {
      setActiveTabId(controlledTabId);
    }
  }, [controlledTabId]);

  useEffect(() => {
    if (controlledCity !== undefined) {
      setVisitorCity(controlledCity);
    }
  }, [controlledCity]);

  const effectiveCity = controlledCity !== undefined ? controlledCity : (appConfig.city_targeting_enabled ? visitorCity : null);

  const availableCatalogTypes = useMemo(() => {
    const types: Array<{ id: "products" | "services" | "tourism" | "events" | "classifieds"; label: string; count: number }> = [];
    if ((bundle.products || []).length > 0) {
      types.push({ id: "products", label: taxonomy.catalogEntityLabels.products, count: bundle.products.length });
    }
    if ((bundle.services || []).length > 0) {
      types.push({ id: "services", label: taxonomy.catalogEntityLabels.services, count: bundle.services.length });
    }
    if ((bundle.tourismItems || []).length > 0) {
      types.push({ id: "tourism", label: taxonomy.catalogEntityLabels.tourism, count: bundle.tourismItems.length });
    }
    if ((bundle.events || []).length > 0) {
      types.push({ id: "events", label: taxonomy.catalogEntityLabels.events, count: bundle.events.length });
    }
    if ((bundle.classifieds || []).length > 0) {
      types.push({ id: "classifieds", label: taxonomy.catalogEntityLabels.classifieds, count: bundle.classifieds.length });
    }
    return types;
  }, [bundle.products, bundle.services, bundle.tourismItems, bundle.events, bundle.classifieds, taxonomy]);

  const [catalogEntityKind, setCatalogEntityKind] = useState<
    "products" | "services" | "tourism" | "events" | "classifieds"
  >(() => {
    if (appConfig.template_id === "services_agenda" && (bundle.services || []).length > 0) return "services";
    if (appConfig.template_id === "tourism_cvc" && (bundle.tourismItems || []).length > 0 && (bundle.products || []).length === 0) return "tourism";
    if (appConfig.template_id === "events_sympla" && (bundle.events || []).length > 0 && (bundle.products || []).length === 0) return "events";
    return availableCatalogTypes[0]?.id || "products";
  });

  useEffect(() => {
    if (availableCatalogTypes.length === 0) return;
    const exists = availableCatalogTypes.some((t) => t.id === catalogEntityKind);
    if (!exists) {
      setCatalogEntityKind(availableCatalogTypes[0].id);
    }
  }, [availableCatalogTypes, catalogEntityKind]);

  const storeCartItemsCount = useMemo(() => {
    const sc = (globalCarts || []).find((c) => c.storeId === store.id);
    if (!sc?.items) return 0;
    return sc.items.reduce((acc, it) => acc + Number(it.qty || 1), 0);
  }, [globalCarts, store.id]);

  const coverUrl = appConfig.cover_url || store.banner_url;
  const squareLogo = appConfig.logo_square_url || store.logo_url;
  const runtimeTheme = useMemo(
    () => resolveRuntimeAppThemeTokens(appConfig, bundle.brandKit),
    [appConfig, bundle.brandKit],
  );
  const themeColor = runtimeTheme.themeColor;
  const headingFont = runtimeTheme.headingFont;
  const bodyFont = runtimeTheme.bodyFont;

  useEffect(() => {
    if (typeof document === "undefined") return;
    const systemFamilies = new Set([
      "inter",
      "georgia",
      "sans-serif",
      "serif",
      "monospace",
      "system-ui",
    ]);
    const families = [headingFont, bodyFont]
      .map((f) => f.split(",")[0].replace(/['"]/g, "").trim())
      .filter((f) => f.length > 0 && !systemFamilies.has(f.toLowerCase()));
    const uniqueFamilies = Array.from(new Set(families));
    if (uniqueFamilies.length === 0) return;
    const linkId = "waesy-branded-app-brand-fonts";
    let linkEl = document.getElementById(linkId) as HTMLLinkElement | null;
    if (!linkEl) {
      linkEl = document.createElement("link");
      linkEl.id = linkId;
      linkEl.rel = "stylesheet";
      document.head.appendChild(linkEl);
    }
    const qs = uniqueFamilies
      .map((fam) => `family=${fam.replace(/\s+/g, "+")}:wght@400;600;700;800`)
      .join("&");
    const fontUrl = `https://fonts.googleapis.com/css2?${qs}&display=swap`;
    if (linkEl.href !== fontUrl) {
      linkEl.href = fontUrl;
    }
  }, [headingFont, bodyFont]);

  const appFontVars = useMemo(
    () => computeBrandedAppCssVars(runtimeTheme) as React.CSSProperties,
    [runtimeTheme],
  );
  const headerStyle = runtimeTheme.headerStyle || "discovery_greeting";
  const resolvedChromeVariant = useMemo(
    () => normalizeAppHeaderStyleToChromeVariant(headerStyle),
    [headerStyle],
  );
  const resolvedThemeConfig = useMemo(
    () => runtimeTheme.appThemeConfig || AppThemeConfigSchema.parse({}),
    [runtimeTheme.appThemeConfig],
  );
  const bottomNavStyle = runtimeTheme.bottomNavStyle || "floating_pill";
  const hasLeadingHeroSection = useMemo(
    () =>
      sections.some(
        (s) =>
          (s.tab_id || "home") === (activeTab?.id || "home") &&
          s.is_active &&
          (s.section_type === "banner_carousel" ||
            s.section_type === "hero_carousel" ||
            s.section_type === "landing_hero_immersive" ||
            s.section_type === "tourism_quote_hero" ||
            s.section_type === "travel_package_hero" ||
            s.section_type === "metamorphic_banner" ||
            s.section_type === "split_banner" ||
            s.section_type === "chef_special_banner"),
      ),
    [sections, activeTab?.id],
  );

  const handleShareApp = async () => {
    const shareUrl =
      typeof window !== "undefined" ? `${window.location.origin}/app/${store.slug}` : `/app/${store.slug}`;
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: appConfig.app_name,
          text: `Acesse o aplicativo de ${store.name}`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Link do App copiado!");
    } catch {
      toast.error("Não foi possível copiar o link.");
    }
  };

  const { mutate: applyToJobFromShell, isPending: isApplyingJobFromShell } = useMutation({
    mutationFn: () =>
      applyToBrandedAppJobFn({
        data: {
          storeId: store.id,
          jobId: inspectedJob.id,
          candidateName: jobCandidateName.trim(),
          candidateEmail: jobCandidateEmail.trim(),
          candidatePhone: jobCandidatePhone.trim(),
          resumeUrl: jobResumeUrl.trim() || null,
          coverLetter: jobCoverLetter.trim() || null,
        },
      }),
    onSuccess: () => {
      toast.success("Candidatura enviada com sucesso para a empresa!");
      setJobCandidateName("");
      setJobCandidateEmail("");
      setJobCandidatePhone("");
      setJobResumeUrl("");
      setJobCoverLetter("");
      setInspectedJob(null);
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Erro ao enviar candidatura.");
    },
  });

  const switchTab = useCallback(
    (nextTabId: string) => {
      setActiveTabId(nextTabId);
      onTabChange?.(nextTabId);
    },
    [onTabChange],
  );

  const navigateToPortalModule = useCallback(
    (mod: PortalModuleKey) => {
      setPortalInitialModule(mod);
      const portalTab = activeTabs.find((t) => t.kind === "client_portal");
      if (portalTab) {
        setActiveTabId(portalTab.id);
        onTabChange?.(portalTab.id);
      }
    },
    [activeTabs, onTabChange],
  );

  const handleTabClick = (tab: AppNavTabConfig) => {
    if (tab.kind === "external_url" && tab.target_url) {
      const safeTargetUrl = sanitizeBrandedAppHref(tab.target_url, { storeSlug: store.slug });
      if (safeTargetUrl && !isBlockedGlobalWaesyUrl(safeTargetUrl, store.slug)) {
        window.open(safeTargetUrl, "_blank", "noopener,noreferrer");
      }
      return;
    }
    if (tab.kind === "client_portal") {
      setPortalInitialModule(null);
    }
    setActiveTabId(tab.id);
    onTabChange?.(tab.id);
    if (tab.target_category_id) {
      setCatalogCategoryId(tab.target_category_id);
    }
    if (tab.target_form_id) {
      setSelectedFormId(tab.target_form_id);
    }
  };

  const handleConfirmModifiers = async (
    product: any,
    variant: any,
    selectedModifiers: SelectedModifier[],
    notes?: string,
  ) => {
    try {
      const groupedOptions: Record<string, string[]> = {};
      for (const mod of selectedModifiers) {
        if (!groupedOptions[mod.groupId]) groupedOptions[mod.groupId] = [];
        groupedOptions[mod.groupId].push(mod.modifierId);
      }
      if (notes?.trim()) {
        groupedOptions._notes = [notes.trim()];
      }
      const res = await addToCart({
        data: {
          productId: product.id,
          variantId: variant?.id,
          quantity: 1,
          options: Object.keys(groupedOptions).length > 0 ? groupedOptions : undefined,
        },
      });
      if ((res as any)?.status === "error") {
        toast.error((res as any)?.message || "Erro ao adicionar item ao carrinho.");
        return;
      }
      if ((res as any)?.cart) {
        setCartData((res as any).cart);
        setIsCartOpen(true);
      }
      setModifierProduct(null);
      toast.success("Adicionado à sacola!");
    } catch {
      toast.error("Erro ao adicionar item ao carrinho.");
    }
  };

  const filteredCatalogProducts = useMemo(() => {
    return (effectiveBundle.products || []).filter((p: any) => {
      const catOk =
        catalogCategoryId === "todas" || String(p.category_id || "") === String(catalogCategoryId);
      const q = catalogSearch.trim().toLowerCase();
      const searchOk =
        !q ||
        String(p.title || "").toLowerCase().includes(q) ||
        String(p.description || "").toLowerCase().includes(q);
      return catOk && searchOk;
    });
  }, [effectiveBundle.products, catalogCategoryId, catalogSearch]);

  return (
    <AppThemeScope
      theme={resolvedThemeConfig}
      className="min-h-screen flex flex-col waesy-app-font-shell bg-background text-foreground"
    >
      <div
        style={appFontVars}
        data-surface-style={runtimeTheme.surfaceStyle || "clean"}
        data-header-style={headerStyle}
        data-chrome-variant={resolvedChromeVariant}
        className="min-h-screen flex flex-col"
      >
      {!isPreview && (
        <StoreAnalyticsInjector
          storeId={store.id}
          storeSettings={store.settings}
          pageContext={inspectedProduct || inspectedEntity ? "product" : "home"}
          productData={
            inspectedProduct
              ? {
                  id: String(inspectedProduct.id),
                  name: String(inspectedProduct.title || ""),
                  priceCents: Math.round(Number(inspectedProduct.price_cents || inspectedProduct.priceCents || 0)),
                  category: inspectedProduct.category_id ? String(inspectedProduct.category_id) : undefined,
                }
              : inspectedEntity?.item
                ? {
                    id: String(inspectedEntity.item.id),
                    name: String(inspectedEntity.item.title || ""),
                    priceCents: Math.round(
                      Number(
                        inspectedEntity.item.price_cents ||
                          inspectedEntity.item.price_min_cents ||
                          0,
                      ),
                    ),
                    category: inspectedEntity.kind,
                  }
                : undefined
          }
        />
      )}
      {/* 0. Seletor Multi-Vitrine de Lojas / Unidades dentro do App Oficial */}
      {availableUnits.length > 1 && (
        <BrandedAppUnitSwitcherBar
          units={availableUnits}
          activeUnitId={activeUnitId}
          onSelectUnit={handleSelectAppUnit}
          brandName={appConfig.app_name || store.name}
        />
      )}

      {/* 1. Cabeçalho Canônico Unificado (6 Variantes Estruturais via AppChromeHeader) */}
      <div
        className={cn(
          "w-full",
          builderMode && "cursor-pointer",
          builderMode && selectedTarget?.kind === "header"
            ? "outline-2 outline-offset-2 outline-primary"
            : builderMode
              ? "hover:outline-1 hover:outline-primary/40"
              : undefined,
        )}
      >
        <AppChromeHeader
          chrome={{
            variant: resolvedChromeVariant,
            showLogo: true,
            showStoreName: resolvedChromeVariant !== "discovery_greeting",
            showLocation: Boolean(store.city),
            showCover: Boolean(coverUrl) && (resolvedChromeVariant === "cover_profile" || resolvedChromeVariant === "immersive_bleed"),
            showGreeting:
              Boolean((appConfig.settings?.chromeOverrides?.greetingText as string | undefined)?.trim()) ||
              resolvedChromeVariant === "discovery_greeting",
            greetingTemplate:
              (appConfig.settings?.chromeOverrides?.greetingText as string | undefined)?.trim() ||
              (portalClient?.userName ? "Olá, {nome}!" : "Olá!"),
            headlineText:
              (appConfig.settings?.chromeOverrides?.titleText as string | undefined)?.trim() ||
              (resolvedChromeVariant === "discovery_greeting"
                ? appConfig.template_id === "tourism_cvc"
                  ? "Pesquise"
                  : appConfig.app_name || store.name
                : appConfig.app_name || store.name),
            taglineText:
              (appConfig.settings?.chromeOverrides?.taglineText as string | undefined)?.trim() ||
              appConfig.description ||
              store.description ||
              "",
            showSearchTrigger:
              typeof appConfig.settings?.chromeOverrides?.showSearchTrigger === "boolean"
                ? Boolean(appConfig.settings.chromeOverrides.showSearchTrigger)
                : resolvedChromeVariant === "discovery_greeting" &&
                  appConfig.template_id !== "tourism_cvc",
            searchPlaceholder: `Buscar em ${appConfig.app_name || store.name}...`,
            showShareAction: appConfig.settings?.chromeOverrides?.showShareAction !== false,
            showNotificationsAction: false,
            showCartAction:
              storeCartItemsCount > 0 ||
              (appConfig.template_id !== "tourism_cvc" &&
                appConfig.template_id !== "events_sympla"),
            showAvatarAction: false,
            primaryCtaLabel:
              (appConfig.settings?.chromeOverrides?.primaryCtaLabel as string | undefined)?.trim() ||
              (resolvedChromeVariant === "cover_profile" || resolvedChromeVariant === "immersive_bleed"
                ? appConfig.template_id === "tourism_cvc"
                  ? "Cotar Agora"
                  : appConfig.template_id === "services_agenda"
                    ? "Agendar"
                    : "Explorar"
                : undefined),
            primaryCtaAction:
              appConfig.template_id === "tourism_cvc"
                ? { type: "open_sheet", sheetId: "quoter" }
                : { type: "open_sheet", sheetId: "search" },
            overlayOpacity: resolvedChromeVariant === "cover_profile" ? 28 : 48,
          }}
          storeName={appConfig.app_name || store.name}
          storeCity={store.city ? `${store.city}${store.state ? `, ${store.state}` : ""}` : null}
          fallbackLogoUrl={squareLogo}
          fallbackCoverUrl={coverUrl}
          customerFirstName={!isPreview ? portalClient?.userName?.split(" ")[0] || null : null}
          cartCount={storeCartItemsCount}
          assets={{}}
          isSelected={builderMode && selectedTarget?.kind === "header"}
          builderMode={builderMode}
          onShare={handleShareApp}
          onOpenCart={() => setIsCartOpen(true)}
          onOpenSearch={() => {
            const catTab = activeTabs.find((t) => t.kind === "catalog");
            if (catTab) {
              handleTabClick(catTab);
            } else if (appConfig.template_id === "tourism_cvc") {
              setQuoteDestination("");
              setQuotePrefill(null);
              setQuoteModalOpen(true);
            } else if (typeof document !== "undefined") {
              const firstSearch = document.querySelector<HTMLInputElement>(
                'input[type="search"], input[placeholder*="Buscar"], input[placeholder*="destino"]',
              );
              firstSearch?.focus();
              firstSearch?.scrollIntoView({ behavior: "smooth", block: "center" });
            }
          }}
          onAction={() => {
            if (appConfig.template_id === "tourism_cvc") {
              setQuoteDestination("");
              setQuotePrefill(null);
              setQuoteModalOpen(true);
            } else {
              const catTab = activeTabs.find((t) => t.kind === "catalog");
              if (catTab) handleTabClick(catTab);
            }
          }}
        />

        {/* Faixa de utilitários públicos ativos (Stories / Ofertas Quentes / Instalar / Chat Direto) */}
        {(!isPreview && (storeStories.length > 0 || storeHotOffers.length > 0 || appConfig.niche_features.enableInstallPrompt !== false)) && (
          <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-2 border-b border-border/40 bg-background">
            <div className="flex items-center gap-2 min-w-0">
              {storeStories.length > 0 && (
                <HotFlameAvatar
                  logoUrl={squareLogo}
                  storeName={store.name}
                  activeStoriesCount={storeStories.length}
                  hasHotOfferStory={hasHotOfferStory}
                  flameStyle={activeFlameStyle}
                  onClick={() => setIsStoryViewerOpen(true)}
                />
              )}
              {storeHotOffers.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSelectedHotOffer(storeHotOffers[0] as HotOfferDTO);
                    setIsOfferSheetOpen(true);
                  }}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-2 border-warning/50 bg-warning/10 text-foreground hover:bg-warning/20 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
                >
                  <Flame className="size-4 text-warning shrink-0" />
                  <span className="hidden sm:inline">Ofertas Quentes</span>
                  <span className="font-mono text-xs">({storeHotOffers.length})</span>
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <AppInstallDrawer
                storeId={store.id}
                appName={appConfig.app_name}
                shortName={appConfig.short_name}
                logoUrl={squareLogo}
                themeColor={themeColor}
                enablePrompt={appConfig.niche_features.enableInstallPrompt !== false}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => setDirectChatOpen(true)}
                aria-label="Abrir chat direto com a empresa"
                className="h-11 min-h-11 px-3 rounded-lg gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChatCircleDots className="size-4 text-primary" weight="bold" />
                <span className="hidden sm:inline text-xs font-bold">Chat</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAccountMenuOpen(true)}
                aria-label={isAuthenticatedClient ? "Abrir menu da conta" : "Entrar ou abrir menu"}
                className="size-11 min-h-11 min-w-11 p-0 rounded-lg shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <UserCircle className="size-5 text-foreground" weight={isAuthenticatedClient ? "fill" : "regular"} />
              </Button>
            </div>
          </div>
        )}

        {/* Menu Tabs Desktop (>= 768px); no Mobile opera apenas a Bottom Tab Bar */}
        <nav
          aria-label="Abas do aplicativo"
          className="hidden md:flex max-w-6xl mx-auto px-3 sm:px-6 items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar py-2 border-b border-border/60 bg-background"
        >
          {activeTabs.map((tab) => {
            const isSelected = activeTab?.id === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabClick(tab)}
                className={cn(
                  "h-11 min-h-11 px-4 rounded-lg text-xs font-bold flex items-center gap-2 shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted/60 text-foreground hover:bg-muted",
                )}
              >
                {renderTabIcon(tab.kind, "size-4 shrink-0")}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* 2. Conteúdo Principal da Aba Ativa */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-4 pb-32 pb-safe safe-area-bottom space-y-6">
        {/* Capa Hero Integrada somente em modo compacto sem hero próprio (nunca duplica capa em cover_profile/immersive_bleed/discovery_greeting) */}
        {activeTab?.kind === "home" &&
          coverUrl &&
          !hasLeadingHeroSection &&
          resolvedChromeVariant === "compact" && (
          <div className="relative aspect-16/9 sm:aspect-21/9 w-full rounded-2xl overflow-hidden border border-border bg-muted">
            <img src={coverUrl} alt={store.name} className="size-full object-cover" />
          </div>
        )}

        {/* Roteamento por Tipo de Aba (respeita seções customizadas quando configuradas na Home) */}
        {(() => {
          const hasConfiguredHomeSections =
            activeTab?.kind === "home" &&
            sections.some(
              (s) =>
                s.is_active !== false &&
                (!s.tab_id || s.tab_id === activeTab.id || s.tab_id === "home"),
            );
          if (
            activeTab?.kind === "home" &&
            appConfig.template_id === "digital_magazine" &&
            !hasConfiguredHomeSections
          ) {
            return (
              <DigitalMagazineReader
                storeId={store.id}
                storeName={store.name}
                issues={bundle.magazineIssues || []}
                plans={bundle.subscriptionPlans || []}
              />
            );
          }
          if (
            activeTab?.kind === "home" &&
            appConfig.template_id === "news_portal" &&
            !hasConfiguredHomeSections &&
            (bundle.newsArticles || []).length > 0
          ) {
            return (
              <WaesyNewsPortal
                initialArticles={bundle.newsArticles || []}
                initialSponsors={bundle.sponsors || []}
                initialBanners={bundle.banners || []}
                initialActiveCity={effectiveCity || ""}
                storeId={store.id}
                brandTitle={appConfig.app_name || store.name}
                brandLogoUrl={squareLogo}
                embeddedInBrandedApp
                onOpenMagazineTab={() => {
                  const magTab = activeTabs.find((t) => t.kind === "magazine");
                  if (magTab) setActiveTabId(magTab.id);
                }}
              />
            );
          }
          return null;
        })() || (activeTab?.kind === "home" && (
          <AppSectionsRenderer
            bundle={effectiveBundle}
            sections={sections}
            activeTabId={activeTab.id}
            isHomeTab
            activeCity={effectiveCity}
            isPreview={isPreview}
            builderMode={builderMode}
            selectedSectionId={selectedSectionId}
            activeTourismChannel={tourismChannel}
            onTourismChannelChange={setTourismChannel}
            onOpenQuote={(dest, prefill) => {
              setQuoteDestination(dest || "");
              setQuotePrefill(prefill || null);
              setQuoteModalOpen(true);
            }}
            onSelectProductForModifiers={(p) => setModifierProduct(p)}
            onInspectProduct={(p) => setInspectedProduct(p)}
            onInspectTourismItem={(item) => setInspectedEntity({ kind: "tourism", item })}
            onInspectClassifiedItem={(item) => setInspectedEntity({ kind: "classified", item })}
            onInspectEventItem={(item) => setInspectedEntity({ kind: "event", item })}
            onInspectJob={(job) => setInspectedJob(job)}
            onBookService={(svc) => setBookingService(svc)}
            onBuyEventTicket={(ev, lot) => setTicketModalState({ event: ev, lot })}
            onNavigateTab={switchTab}
            onOpenPortalModule={(mod) => navigateToPortalModule(mod)}
            isB2BGated={isB2BGated}
            isAuthenticatedClient={isAuthenticatedClient}
            clientPriceTableName={clientPriceTableName}
            corporateAgencyApproved={Boolean(portalClient?.corporateAgencyApproved)}
            corporateAccount={portalClient?.corporateAccount || null}
            isFieldRep={isFieldRep}
            onOpenDirectChat={() => setDirectChatOpen(true)}
            onEscalateToStoreChat={() => setDirectChatOpen(true)}
            onRequireAuth={() => {
              const portalTab = activeTabs.find((t) => t.kind === "client_portal");
              if (portalTab) setActiveTabId(portalTab.id);
            }}
          />
        ))}

        {activeTab?.kind === "catalog" && (
          <div className="space-y-6">
            {isB2BGated && !isAuthenticatedClient && (
              <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="size-4 text-primary" />
                    <span className="text-xs font-bold text-foreground">Catálogo Comercial B2B Restrito</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Esta distribuidora opera com tabelas de preços exclusivas para empresas e clientes cadastrados.
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={() => {
                    const portalTab = activeTabs.find((t) => t.kind === "client_portal");
                    if (portalTab) setActiveTabId(portalTab.id);
                  }}
                  className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold shrink-0 cursor-pointer"
                >
                  Acessar Área do Cliente
                </Button>
              </div>
            )}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                  {activeTab.label}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Explore os itens oficiais cadastrados por {store.name}
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <MagnifyingGlass className="size-4 text-muted-foreground absolute left-3 top-3.5" />
                <Input
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="Buscar por nome ou detalhe..."
                  aria-label="Filtrar catálogo"
                  className="h-11 min-h-11 pl-9 rounded-xl text-xs bg-card"
                />
              </div>
            </div>

            {availableCatalogTypes.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar pb-1">
                {availableCatalogTypes.map((ct) => (
                  <button
                    key={ct.id}
                    type="button"
                    onClick={() => setCatalogEntityKind(ct.id)}
                    className={cn(
                      "h-11 min-h-11 px-4 rounded-full text-xs font-bold shrink-0 border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      catalogEntityKind === ct.id
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-card text-foreground border-border",
                    )}
                  >
                    {ct.label} ({ct.count})
                  </button>
                ))}
              </div>
            )}

            {catalogEntityKind === "products" && categories.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => setCatalogCategoryId("todas")}
                  className={cn(
                    "h-11 min-h-11 px-4 rounded-full text-xs font-bold shrink-0 border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    catalogCategoryId === "todas"
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-card text-foreground border-border",
                  )}
                >
                  Todas ({bundle.products.length})
                </button>
                {categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCatalogCategoryId(c.id)}
                    className={cn(
                      "h-11 min-h-11 px-4 rounded-full text-xs font-bold shrink-0 border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      catalogCategoryId === c.id
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-card text-foreground border-border",
                    )}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}

            {catalogEntityKind === "services" && (bundle.services || []).length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {(bundle.services || [])
                  .filter((svc: any) =>
                    !catalogSearch.trim() ||
                    String(svc.title || "").toLowerCase().includes(catalogSearch.trim().toLowerCase()),
                  )
                  .map((svc: any) => (
                    <ServiceBookingCard
                      key={svc.id}
                      service={svc}
                      onBook={(s) => setBookingService(s)}
                    />
                  ))}
              </div>
            ) : catalogEntityKind === "tourism" && (bundle.tourismItems || []).length > 0 ? (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {(bundle.tourismItems || [])
                  .filter((t: any) =>
                    !catalogSearch.trim() ||
                    String(t.title || "").toLowerCase().includes(catalogSearch.trim().toLowerCase()) ||
                    String(t.destination || "").toLowerCase().includes(catalogSearch.trim().toLowerCase()),
                  )
                  .map((item: any) => (
                    <article
                      key={item.id}
                      className="rounded-2xl border border-border bg-card overflow-hidden flex flex-col justify-between h-full"
                    >
                      <button
                        type="button"
                        onClick={() => setInspectedEntity({ kind: "tourism", item })}
                        className="block text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="aspect-4/3 w-full bg-muted overflow-hidden">
                          {(item.cover_url || item.image_url) && (
                            <img
                              src={item.cover_url || item.image_url}
                              alt={item.title}
                              className="size-full object-cover"
                              loading="lazy"
                            />
                          )}
                        </div>
                        <div className="p-4 space-y-1">
                          <h3 className="text-sm font-bold text-foreground line-clamp-2 break-words">{item.title}</h3>
                          {item.destination && (
                            <p className="text-xs text-muted-foreground break-words">{item.destination}</p>
                          )}
                          {Number(item.price_cents || 0) > 0 && (
                            <p className="text-base font-black font-mono tabular-nums text-primary">
                              {formatMoney(Number(item.price_cents))}
                            </p>
                          )}
                        </div>
                      </button>
                      <div className="p-4 pt-0 flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setInspectedEntity({ kind: "tourism", item })}
                          className="flex-1 h-11 min-h-11 rounded-lg text-xs font-bold cursor-pointer"
                        >
                          Ver Pacote
                        </Button>
                        <Button
                          type="button"
                          onClick={() => {
                            setQuoteDestination(item.destination || item.title);
                            setQuoteModalOpen(true);
                          }}
                          className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold cursor-pointer"
                        >
                          Cotar
                        </Button>
                      </div>
                    </article>
                  ))}
              </div>
            ) : catalogEntityKind === "classifieds" && (bundle.classifieds || []).length > 0 ? (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {(bundle.classifieds || [])
                  .filter((cls: any) =>
                    !catalogSearch.trim() ||
                    String(cls.title || "").toLowerCase().includes(catalogSearch.trim().toLowerCase()),
                  )
                  .map((cls: any) => (
                    <ClassifiedPortfolioCard
                      key={cls.id}
                      item={cls}
                      onInspect={(it) => setInspectedEntity({ kind: "classified", item: it })}
                    />
                  ))}
              </div>
            ) : catalogEntityKind === "events" && (bundle.events || []).length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(bundle.events || []).map((ev: any) => {
                  const lots = Array.isArray(ev.ticket_lots) ? ev.ticket_lots : [];
                  const firstLot =
                    lots.find(
                      (l: any) =>
                        l.status !== "closed" &&
                        ((l.capacity || 0) === 0 || (l.sold_count || 0) < l.capacity),
                    ) || lots[0] || null;
                  return (
                    <div key={ev.id} className="space-y-2">
                      <EventHorizontalCard
                        id={ev.id}
                        title={ev.title}
                        eventDate={ev.event_date}
                        location={ev.location}
                        venue={ev.venue || ev.venue_name}
                        coverImage={ev.cover_image || ev.cover_image_url}
                        priceCents={ev.price_min_cents ?? ev.min_price_cents}
                        isFree={Boolean(ev.is_free)}
                        onSelect={() => setInspectedEntity({ kind: "event", item: ev })}
                      />
                      {firstLot && (
                        <Button
                          type="button"
                          onClick={() => setTicketModalState({ event: ev, lot: firstLot })}
                          className="w-full h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer"
                        >
                          <Ticket className="size-4" />
                          <span>Garantir Ingresso</span>
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : filteredCatalogProducts.length > 0 ? (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {filteredCatalogProducts.map((p: any) => (
                  <BrandedProductItemCard
                    key={p.id}
                    product={p}
                    storeName={store.name}
                    onSelectWithModifiers={(prod) => setModifierProduct(prod)}
                    onInspectProduct={(prod) => setInspectedProduct(prod)}
                    isB2BGated={isB2BGated}
                    isAuthenticatedClient={isAuthenticatedClient}
                    clientPriceTableName={clientPriceTableName}
                    onRequireAuth={() => {
                      const portalTab = activeTabs.find((t) => t.kind === "client_portal");
                      if (portalTab) setActiveTabId(portalTab.id);
                    }}
                  />
                ))}
              </div>
            ) : (
              <EmptyState
                title="Nenhum item encontrado neste filtro"
                description="Altere a busca ou escolha outra categoria."
              />
            )}
          </div>
        )}

        {activeTab?.kind === "quoter" && (
          <div className="space-y-6">
            <TourismDynamicSearchPanel
              activeChannel={tourismChannel === "todos" ? "pacotes" : tourismChannel}
              onChannelChange={setTourismChannel}
              onOpenQuote={(dest, prefill) => {
                setQuoteDestination(dest || "");
                setQuotePrefill(prefill || null);
                setQuoteModalOpen(true);
              }}
              storeId={store.id}
              agencyName={store.name}
              agencyCatalogItems={bundle.tourismItems || []}
              whatsappNumber={store.whatsapp || store.phone || null}
              showCorporateTab={
                appConfig.niche_features.enableCorporateTravel !== false &&
                Boolean(portalClient?.corporateAgencyApproved)
              }
              onCorporateAction={() => {
                const corpTab = activeTabs.find((t) => t.kind === "corporate");
                if (corpTab) setActiveTabId(corpTab.id);
              }}
            />
          </div>
        )}

        {activeTab?.kind === "corporate" && (
          <div className="space-y-4">
            {isLoadingPortal && !portalClient ? (
              <div className="space-y-3">
                <Skeleton className="h-32 w-full rounded-2xl" />
                <Skeleton className="h-44 w-full rounded-2xl" />
              </div>
            ) : appConfig.niche_features.enableCorporateTravel === false ||
            (portalClient && portalClient.corporateAgencyApproved === false) ? (
              <EmptyState
                title="Modo Corporativo indisponível"
                description="Este aplicativo não possui viagens corporativas habilitadas para empresas parceiras."
              />
            ) : !isAuthenticatedClient ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-border bg-card p-4 space-y-1">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="size-4 text-primary" weight="bold" />
                    <h2 className="text-sm font-extrabold text-foreground">
                      Acesso Restrito a Empresas Homologadas
                    </h2>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Faça login com seu e-mail corporativo ou código de cliente para acessar políticas, aprovações e faturamento B2B.
                  </p>
                </div>
                <AppContextualAuthCard
                  storeId={store.id}
                  storeName={store.name}
                  storeWhatsapp={store.whatsapp || store.phone || null}
                  allowSelfSignup={false}
                  onAuthenticatedSession={async () => {
                    await queryClient.invalidateQueries({ queryKey: ["client-store-portal", store.id] });
                  }}
                />
              </div>
            ) : !portalClient?.corporateAccount && !isFieldRep ? (
              <div className="rounded-2xl border border-border bg-card p-6 space-y-4 text-center max-w-lg mx-auto">
                <div className="size-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
                  <Briefcase className="size-6" weight="bold" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-extrabold text-foreground">
                    Portal Corporativo Exclusivo
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Sua conta ainda não está vinculada a uma empresa homologada em {store.name}. Solicite o credenciamento do seu CNPJ pelo chat direto.
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={() => setDirectChatOpen(true)}
                  className="h-11 min-h-11 px-5 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ChatCircleDots className="size-4" weight="bold" />
                  <span>Solicitar Credenciamento Corporativo</span>
                </Button>
              </div>
            ) : (
              <CorporateVollConciergeView
                companyAccount={portalClient?.corporateAccount}
                companyName={portalClient?.corporateAccount?.company_name || store.name}
                userName={portalClient?.userName || undefined}
                agencyName={store.name}
                agencyId={store.id}
                whatsappNumber={store.whatsapp?.replace(/\D/g, "") || undefined}
                corporatePortalUrl={appConfig.niche_features.corporateAppUrl || undefined}
                corporatePortalLabel={appConfig.niche_features.corporateAppLabel || undefined}
                isBrandedApp
              />
            )}
          </div>
        )}

        {activeTab?.kind === "forms" && (
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                {activeTab.label}
              </h2>
              <p className="text-xs text-muted-foreground">
                Preencha formulários, pesquisas ou solicite orçamento direto com {store.name}.
              </p>
            </div>

            {leadForms.length === 0 ? (
              <EmptyState
                title="Nenhum formulário publicado"
                description="Quando a empresa publicar formulários ou pesquisas, eles aparecerão aqui."
              />
            ) : (
              <div className="space-y-4">
                {leadForms.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar pb-1">
                    {leadForms.map((f: any) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSelectedFormId(f.id)}
                        className={cn(
                          "h-11 min-h-11 px-4 rounded-full text-xs font-bold border shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          selectedFormId === f.id
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-card text-foreground border-border",
                        )}
                      >
                        {f.title}
                      </button>
                    ))}
                  </div>
                )}

                {(() => {
                  const activeForm =
                    leadForms.find((f: any) => f.id === selectedFormId) || leadForms[0];
                  if (!activeForm) return null;
                  return (
                    <div className="rounded-2xl border border-border bg-card p-4 sm:p-6">
                      <LeadFormRenderer
                        form={activeForm}
                        fields={activeForm.fields || []}
                        isStandalone={false}
                      />
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        )}

        {activeTab?.kind === "field_rep" && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-success/20 bg-success/5 p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="size-12 rounded-2xl bg-success/10 flex items-center justify-center text-success">
                  <Briefcase className="size-6" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-foreground">Modo Representante de Campo</h2>
                  <p className="text-xs text-muted-foreground">
                    Acesso operacional autenticado para vendedores e equipe comercial da distribuidora.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <Button
                  type="button"
                  onClick={() => {
                    const catTab = activeTabs.find((t) => t.kind === "catalog");
                    if (catTab) setActiveTabId(catTab.id);
                  }}
                  className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer"
                >
                  <SquaresFour className="size-4" />
                  <span>Catálogo Comercial</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const portalTab = activeTabs.find((t) => t.kind === "client_portal");
                    if (portalTab) setActiveTabId(portalTab.id);
                  }}
                  className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer"
                >
                  <UserCircle className="size-4" />
                  <span>Área de Clientes</span>
                </Button>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-sm font-bold text-foreground">Ações Rápidas de Campo</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-2xl border border-border bg-card p-4 space-y-2">
                  <p className="text-xs font-bold text-foreground">Atendimento Direto da Equipe</p>
                  <p className="text-2xs text-muted-foreground">
                    Envie solicitações e valide condições comerciais diretamente no canal da empresa.
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setDirectChatOpen(true)}
                    className="w-full h-11 min-h-11 rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Abrir Chat Direto
                  </Button>
                </div>
                <div className="rounded-2xl border border-border bg-card p-4 space-y-2">
                  <p className="text-xs font-bold text-foreground">Emitir Pedido com Tabela do Cliente</p>
                  <p className="text-2xs text-muted-foreground">
                    Lançamento de pedido B2B aplicando automaticamente descontos e tabela de preço vinculada.
                  </p>
                  <Button
                    type="button"
                    onClick={() => {
                      const catTab = activeTabs.find((t) => t.kind === "catalog");
                      if (catTab) setActiveTabId(catTab.id);
                    }}
                    className="w-full h-11 min-h-11 rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Navegar pelo Catálogo B2B
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab?.kind === "client_portal" && (
          <AppClientPortalTab
            storeId={store.id}
            storeSlug={store.slug}
            storeName={store.name}
            templateId={appConfig.template_id}
            primaryNicheId={store.primary_niche_id}
            initialAccessToken={portalAccessToken}
            initialClientCode={urlAccessParams.code}
            initialModule={portalInitialModule}
            storeWhatsapp={store.whatsapp || store.phone || null}
            allowSelfSignup={appConfig.allow_customer_self_signup !== false}
            onOpenDirectChat={() => setDirectChatOpen(true)}
            onAccessTokenChange={setPortalAccessToken}
            coupons={bundle.coupons}
            giftCardProducts={bundle.giftCardProducts}
          />
        )}

        {activeTab?.kind === "profile" && (
          <AppClientPortalTab
            storeId={store.id}
            storeSlug={store.slug}
            storeName={store.name}
            templateId={appConfig.template_id}
            primaryNicheId={store.primary_niche_id}
            initialAccessToken={portalAccessToken}
            initialClientCode={urlAccessParams.code}
            initialModule="profile"
            storeWhatsapp={store.whatsapp || store.phone || null}
            allowSelfSignup={appConfig.allow_customer_self_signup !== false}
            onOpenDirectChat={() => setDirectChatOpen(true)}
            onAccessTokenChange={setPortalAccessToken}
            coupons={bundle.coupons}
            giftCardProducts={bundle.giftCardProducts}
          />
        )}

        {activeTab?.kind === "jobs" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                {activeTab.label || "Vagas & Oportunidades"}
              </h2>
              <p className="text-xs text-muted-foreground">
                Confira as vagas abertas e envie sua candidatura diretamente para {store.name}.
              </p>
            </div>
            {(bundle.jobs || []).length === 0 ? (
              <EmptyState
                title="Nenhuma vaga aberta no momento"
                description="Novas oportunidades nesta empresa aparecerão aqui."
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(bundle.jobs || []).map((job: any) => (
                  <article
                    key={job.id}
                    className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-extrabold text-foreground truncate">{job.title}</h3>
                        {(job.contract_type || job.workplace_type) && (
                          <Badge variant="outline">
                            {job.contract_type || job.workplace_type}
                          </Badge>
                        )}
                      </div>
                      {(job.location || job.workplace_type) && (
                        <p className="text-xs text-muted-foreground">
                          {[job.location, job.contract_type ? job.workplace_type : null].filter(Boolean).join(" · ")}
                        </p>
                      )}
                      {job.salary_display ? (
                        <p className="text-xs font-semibold text-foreground">{job.salary_display}</p>
                      ) : typeof job.salary_min_cents === "number" && job.salary_min_cents > 0 ? (
                        <p className="text-xs font-semibold text-foreground">
                          A partir de {formatMoney(job.salary_min_cents)}
                        </p>
                      ) : null}
                      {job.description && (
                        <p className="text-xs text-muted-foreground line-clamp-3">{job.description}</p>
                      )}
                    </div>
                    <Button
                      type="button"
                      onClick={() => setInspectedJob(job)}
                      className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer"
                    >
                      <Briefcase className="size-4" weight="bold" />
                      <span>Ver Vaga e Candidatar</span>
                    </Button>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab?.kind === "news" && (
          (bundle.newsArticles || []).length > 0 ? (
            <WaesyNewsPortal
              initialArticles={bundle.newsArticles || []}
              initialBanners={bundle.banners || []}
              initialSponsors={bundle.sponsors || []}
              storeId={store.id}
              brandTitle={appConfig.app_name || store.name}
              brandLogoUrl={squareLogo}
              embeddedInBrandedApp
              onOpenMagazineTab={() => {
                const magTab = activeTabs.find((t) => t.kind === "magazine");
                if (magTab) setActiveTabId(magTab.id);
              }}
            />
          ) : (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                  {activeTab.label || "Notícias & Blog"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Publicações, comunicados e novidades oficiais de {store.name}.
                </p>
              </div>
              {(bundle.posts || []).length === 0 ? (
                <EmptyState
                  title="Nenhuma publicação no momento"
                  description="Quando a empresa publicar notícias ou artigos, eles aparecerão aqui."
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {(bundle.posts || []).map((post: any) => {
                    const media =
                      post.cover_url ||
                      post.image_url ||
                      (Array.isArray(post.media_urls) ? post.media_urls[0] : null);
                    const body = post.content || post.excerpt || post.description || "";
                    return (
                      <article
                        key={post.id}
                        className="rounded-2xl border border-border bg-card overflow-hidden flex flex-col"
                      >
                        {media && (
                          <div className="aspect-video w-full bg-muted overflow-hidden">
                            {isVideoMediaUrl(media) ? (
                              <video
                                src={media}
                                controls
                                playsInline
                                className="size-full object-cover"
                              />
                            ) : (
                              <img src={media} alt={post.title || "Publicação"} className="size-full object-cover" />
                            )}
                          </div>
                        )}
                        <div className="p-4 space-y-2 flex-1">
                          {post.category && (
                            <Badge variant="outline" className="text-xs">
                              {post.category}
                            </Badge>
                          )}
                          <h3 className="text-sm font-extrabold text-foreground">
                            {post.title || "Comunicado"}
                          </h3>
                          {body && (
                            <p className="text-xs text-muted-foreground whitespace-pre-line break-words">
                              {body}
                            </p>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )
        )}

        {activeTab?.kind === "magazine" && (
          <DigitalMagazineReader
            storeId={store.id}
            storeName={store.name}
            issues={bundle.magazineIssues || []}
            plans={bundle.subscriptionPlans || []}
          />
        )}

        {activeTab?.kind === "about" && (
          <AppCompanyInfoTab
            store={store}
            jobs={bundle.jobs}
            reviews={bundle.reviews}
            onEscalateToStoreChat={() => setDirectChatOpen(true)}
          />
        )}

        {activeTab?.kind === "omni_match" && (
          <div className="py-2">
            <OmniMatchDeckView
              storeId={store.id}
              storeName={store.name}
              storeSlug={store.slug}
              cards={matchBatch?.cards || []}
              visitorSessionId={visitorSessionId}
              whatsappNumber={store.whatsapp || store.phone || undefined}
              accentColor={themeColor}
            />
          </div>
        )}

        {activeTab?.kind === "custom_section" && (
          <div className="space-y-6">
            {activeTab.target_url &&
              !isBlockedGlobalWaesyUrl(activeTab.target_url, store.slug) &&
              (() => {
                const safeCustomUrl = sanitizeBrandedAppHref(activeTab.target_url, { storeSlug: store.slug });
                if (!safeCustomUrl) return null;
                return (
                  <div className="rounded-2xl border border-border bg-card p-4 flex items-center justify-between gap-3">
                    <span className="text-sm font-bold text-foreground">{activeTab.label}</span>
                    <Button asChild className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2">
                      <a href={safeCustomUrl} target="_blank" rel="noopener noreferrer">
                        <span>Abrir</span>
                        <ArrowSquareOut className="size-4" />
                      </a>
                    </Button>
                  </div>
                );
              })()}
            <AppSectionsRenderer
              bundle={bundle}
              sections={sections}
              activeTabId={activeTab.id}
              activeCity={effectiveCity}
              isPreview={isPreview}
              selectedSectionId={selectedSectionId}
              activeTourismChannel={tourismChannel}
              onTourismChannelChange={setTourismChannel}
              onOpenQuote={(dest, prefill) => {
                setQuoteDestination(dest || "");
                setQuotePrefill(prefill || null);
                setQuoteModalOpen(true);
              }}
              onSelectProductForModifiers={(p) => setModifierProduct(p)}
              onInspectProduct={(p) => setInspectedProduct(p)}
              onInspectTourismItem={(item) => setInspectedEntity({ kind: "tourism", item })}
              onInspectClassifiedItem={(item) => setInspectedEntity({ kind: "classified", item })}
              onInspectEventItem={(item) => setInspectedEntity({ kind: "event", item })}
              onInspectJob={(job) => setInspectedJob(job)}
              onBookService={(svc) => setBookingService(svc)}
              onBuyEventTicket={(ev, lot) => setTicketModalState({ event: ev, lot })}
              onNavigateTab={switchTab}
              isB2BGated={isB2BGated}
              isAuthenticatedClient={isAuthenticatedClient}
              clientPriceTableName={clientPriceTableName}
              corporateAgencyApproved={Boolean(portalClient?.corporateAgencyApproved)}
              corporateAccount={portalClient?.corporateAccount || null}
              isFieldRep={isFieldRep}
              onOpenDirectChat={() => setDirectChatOpen(true)}
              onEscalateToStoreChat={() => setDirectChatOpen(true)}
              onRequireAuth={() => {
                const portalTab = activeTabs.find((t) => t.kind === "client_portal");
                if (portalTab) setActiveTabId(portalTab.id);
              }}
            />
          </div>
        )}
        {activeTab &&
          activeTab.kind !== "home" &&
          activeTab.kind !== "custom_section" &&
          sections.some((s) => s.tab_id === activeTab.id && s.is_active) && (
            <AppSectionsRenderer
              bundle={bundle}
              sections={sections}
              activeTabId={activeTab.id}
              activeCity={effectiveCity}
              isPreview={isPreview}
              selectedSectionId={selectedSectionId}
              activeTourismChannel={tourismChannel}
              onTourismChannelChange={setTourismChannel}
              onOpenQuote={(dest, prefill) => {
                setQuoteDestination(dest || "");
                setQuotePrefill(prefill || null);
                setQuoteModalOpen(true);
              }}
              onSelectProductForModifiers={(p) => setModifierProduct(p)}
              onInspectProduct={(p) => setInspectedProduct(p)}
              onInspectTourismItem={(item) => setInspectedEntity({ kind: "tourism", item })}
              onInspectClassifiedItem={(item) => setInspectedEntity({ kind: "classified", item })}
              onInspectEventItem={(item) => setInspectedEntity({ kind: "event", item })}
              onInspectJob={(job) => setInspectedJob(job)}
              onBookService={(svc) => setBookingService(svc)}
              onBuyEventTicket={(ev, lot) => setTicketModalState({ event: ev, lot })}
              onNavigateTab={switchTab}
              isB2BGated={isB2BGated}
              isAuthenticatedClient={isAuthenticatedClient}
              clientPriceTableName={clientPriceTableName}
              corporateAgencyApproved={Boolean(portalClient?.corporateAgencyApproved)}
              corporateAccount={portalClient?.corporateAccount || null}
              isFieldRep={isFieldRep}
              onOpenDirectChat={() => setDirectChatOpen(true)}
              onEscalateToStoreChat={() => setDirectChatOpen(true)}
              onRequireAuth={() => {
                const portalTab = activeTabs.find((t) => t.kind === "client_portal");
                if (portalTab) setActiveTabId(portalTab.id);
              }}
            />
          )}
      </main>

      {/* 3. Barra de Navegação Inferior Mobile Nativa (z-30 < z-50 overlays) */}
      <BrandedAppBottomNav
        tabs={bottomTabs}
        activeTabId={activeTab?.id}
        themeColor={themeColor}
        navStyle={bottomNavStyle}
        showLabels={appConfig.settings?.chromeOverrides?.showBottomNavLabels !== false}
        centerActionKind={appConfig.settings?.chromeOverrides?.bottomNavCenterAction || "tab"}
        builderMode={builderMode}
        selectedTarget={selectedTarget}
        onTabClick={handleTabClick}
        onSpecialAction={(actionKind) => {
          if (actionKind === "ai_assistant") {
            setQuoteDestination("");
            setQuotePrefill(null);
            setQuoteModalOpen(true);
            return;
          }
          if (actionKind === "search") {
            const catTab = activeTabs.find((t) => t.kind === "catalog");
            if (catTab) handleTabClick(catTab);
            return;
          }
          if (actionKind === "whatsapp") {
            const digits = (store.whatsapp || store.phone || "").replace(/\D/g, "");
            if (digits) {
              window.open(`https://wa.me/${digits}`, "_blank", "noopener,noreferrer");
            } else {
              setDirectChatOpen(true);
            }
            return;
          }
          if (actionKind === "cart") {
            setIsCartOpen(true);
            return;
          }
          if (actionKind === "account") {
            setAccountMenuOpen(true);
          }
        }}
        renderTabIcon={renderTabIcon}
      />

      {/* Drawer / Menu Discreto de Conta & Configurações */}
      {!isPreview && (
        <Dialog open={accountMenuOpen} onOpenChange={setAccountMenuOpen}>
          <DialogContent className="max-w-sm rounded-2xl p-5 gap-4">
            <DialogHeader className="text-left space-y-1">
              <DialogTitle className="text-base font-extrabold text-foreground">
                {isAuthenticatedClient
                  ? portalClient?.userName || "Minha Conta"
                  : store.name}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {isAuthenticatedClient
                  ? "Acesse seus pedidos, viagens e atendimento."
                  : "Entre para acompanhar pedidos, viagens e dados."}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(false);
                  const portalTab = activeTabs.find((t) => t.kind === "client_portal");
                  if (portalTab) handleTabClick(portalTab);
                }}
                className="w-full h-11 min-h-11 rounded-xl justify-start gap-2 text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <UserCircle className="size-4 shrink-0" weight="bold" />
                <span>{isAuthenticatedClient ? "Acessar Minha Área" : "Entrar na Minha Conta"}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setAccountMenuOpen(false);
                  setDirectChatOpen(true);
                }}
                className="w-full h-11 min-h-11 rounded-xl justify-start gap-2 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChatCircleDots className="size-4 text-primary shrink-0" weight="bold" />
                <span>Atendimento Direto</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setAccountMenuOpen(false);
                  const aboutTab = activeTabs.find((t) => t.kind === "about");
                  if (aboutTab) handleTabClick(aboutTab);
                }}
                className="w-full h-11 min-h-11 rounded-xl justify-start gap-2 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Info className="size-4 text-primary shrink-0" weight="bold" />
                <span>Sobre a Empresa</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setAccountMenuOpen(false);
                  void handleShareApp();
                }}
                className="w-full h-11 min-h-11 rounded-xl justify-start gap-2 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ShareNetwork className="size-4 text-primary shrink-0" weight="bold" />
                <span>Compartilhar App</span>
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* 4. Overlays Integrados */}
      {!isPreview && (
        <AppDirectChatDrawer
          open={directChatOpen}
          onOpenChange={setDirectChatOpen}
          storeId={store.id}
          storeName={store.name}
          storeLogoUrl={squareLogo}
          storeWhatsapp={store.whatsapp || store.phone || null}
          authenticated={isAuthenticatedClient}
          accessToken={portalAccessToken}
          allowSelfSignup={appConfig.allow_customer_self_signup !== false}
          onAccessTokenChange={setPortalAccessToken}
          onAuthenticated={async () => {
            await queryClient.invalidateQueries({ queryKey: ["client-store-portal", store.id] });
          }}
        />
      )}

      {!isPreview && (
        <CartSheet
          storeId={store.id}
          appSlug={(appConfig as any)?.slug || store.slug}
          onNavigateToCatalog={() => {
            const catTab = activeTabs.find((t) => t.kind === "catalog");
            if (catTab) setActiveTabId(catTab.id);
          }}
          onCheckout={() => setInAppCheckoutOpen(true)}
        />
      )}

      {!isPreview && (
        <AppCheckoutSheet
          open={inAppCheckoutOpen}
          onOpenChange={setInAppCheckoutOpen}
          store={store}
          activeUnit={activeUnit}
          appSlug={(appConfig as any)?.slug || store.slug}
          onNavigateToOrders={() => navigateToPortalModule("orders")}
          onNavigateToCatalog={() => {
            const catTab = activeTabs.find((t) => t.kind === "catalog");
            if (catTab) setActiveTabId(catTab.id);
          }}
        />
      )}

      {!isPreview && store.ai_sales_agent_enabled !== false && (
        <ProductAiSdrChat
          storeId={store.id}
          storeName={store.name}
          itemTitle={appConfig.app_name || store.name}
          niche={store.primary_niche_id || undefined}
          triggerVariant="floating"
          onEscalateToStoreChat={() => setDirectChatOpen(true)}
        />
      )}

      <AppProductDetailDrawer
        open={Boolean(inspectedProduct)}
        onOpenChange={(open) => {
          if (!open) setInspectedProduct(null);
        }}
        product={inspectedProduct}
        store={store}
        onRequestModifiers={(prod) => setModifierProduct(prod)}
        onEscalateToStoreChat={() => setDirectChatOpen(true)}
      />

      <AppItemDetailDrawer
        open={Boolean(inspectedEntity)}
        onOpenChange={(open) => {
          if (!open) setInspectedEntity(null);
        }}
        entity={inspectedEntity}
        store={store}
        onOpenQuote={(dest) => {
          setQuoteDestination(dest || "");
          setQuoteModalOpen(true);
        }}
        onBuyEventTicket={(ev, lot) => setTicketModalState({ event: ev, lot })}
      />

      <AppServiceBookingSheet
        open={Boolean(bookingService)}
        onOpenChange={(open) => {
          if (!open) setBookingService(null);
        }}
        storeId={store.id}
        service={bookingService}
        resources={bundle.bookingResources || []}
        onViewAppointments={() => {
          setBookingService(null);
          navigateToPortalModule("appointments");
        }}
      />

      {ticketModalState && (
        <Suspense fallback={null}>
          <TicketPurchaseModal
            open={Boolean(ticketModalState)}
            onOpenChange={(open) => {
              if (!open) setTicketModalState(null);
            }}
            event={ticketModalState.event}
            lot={ticketModalState.lot}
            onViewTickets={() => {
              setTicketModalState(null);
              navigateToPortalModule("tickets");
            }}
          />
        </Suspense>
      )}

      <ProductModifiersModal
        open={Boolean(modifierProduct)}
        onOpenChange={(open) => {
          if (!open) setModifierProduct(null);
        }}
        product={modifierProduct}
        store={store}
        onConfirm={handleConfirmModifiers}
      />

      {quoteModalOpen && (
        <Suspense fallback={null}>
          <TravelQuoteModal
            open={quoteModalOpen}
            onOpenChange={(open) => {
              setQuoteModalOpen(open);
              if (!open) setQuotePrefill(null);
            }}
            defaultDestination={quoteDestination}
            prefill={quotePrefill}
            storeId={store.id}
            storeName={store.name}
          />
        </Suspense>
      )}

      {storyGroups.length > 0 && isStoryViewerOpen && (
        <Suspense fallback={null}>
          <AdvancedStoryViewer
            groups={storyGroups}
            isOpen={isStoryViewerOpen}
            onClose={() => setIsStoryViewerOpen(false)}
            onOpenInternalOffer={handleOpenInternalOffer}
            isBrandedApp
            onSelectProduct={(prodId) => {
              const matched = (bundle.products || []).find(
                (p: any) => String(p.id) === String(prodId),
              );
              if (matched) {
                setInspectedProduct(matched);
              }
            }}
          />
        </Suspense>
      )}

      <Dialog
        open={Boolean(inspectedJob)}
        onOpenChange={(open) => {
          if (!open) setInspectedJob(null);
        }}
      >
        <DialogContent className="max-w-lg rounded-2xl max-h-dvh overflow-y-auto pt-safe-modal">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold">
              {inspectedJob?.title || "Candidatura à Vaga"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {store.name}
              {[inspectedJob?.location, inspectedJob?.workplace_type, inspectedJob?.contract_type]
                .filter(Boolean)
                .map((item) => ` · ${item}`)
                .join("")}
            </DialogDescription>
          </DialogHeader>
          {inspectedJob && (
            <div className="space-y-4 py-1">
              {inspectedJob.description && (
                <p className="text-xs text-muted-foreground whitespace-pre-line break-words leading-relaxed">
                  {inspectedJob.description}
                </p>
              )}
              <div className="space-y-3 border-t border-border pt-3">
                <div className="space-y-1">
                  <Label htmlFor="shell-job-name" className="text-xs font-bold">
                    Nome Completo
                  </Label>
                  <Input
                    id="shell-job-name"
                    value={jobCandidateName}
                    onChange={(e) => setJobCandidateName(e.target.value)}
                    placeholder="Seu nome completo"
                    className="h-11 min-h-11 rounded-xl text-xs"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="shell-job-email" className="text-xs font-bold">
                      E-mail
                    </Label>
                    <Input
                      id="shell-job-email"
                      type="email"
                      value={jobCandidateEmail}
                      onChange={(e) => setJobCandidateEmail(e.target.value)}
                      placeholder="voce@email.com"
                      className="h-11 min-h-11 rounded-xl text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="shell-job-phone" className="text-xs font-bold">
                      WhatsApp
                    </Label>
                    <Input
                      id="shell-job-phone"
                      value={jobCandidatePhone}
                      onChange={(e) => setJobCandidatePhone(e.target.value)}
                      placeholder="(49) 99999-9999"
                      className="h-11 min-h-11 rounded-xl text-xs font-mono"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="shell-job-resume" className="text-xs font-bold">
                    Link do Currículo / LinkedIn (Opcional)
                  </Label>
                  <Input
                    id="shell-job-resume"
                    value={jobResumeUrl}
                    onChange={(e) => setJobResumeUrl(e.target.value)}
                    placeholder="https://linkedin.com/in/..."
                    className="h-11 min-h-11 rounded-xl text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="shell-job-cover" className="text-xs font-bold">
                    Apresentação e Experiência
                  </Label>
                  <textarea
                    id="shell-job-cover"
                    value={jobCoverLetter}
                    onChange={(e) => setJobCoverLetter(e.target.value)}
                    rows={3}
                    placeholder="Conte brevemente sobre sua experiência..."
                    className="w-full rounded-xl border border-input bg-background p-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
                <Button
                  type="button"
                  disabled={
                    isApplyingJobFromShell ||
                    jobCandidateName.trim().length < 2 ||
                    !jobCandidateEmail.includes("@") ||
                    jobCandidatePhone.trim().length < 8
                  }
                  onClick={() => applyToJobFromShell()}
                  className="w-full h-11 min-h-11 rounded-lg text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {isApplyingJobFromShell ? "Enviando..." : "Confirmar Candidatura"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AppHotOfferDetailSheet
        offer={selectedHotOffer}
        open={isOfferSheetOpen}
        onOpenChange={(open) => {
          setIsOfferSheetOpen(open);
          if (!open) setSelectedHotOffer(null);
        }}
        storeName={store.name}
        storeWhatsapp={store.whatsapp || store.phone}
      />
      </div>
    </AppThemeScope>
  );
}
