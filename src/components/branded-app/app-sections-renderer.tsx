// motion-reduce: safe
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import {
  MagnifyingGlass,
  Briefcase,
  ArrowRight,
  Plus,
  AirplaneTilt,
  SquaresFour,
  Rows,
  CircleNotch,
  CalendarDots,
  Clock,
  Ticket,
  Package,
  Star,
  ShieldCheck,
  MapPin,
  Globe,
  LockKey,
  WhatsappLogo,
  CreditCard,
  QrCode,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState } from "@/components/state/states";
import { Skeleton } from "@/components/ui/skeleton";
import { BannerHeroCarousel } from "@/components/commerce/banner-hero-carousel";
import { HorizontalRail } from "@/components/commerce/horizontal-rail";
import { EventHorizontalCard } from "@/components/events/EventHorizontalCard";
import { LeadFormRenderer } from "@/components/leads/lead-form-renderer";
import { TourismNavigationDock } from "@/components/tourism/tourism-navigation-dock";
import { TourismDynamicSearchPanel } from "@/components/tourism/tourism-dynamic-search-panel";
import { TourismAiCopilotSheet } from "@/components/tourism/tourism-ai-copilot-sheet";
import { CorporateVollConciergeView } from "@/components/tourism/corporate-voll-concierge-view";
import { AppCompanyInfoTab } from "@/components/branded-app/app-company-info-tab";
import { NewsPaywallCard } from "@/components/news/news-paywall-card";
import { EditorialAdSlot } from "@/components/news/editorial-ad-slot";
import { LandingHeroImmersive } from "@/components/builder/blocks/LandingHeroImmersive";
import { LandingSplitHighlightStack } from "@/components/builder/blocks/LandingSplitHighlightStack";
import { LandingWaveDualCards } from "@/components/builder/blocks/LandingWaveDualCards";
import { LandingProcessTimeline } from "@/components/builder/blocks/LandingProcessTimeline";
import { LandingPlatformTabsShowcase } from "@/components/builder/blocks/LandingPlatformTabsShowcase";
import { LandingIntroCarouselSplit } from "@/components/builder/blocks/LandingIntroCarouselSplit";
import { LandingChecklistIllustration } from "@/components/builder/blocks/LandingChecklistIllustration";
import { LandingConversionBanner } from "@/components/builder/blocks/LandingConversionBanner";
import { getBrandedAppInfiniteCatalogFn } from "@/services/branded-app.functions";
import {
  resolveBrandedAppNicheTaxonomy,
  type PortalModuleKey,
} from "@/lib/branded-app-niche-taxonomy";
import {
  isBlockedGlobalWaesyUrl,
  isVideoMediaUrl,
  sanitizeBrandedAppHref,
} from "@/lib/branded-app-links";
import { BrandedAppScopeProvider } from "@/lib/branded-app-scope-context";
import {
  getBrandedAppSectionMeta,
  isBrandedAppSectionVisibleNow,
} from "@/lib/branded-app-sections-registry";
import { renderNativeAppSectionView } from "@/components/branded-app/native-section-views";
import { renderExtendedNativeSection } from "@/components/branded-app/native-extended-sections";
import { BlocksLayoutWrapper } from "@/components/branded-app/renderers/BlocksLayoutWrapper";
import { AppServiceDock, ServiceTileView } from "@/features/branded-app/runtime/primitives/AppPrimitives";
import { addToCart } from "@/services/cart.functions";
import { useCartContext } from "@/lib/cart-context";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type {
  AppSectionLayoutMode,
  BrandedAppRuntimeBundleDTO,
  BrandedAppSectionDTO,
} from "@/types/branded-app";

export interface AppSectionsRendererProps {
  bundle: BrandedAppRuntimeBundleDTO;
  sections: BrandedAppSectionDTO[];
  activeTabId: string;
  isHomeTab?: boolean;
  activeCity?: string | null;
  isPreview?: boolean;
  builderMode?: boolean;
  selectedSectionId?: string | null;
  activeTourismChannel?: string;
  onTourismChannelChange?: (ch: string) => void;
  onOpenQuote?: (destination?: string, prefill?: any) => void;
  onSelectProductForModifiers?: (product: any) => void;
  onInspectProduct?: (product: any) => void;
  onInspectTourismItem?: (item: any) => void;
  onInspectClassifiedItem?: (item: any) => void;
  onInspectEventItem?: (item: any) => void;
  onInspectJob?: (job: any) => void;
  onBookService?: (service: any) => void;
  onBuyEventTicket?: (event: any, lot: any) => void;
  onNavigateTab?: (tabId: string) => void;
  onOpenPortalModule?: (module: PortalModuleKey) => void;
  isB2BGated?: boolean;
  isAuthenticatedClient?: boolean;
  clientPriceTableName?: string | null;
  onRequireAuth?: () => void;
  corporateAgencyApproved?: boolean;
  corporateAccount?: any | null;
  isFieldRep?: boolean;
  onOpenDirectChat?: () => void;
  onEscalateToStoreChat?: () => void;
}

function resolveSectionProducts(
  section: BrandedAppSectionDTO,
  bundle: BrandedAppRuntimeBundleDTO,
): any[] {
  const limit = section.items_limit || 12;
  const products = bundle.products || [];

  if (section.source_type === "category" && section.source_id) {
    return products
      .filter(
        (p: any) =>
          String(p.category_id || "") === String(section.source_id) ||
          (Array.isArray(p.categoryIds) && p.categoryIds.map(String).includes(String(section.source_id))),
      )
      .slice(0, limit);
  }
  if (section.source_type === "collection" && section.source_id) {
    const col = (bundle.collections || []).find((c) => c.id === section.source_id);
    if (!col) return [];
    const idSet = new Set(col.product_ids);
    return products.filter((p: any) => idSet.has(String(p.id))).slice(0, limit);
  }
  if (section.source_type === "featured") {
    return products.filter((p: any) => Boolean(p.is_featured)).slice(0, limit);
  }
  if (section.source_type === "offers") {
    return products
      .filter((p: any) => Number(p.compareAtCents || 0) > Number(p.priceCents || 0))
      .slice(0, limit);
  }
  if (section.source_type === "cms_collection") {
    return [];
  }
  return products.slice(0, limit);
}

function TourismPackageCard({
  item,
  onOpenQuote,
  onInspect,
}: {
  item: any;
  onOpenQuote?: (destination?: string, prefill?: any) => void;
  onInspect?: (item: any) => void;
}) {
  const imageUrl =
    item.cover_url || item.coverUrl || item.image_url || item.gallery_urls?.[0] || null;
  const priceCents = Number(item.price_cents ?? item.priceCents ?? item.price_min_cents ?? 0);
  const rawMaxInstallments = Number(
    item.max_installments ?? item.installments_max ?? item.attributes?.max_installments ?? 0,
  );
  const maxInstallments =
    Number.isFinite(rawMaxInstallments) && rawMaxInstallments > 1 ? Math.floor(rawMaxInstallments) : 0;
  const installmentCents = priceCents > 0 && maxInstallments > 1 ? Math.ceil(priceCents / maxInstallments) : 0;
  const durationLabel =
    item.duration_label ||
    item.duration ||
    (item.nights ? `${item.nights} noites` : null) ||
    (item.duration_nights ? `${item.duration_nights} noites` : null) ||
    (item.duration_days ? `${item.duration_days} diárias` : null) ||
    item.attributes?.duration ||
    null;
  const destinationLabel = item.destination || item.location || item.city || null;
  const badgeLabel = item.category || (item.is_featured ? "Destaque" : "Pacote");

  return (
    <article className="rounded-2xl border border-border bg-card overflow-hidden flex flex-col justify-between h-full">
      <button
        type="button"
        onClick={() => (onInspect ? onInspect(item) : onOpenQuote?.(destinationLabel || item.title))}
        className="block text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="aspect-4/3 w-full bg-muted overflow-hidden relative">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={item.title}
              className="size-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="size-full flex items-center justify-center text-muted-foreground">
              <AirplaneTilt className="size-10" weight="duotone" />
            </div>
          )}
          {badgeLabel && (
            <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-card/95 border border-border text-xs font-bold text-foreground">
              {badgeLabel}
            </span>
          )}
          {durationLabel && (
            <span className="absolute top-3 right-3 px-3 py-1 rounded-full bg-foreground/85 text-background text-xs font-bold">
              {durationLabel}
            </span>
          )}
        </div>
        <div className="p-4 space-y-2">
          {destinationLabel && (
            <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1 truncate">
              <MapPin className="size-3.5 text-primary shrink-0" weight="fill" />
              <span className="truncate">{destinationLabel}</span>
            </p>
          )}
          <h3 className="text-sm font-extrabold text-foreground line-clamp-2 break-words">
            {item.title}
          </h3>
          {priceCents > 0 ? (
            <div className="pt-1 space-y-1">
              <span className="text-xs text-muted-foreground block">A partir de</span>
              <p className="text-base font-black font-mono tabular-nums text-primary">
                {formatMoney(priceCents)}
              </p>
              {maxInstallments > 1 && installmentCents > 0 && (
                <p className="text-xs font-semibold text-muted-foreground">
                  em até {maxInstallments}x de {formatMoney(installmentCents)}
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs font-semibold text-primary pt-1">Tarifa sob consulta</p>
          )}
        </div>
      </button>
      <div className="p-4 pt-0 flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => (onInspect ? onInspect(item) : onOpenQuote?.(destinationLabel || item.title))}
          className="flex-1 h-11 min-h-11 rounded-lg text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Ver Pacote
        </Button>
        {onOpenQuote && (
          <Button
            type="button"
            onClick={() => onOpenQuote(destinationLabel || item.title)}
            className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Cotar
          </Button>
        )}
      </div>
    </article>
  );
}

export function ServiceBookingCard({
  service,
  onBook,
}: {
  service: any;
  onBook?: (service: any) => void;
}) {
  const priceCents = Number(service.price_cents || 0);
  const durationMin = Number(service.duration_minutes || 0);
  const imageUrl = service.image_url || service.cover_url || null;

  return (
    <article className="rounded-2xl border border-border bg-card overflow-hidden flex flex-col justify-between h-full">
      <div className="space-y-0">
        {imageUrl && (
          <div className="aspect-4/3 w-full bg-muted overflow-hidden">
            <img src={imageUrl} alt={service.title} className="size-full object-cover" loading="lazy" />
          </div>
        )}
        <div className="p-4 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            {service.category && <Badge variant="secondary">{service.category}</Badge>}
            {durationMin > 0 && (
              <span className="inline-flex items-center gap-1 text-xs font-mono text-muted-foreground">
                <Clock className="size-3.5" />
                <span>{durationMin} min</span>
              </span>
            )}
          </div>
          <h3 className="text-sm font-bold text-foreground line-clamp-2">{service.title}</h3>
          {service.description && (
            <p className="text-xs text-muted-foreground line-clamp-2">{service.description}</p>
          )}
          <p className="text-base font-black font-mono text-primary">
            {priceCents > 0 ? formatMoney(priceCents) : "Sob consulta"}
          </p>
        </div>
      </div>

      <div className="p-4 pt-0">
        <Button
          type="button"
          onClick={() => onBook?.(service)}
          className="w-full h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CalendarDots className="size-4" weight="bold" />
          <span>Agendar Horário</span>
        </Button>
      </div>
    </article>
  );
}

export function ClassifiedPortfolioCard({
  item,
  onInspect,
}: {
  item: any;
  onInspect?: (item: any) => void;
}) {
  const imageUrl =
    (Array.isArray(item.images) ? item.images[0] : null) || item.cover_url || null;
  const priceCents = Number(item.price_cents || 0);

  return (
    <article className="rounded-2xl border border-border bg-card overflow-hidden flex flex-col justify-between h-full">
      <button
        type="button"
        onClick={() => onInspect?.(item)}
        className="block text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="aspect-4/3 w-full bg-muted overflow-hidden relative">
          {imageUrl ? (
            <img src={imageUrl} alt={item.title} className="size-full object-cover" loading="lazy" />
          ) : (
            <div className="size-full flex items-center justify-center text-muted-foreground">
              <Package className="size-8" />
            </div>
          )}
          {item.deal_type && (
            <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-card/90 border border-border text-xs font-bold text-foreground">
              {item.deal_type}
            </span>
          )}
        </div>
        <div className="p-4 space-y-2">
          <h3 className="text-sm font-bold text-foreground line-clamp-2 break-words">{item.title}</h3>
          {(item.city || item.location_name) && (
            <p className="text-xs text-muted-foreground break-words">
              {item.location_name || item.city}
            </p>
          )}
          <p className="text-base font-black font-mono tabular-nums text-primary">
            {priceCents > 0 ? formatMoney(priceCents) : "Consulte"}
          </p>
        </div>
      </button>
      <div className="p-4 pt-0">
        <Button
          type="button"
          variant="outline"
          onClick={() => onInspect?.(item)}
          className="w-full h-11 min-h-11 rounded-lg text-xs font-bold cursor-pointer"
        >
          Ver Detalhes
        </Button>
      </div>
    </article>
  );
}

export function BrandedProductItemCard({
  product,
  storeName,
  onSelectWithModifiers,
  onInspectProduct,
  forceModifiersModal = false,
  isB2BGated = false,
  isAuthenticatedClient = false,
  clientPriceTableName,
  onRequireAuth,
}: {
  product: any;
  storeName: string;
  onSelectWithModifiers?: (p: any) => void;
  onInspectProduct?: (p: any) => void;
  forceModifiersModal?: boolean;
  isB2BGated?: boolean;
  isAuthenticatedClient?: boolean;
  clientPriceTableName?: string | null;
  onRequireAuth?: () => void;
}) {
  const { setCartData, setIsCartOpen } = useCartContext();
  const [adding, setAdding] = useState(false);

  const hasModifiers = Boolean(product.hasModifiers || forceModifiersModal);
  const priceCents = Number(product.priceCents ?? product.price_cents ?? 0);
  const compareCents = Number(product.compareAtCents ?? product.compare_at_cents ?? 0);
  const discountPct =
    compareCents > priceCents && compareCents > 0
      ? Math.round(((compareCents - priceCents) / compareCents) * 100)
      : 0;
  void storeName;

  const handlePrimaryAction = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isB2BGated && !isAuthenticatedClient) {
      if (onRequireAuth) {
        onRequireAuth();
      } else if (onInspectProduct) {
        onInspectProduct(product);
      }
      return;
    }
    if (hasModifiers && onSelectWithModifiers) {
      onSelectWithModifiers(product);
      return;
    }
    if (onInspectProduct) {
      onInspectProduct(product);
      return;
    }
    setAdding(true);
    try {
      const res = await addToCart({ data: { productId: product.id, quantity: 1 } });
      if ((res as any)?.status === "error") {
        toast.error((res as any)?.message || "Não foi possível adicionar o item.");
        return;
      }
      if ((res as any)?.cart) {
        setCartData((res as any).cart);
        setIsCartOpen(true);
      }
      toast.success("Adicionado à sacola!");
    } catch {
      toast.error("Não foi possível adicionar o item.");
    } finally {
      setAdding(false);
    }
  };

  return (
    <article className="rounded-2xl border border-border bg-card overflow-hidden flex flex-col justify-between h-full">
      <button
        type="button"
        onClick={() => onInspectProduct?.(product)}
        className="block text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="aspect-4/3 w-full bg-muted overflow-hidden relative">
          {product.coverUrl || product.image_url ? (
            <img
              src={product.coverUrl || product.image_url}
              alt={product.title}
              className="size-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="size-full flex items-center justify-center text-muted-foreground">
              <Package className="size-8" />
            </div>
          )}
          {discountPct > 0 && !isB2BGated && (
            <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-primary text-primary-foreground text-xs font-bold">
              -{discountPct}%
            </span>
          )}
        </div>
        <div className="p-4 space-y-1">
          <h3 className="text-sm font-bold text-foreground line-clamp-2">{product.title}</h3>
          {isB2BGated && !isAuthenticatedClient ? (
            <div className="pt-1">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted text-muted-foreground text-2xs font-semibold">
                Preços exclusivos para clientes credenciados
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-base font-black font-mono text-primary">{formatMoney(priceCents)}</p>
              {compareCents > priceCents && (
                <span className="text-xs font-mono line-through text-muted-foreground">
                  {formatMoney(compareCents)}
                </span>
              )}
              {clientPriceTableName && (
                <span className="px-2 py-1 rounded-full bg-primary/10 text-primary text-2xs font-semibold">
                  Tabela {clientPriceTableName}
                </span>
              )}
            </div>
          )}
        </div>
      </button>
      <div className="p-4 pt-0">
        {isB2BGated && !isAuthenticatedClient ? (
          <Button
            type="button"
            onClick={handlePrimaryAction}
            className="w-full h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <LockKey className="size-4" />
            <span>Ver Preço & Credenciar</span>
          </Button>
        ) : (
          <Button
            type="button"
            onClick={handlePrimaryAction}
            disabled={adding}
            className="w-full h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" />
            <span>{hasModifiers ? "Personalizar" : "Ver & Comprar"}</span>
          </Button>
        )}
      </div>
    </article>
  );
}

function InfiniteCatalogSection({
  bundle,
  section,
  onSelectProductForModifiers,
  onInspectProduct,
  onInspectTourismItem,
  onInspectClassifiedItem,
  onInspectEventItem,
  onBookService,
  onBuyEventTicket,
  onOpenQuote,
  isB2BGated = false,
  isAuthenticatedClient = false,
  clientPriceTableName,
  onRequireAuth,
}: {
  bundle: BrandedAppRuntimeBundleDTO;
  section: BrandedAppSectionDTO;
  onSelectProductForModifiers?: (product: any) => void;
  onInspectProduct?: (product: any) => void;
  onInspectTourismItem?: (item: any) => void;
  onInspectClassifiedItem?: (item: any) => void;
  onInspectEventItem?: (item: any) => void;
  onBookService?: (service: any) => void;
  onBuyEventTicket?: (event: any, lot: any) => void;
  onOpenQuote?: (dest?: string) => void;
  isB2BGated?: boolean;
  isAuthenticatedClient?: boolean;
  clientPriceTableName?: string | null;
  onRequireAuth?: () => void;
}) {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("todas");
  const [layout, setLayout] = useState<"grid" | "list">(
    section.layout_mode === "list" ? "list" : "grid",
  );
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const taxonomy = useMemo(
    () =>
      resolveBrandedAppNicheTaxonomy(
        bundle.appConfig.template_id,
        bundle.store.primary_niche_id,
      ),
    [bundle.appConfig.template_id, bundle.store.primary_niche_id],
  );
  const isTourismTemplate = taxonomy.templateId === "tourism_cvc";
  const itemKind: "products" | "tourism" | "events" | "services" | "classifieds" =
    (section.source_type === "tourism" || isTourismTemplate) && bundle.tourismItems.length > 0
      ? "tourism"
      : section.source_type === "events" ||
          (taxonomy.templateId === "events_sympla" && bundle.events.length > 0 && bundle.products.length === 0)
        ? "events"
        : section.source_type === "services" ||
            (taxonomy.templateId === "services_agenda" && bundle.services.length > 0 && bundle.products.length === 0)
          ? "services"
          : section.source_type === "classifieds" ||
              (bundle.classifieds.length > 0 && bundle.products.length === 0 && bundle.services.length === 0)
            ? "classifieds"
            : "products";

  const limit = section.items_limit || 12;

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    isError,
    refetch,
  } = useInfiniteQuery({
    queryKey: [
      "branded-app-infinite",
      bundle.store.id,
      section.id,
      itemKind,
      selectedCategoryId,
      searchTerm.trim(),
    ],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      getBrandedAppInfiniteCatalogFn({
        data: {
          storeId: bundle.store.id,
          offset: Number(pageParam || 0),
          limit,
          categoryId: selectedCategoryId === "todas" ? null : selectedCategoryId,
          collectionId: section.source_type === "collection" ? section.source_id || null : null,
          search: searchTerm.trim() || null,
          itemKind,
        },
      }),
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.nextOffset : undefined),
  });

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasNextPage || isFetchingNextPage) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { rootMargin: "240px" },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const preloadedItems = useMemo(() => {
    if (selectedCategoryId !== "todas" || searchTerm.trim().length > 0) return [];
    if (itemKind === "tourism") return bundle.tourismItems || [];
    if (itemKind === "events") return bundle.events || [];
    if (itemKind === "services") return bundle.services || [];
    if (itemKind === "classifieds") return bundle.classifieds || [];
    return bundle.products || [];
  }, [bundle, itemKind, selectedCategoryId, searchTerm]);

  const items = useMemo(() => {
    const fetched = (data?.pages || []).flatMap((p) => p.items || []);
    return fetched.length > 0 ? fetched : preloadedItems;
  }, [data, preloadedItems]);

  return (
    <section aria-label={section.title || "Explorar catálogo"} className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-foreground tracking-tight">
            {section.title || "Explorar Catálogo Completo"}
          </h2>
          {section.config?.subtitle && (
            <p className="text-xs text-muted-foreground">{section.config.subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <MagnifyingGlass className="size-4 text-muted-foreground absolute left-3 top-3.5" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar no app..."
              aria-label="Buscar itens do catálogo"
              className="h-11 min-h-11 pl-9 rounded-xl text-xs bg-card"
            />
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={() => setLayout((prev) => (prev === "grid" ? "list" : "grid"))}
            aria-label={layout === "grid" ? "Alternar para visualização em lista" : "Alternar para grade"}
            className="size-11 min-h-11 min-w-11 p-0 rounded-lg shrink-0 cursor-pointer"
          >
            {layout === "grid" ? <Rows className="size-4" /> : <SquaresFour className="size-4" />}
          </Button>
        </div>
      </div>

      {/* Filtro Rápido por Categoria */}
      {(itemKind === "products" || itemKind === "services") && bundle.categories.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar pb-1">
          <Button
            type="button"
            variant={selectedCategoryId === "todas" ? "default" : "outline"}
            size="sm"
            onClick={() => setSelectedCategoryId("todas")}
            className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Todos
          </Button>
          {bundle.categories.map((cat) => (
            <Button
              key={cat.id}
              type="button"
              variant={selectedCategoryId === cat.id ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedCategoryId(cat.id)}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {cat.name}
            </Button>
          ))}
        </div>
      )}

      {isLoading && items.length === 0 ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          <Skeleton className="h-56 w-full rounded-2xl" />
          <Skeleton className="h-56 w-full rounded-2xl" />
          <Skeleton className="h-56 w-full rounded-2xl" />
          <Skeleton className="h-56 w-full rounded-2xl" />
        </div>
      ) : isError && items.length === 0 ? (
        <ErrorState
          title="Erro ao carregar itens"
          description="Não foi possível carregar o catálogo completo agora."
          onRetry={() => refetch()}
        />
      ) : items.length === 0 ? (
        isTourismTemplate && !searchTerm.trim() ? (
          <div className="rounded-2xl border border-border bg-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-sm font-extrabold text-foreground">
                Roteiros e Pacotes Personalizados
              </h3>
              <p className="text-xs text-muted-foreground">
                Solicite uma cotação sob medida com especialistas da {bundle.store.name} ou publique seu primeiro pacote.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                onClick={() => onOpenQuote?.("Roteiro Personalizado")}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Cotar Roteiro
              </Button>
            </div>
          </div>
        ) : (
          <EmptyState
            title="Nenhum item encontrado"
            description="Ajuste sua busca ou explore outras categorias acima."
          />
        )
      ) : (
        <div
          className={cn(
            layout === "list"
              ? "grid grid-cols-1 md:grid-cols-2 gap-3"
              : "grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3",
          )}
        >
          {items.map((item: any) => {
            if (itemKind === "tourism" || isTourismTemplate) {
              return (
                <TourismPackageCard
                  key={item.id}
                  item={item}
                  onOpenQuote={onOpenQuote}
                  onInspect={itemKind === "tourism" ? onInspectTourismItem : onInspectProduct}
                />
              );
            }
            if (itemKind === "services") {
              return <ServiceBookingCard key={item.id} service={item} onBook={onBookService} />;
            }
            if (itemKind === "classifieds") {
              return (
                <ClassifiedPortfolioCard
                  key={item.id}
                  item={item}
                  onInspect={onInspectClassifiedItem}
                />
              );
            }
            if (itemKind === "events") {
              const lots = Array.isArray(item.ticket_lots) ? item.ticket_lots : [];
              const firstLot =
                lots.find(
                  (l: any) =>
                    l.status !== "closed" &&
                    ((l.capacity || 0) === 0 || (l.sold_count || 0) < l.capacity),
                ) || lots[0] || null;
              return (
                <div key={item.id} className="space-y-2">
                  <EventHorizontalCard
                    id={item.id}
                    title={item.title}
                    eventDate={item.event_date}
                    location={item.location}
                    venue={item.venue || item.venue_name}
                    coverImage={item.cover_image || item.cover_image_url}
                    priceCents={item.price_min_cents ?? item.min_price_cents}
                    isFree={Boolean(item.is_free)}
                    onSelect={() => onInspectEventItem?.(item)}
                  />
                  {firstLot && onBuyEventTicket && (
                    <Button
                      type="button"
                      onClick={() => onBuyEventTicket(item, firstLot)}
                      className="w-full h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Ticket className="size-4" />
                      <span>Garantir Ingresso</span>
                    </Button>
                  )}
                </div>
              );
            }
            return (
              <BrandedProductItemCard
                key={item.id}
                product={item}
                storeName={bundle.store.name}
                onSelectWithModifiers={onSelectProductForModifiers}
                onInspectProduct={onInspectProduct}
                isB2BGated={isB2BGated}
                isAuthenticatedClient={isAuthenticatedClient}
                clientPriceTableName={clientPriceTableName}
                onRequireAuth={onRequireAuth}
              />
            );
          })}
        </div>
      )}

      <div ref={sentinelRef} className="pt-2 flex justify-center">
        {isFetchingNextPage ? (
          <div className="inline-flex items-center gap-2 text-xs text-muted-foreground py-3">
            <CircleNotch className="size-4 animate-spin motion-reduce:animate-none" />
            <span>Carregando mais itens...</span>
          </div>
        ) : hasNextPage ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => fetchNextPage()}
            className="h-11 min-h-11 px-6 rounded-lg text-xs font-bold cursor-pointer"
          >
            Carregar mais
          </Button>
        ) : null}
      </div>
    </section>
  );
}

function renderItemsCollection(
  items: any[],
  layoutMode: AppSectionLayoutMode,
  renderItem: (item: any, index: number) => React.ReactNode,
  title?: string | null,
) {
  if (layoutMode === "carousel") {
    return (
      <HorizontalRail title={title || ""} hideHeader={!title}>
        {items.map((item, idx) => (
          <div key={item.id || idx} className="w-64 sm:w-72 shrink-0 snap-start">
            {renderItem(item, idx)}
          </div>
        ))}
      </HorizontalRail>
    );
  }

  if (layoutMode === "bento") {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {items.map((item, idx) => (
          <div key={item.id || idx} className={idx === 0 ? "sm:col-span-2" : undefined}>
            {renderItem(item, idx)}
          </div>
        ))}
      </div>
    );
  }

  if (layoutMode === "list") {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {items.map((item, idx) => (
          <div key={item.id || idx}>{renderItem(item, idx)}</div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
      {items.map((item, idx) => (
        <div key={item.id || idx}>{renderItem(item, idx)}</div>
      ))}
    </div>
  );
}

export function doesSectionMatchCity(
  cityFilter?: string | null,
  activeCity?: string | null,
): boolean {
  if (!cityFilter || !cityFilter.trim() || !activeCity || !activeCity.trim()) {
    return true;
  }
  const targetCity = activeCity.trim().toLowerCase();
  const allowedCities = cityFilter
    .split(",")
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  return allowedCities.includes(targetCity);
}

function formatShortEventDate(rawDate?: string | null): string {
  if (!rawDate) return "Data a confirmar";
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return String(rawDate);
  return parsed.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function DeliveryMenuSection({
  title,
  products,
  categories,
  layoutMode,
  storeName,
  onSelectProductForModifiers,
  onInspectProduct,
  isB2BGated,
  isAuthenticatedClient,
  clientPriceTableName,
  onRequireAuth,
}: {
  title?: string | null;
  products: any[];
  categories: BrandedAppRuntimeBundleDTO["categories"];
  layoutMode: AppSectionLayoutMode;
  storeName: string;
  onSelectProductForModifiers?: (p: any) => void;
  onInspectProduct?: (p: any) => void;
  isB2BGated?: boolean;
  isAuthenticatedClient?: boolean;
  clientPriceTableName?: string | null;
  onRequireAuth?: () => void;
}) {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("todas");

  const filteredProducts = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return products.filter((item: any) => {
      if (
        selectedCategoryId !== "todas" &&
        String(item.category_id || "") !== String(selectedCategoryId)
      ) {
        return false;
      }
      if (query) {
        const hay = `${item.title || ""} ${item.description || ""} ${item.category_name || ""}`.toLowerCase();
        return hay.includes(query);
      }
      return true;
    });
  }, [products, searchTerm, selectedCategoryId]);

  return (
    <section aria-label={title || "Cardápio Digital"} className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold text-foreground tracking-tight">
          {title || "Cardápio Digital"}
        </h2>
        <div className="relative w-full sm:w-72">
          <MagnifyingGlass className="size-4 text-muted-foreground absolute left-3 top-3.5" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar no cardápio..."
            aria-label="Buscar itens do cardápio"
            className="h-11 min-h-11 pl-9 rounded-lg text-xs bg-card focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      </div>

      {categories.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar pb-1">
          <Button
            type="button"
            variant={selectedCategoryId === "todas" ? "default" : "outline"}
            size="sm"
            onClick={() => setSelectedCategoryId("todas")}
            className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Todos
          </Button>
          {categories.map((cat) => (
            <Button
              key={cat.id}
              type="button"
              variant={selectedCategoryId === cat.id ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedCategoryId(cat.id)}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {cat.name}
            </Button>
          ))}
        </div>
      )}

      {filteredProducts.length === 0 ? (
        <EmptyState
          title="Nenhum item encontrado no cardápio"
          description="Ajuste a busca ou selecione outra categoria."
        />
      ) : (
        renderItemsCollection(
          filteredProducts,
          layoutMode === "carousel" ? "grid" : layoutMode,
          (p) => (
            <BrandedProductItemCard
              product={p}
              storeName={storeName}
              onSelectWithModifiers={onSelectProductForModifiers}
              onInspectProduct={onInspectProduct}
              forceModifiersModal={Boolean(onSelectProductForModifiers)}
              isB2BGated={isB2BGated}
              isAuthenticatedClient={isAuthenticatedClient}
              clientPriceTableName={clientPriceTableName}
              onRequireAuth={onRequireAuth}
            />
          ),
        )
      )}
    </section>
  );
}

function EventsSymplaSection({
  events,
  title,
  onInspectEventItem,
  onBuyEventTicket,
  onOpenMyTickets,
}: {
  events: any[];
  title?: string | null;
  onInspectEventItem?: (ev: any) => void;
  onBuyEventTicket?: (ev: any, lot: any) => void;
  onOpenMyTickets?: () => void;
}) {
  const [dateFilter, setDateFilter] = useState<"all" | "week" | "month">("all");
  const [locationFilter, setLocationFilter] = useState<string>("todos");
  const [categoryFilter, setCategoryFilter] = useState<string>("todas");

  const locations = useMemo(() => {
    const set = new Set<string>();
    for (const ev of events) {
      const loc = String(ev.city || ev.location || ev.venue || ev.venue_name || "").trim();
      if (loc) set.add(loc);
    }
    return Array.from(set);
  }, [events]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const ev of events) {
      const cat = String(ev.category || "").trim();
      if (cat) set.add(cat);
    }
    return Array.from(set);
  }, [events]);

  const filteredEvents = useMemo(() => {
    const now = Date.now();
    const weekLimit = now + 7 * 24 * 60 * 60 * 1000;
    const monthLimit = now + 31 * 24 * 60 * 60 * 1000;

    return events.filter((ev) => {
      if (categoryFilter !== "todas" && String(ev.category || "").trim() !== categoryFilter) {
        return false;
      }
      if (locationFilter !== "todos") {
        const evLoc = String(ev.city || ev.location || ev.venue || ev.venue_name || "").trim();
        if (evLoc !== locationFilter) return false;
      }
      if (dateFilter !== "all" && ev.event_date) {
        const ts = new Date(ev.event_date).getTime();
        if (!Number.isNaN(ts)) {
          if (dateFilter === "week" && (ts < now - 86400000 || ts > weekLimit)) return false;
          if (dateFilter === "month" && (ts < now - 86400000 || ts > monthLimit)) return false;
        }
      }
      return true;
    });
  }, [events, dateFilter, locationFilter, categoryFilter]);

  if (events.length === 0) {
    return (
      <section aria-label={title || "Eventos"} className="space-y-3">
        {title && (
          <h2 className="text-lg font-extrabold text-foreground tracking-tight">{title}</h2>
        )}
        <EmptyState
          title="Nenhum evento publicado"
          description="Os próximos eventos e lotes de ingressos aparecerão aqui."
        />
      </section>
    );
  }

  const featuredEvent = filteredEvents[0] || null;
  const featuredLots = Array.isArray(featuredEvent?.ticket_lots) ? featuredEvent.ticket_lots : [];
  const featuredFirstLot =
    featuredLots.find(
      (l: any) =>
        l.status !== "closed" && ((l.capacity || 0) === 0 || (l.sold_count || 0) < l.capacity),
    ) ||
    featuredLots[0] ||
    null;
  const featuredCover = featuredEvent?.cover_image || featuredEvent?.cover_image_url || null;
  const featuredMinPrice = Number(
    featuredFirstLot?.price_cents ?? featuredEvent?.price_min_cents ?? featuredEvent?.min_price_cents ?? 0,
  );

  return (
    <section aria-label={title || "Eventos e Ingressos"} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold text-foreground tracking-tight">
          {title || "Eventos e Ingressos"}
        </h2>
        {onOpenMyTickets && (
          <Button
            type="button"
            variant="outline"
            onClick={onOpenMyTickets}
            className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <QrCode className="size-4 text-primary" weight="bold" />
            <span>Meus Ingressos QR</span>
          </Button>
        )}
      </div>

      {/* Hero do Evento em Destaque */}
      {featuredEvent && (
        <article className="rounded-2xl border border-border bg-card overflow-hidden">
          {featuredCover && (
            <div className="aspect-video w-full bg-muted overflow-hidden relative">
              <img
                src={featuredCover}
                alt={featuredEvent.title}
                className="size-full object-cover"
              />
              {featuredEvent.category && (
                <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-card/95 border border-border text-xs font-bold text-foreground">
                  {featuredEvent.category}
                </span>
              )}
            </div>
          )}
          <div className="p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground font-mono">
              <span className="inline-flex items-center gap-1">
                <CalendarDots className="size-4 text-primary" weight="bold" />
                <span>{formatShortEventDate(featuredEvent.event_date)}</span>
              </span>
              {(featuredEvent.venue || featuredEvent.venue_name || featuredEvent.location) && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-4 text-primary" weight="bold" />
                  <span>{featuredEvent.venue || featuredEvent.venue_name || featuredEvent.location}</span>
                </span>
              )}
            </div>
            <h3 className="text-base sm:text-lg font-extrabold text-foreground tracking-tight">
              {featuredEvent.title}
            </h3>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div>
                <span className="text-xs text-muted-foreground block">Ingressos a partir de</span>
                <span className="text-base font-black font-mono text-primary">
                  {featuredEvent.is_free || featuredMinPrice === 0
                    ? "Gratuito"
                    : formatMoney(featuredMinPrice)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onInspectEventItem?.(featuredEvent)}
                  className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Detalhes
                </Button>
                {featuredFirstLot && onBuyEventTicket && (
                  <Button
                    type="button"
                    onClick={() => onBuyEventTicket(featuredEvent, featuredFirstLot)}
                    className="h-11 min-h-11 px-5 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Ticket className="size-4" weight="bold" />
                    <span>Garantir Ingresso</span>
                  </Button>
                )}
              </div>
            </div>
          </div>
        </article>
      )}

      {/* Filtros por Data, Local e Categoria */}
      <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar pb-1">
        {(
          [
            { id: "all", label: "Todas as datas" },
            { id: "week", label: "Esta semana" },
            { id: "month", label: "Este mês" },
          ] as const
        ).map((opt) => (
          <Button
            key={opt.id}
            type="button"
            variant={dateFilter === opt.id ? "default" : "outline"}
            size="sm"
            onClick={() => setDateFilter(opt.id)}
            className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {opt.label}
          </Button>
        ))}

        {locations.length > 0 && (
          <>
            <Button
              type="button"
              variant={locationFilter === "todos" ? "secondary" : "outline"}
              size="sm"
              onClick={() => setLocationFilter("todos")}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Todos os locais
            </Button>
            {locations.map((loc) => (
              <Button
                key={loc}
                type="button"
                variant={locationFilter === loc ? "default" : "outline"}
                size="sm"
                onClick={() => setLocationFilter(loc)}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold shrink-0 gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MapPin className="size-3.5" weight="bold" />
                <span>{loc}</span>
              </Button>
            ))}
          </>
        )}

        {categories.length > 0 && (
          <>
            <Button
              type="button"
              variant={categoryFilter === "todas" ? "secondary" : "outline"}
              size="sm"
              onClick={() => setCategoryFilter("todas")}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Todas categorias
            </Button>
            {categories.map((cat) => (
              <Button
                key={cat}
                type="button"
                variant={categoryFilter === cat ? "default" : "outline"}
                size="sm"
                onClick={() => setCategoryFilter(cat)}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {cat}
              </Button>
            ))}
          </>
        )}
      </div>

      {/* Cards de Eventos + Lotes de Ingressos */}
      {filteredEvents.length === 0 ? (
        <EmptyState
          title="Nenhum evento neste filtro"
          description="Altere a data ou categoria para ver a programação completa."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredEvents.map((ev) => {
            const lots = Array.isArray(ev.ticket_lots) ? ev.ticket_lots : [];
            const activeLots = lots.filter(
              (l: any) =>
                l.status !== "closed" && ((l.capacity || 0) === 0 || (l.sold_count || 0) < l.capacity),
            );
            const displayLots = (activeLots.length > 0 ? activeLots : lots).slice(0, 3);
            const cover = ev.cover_image || ev.cover_image_url || null;

            return (
              <article
                key={ev.id}
                className="rounded-2xl border border-border bg-card overflow-hidden flex flex-col justify-between"
              >
                <div className="p-4 flex items-start gap-3">
                  <div className="w-24 aspect-4/3 rounded-xl overflow-hidden bg-muted shrink-0">
                    {cover ? (
                      <img src={cover} alt={ev.title} className="size-full object-cover" loading="lazy" />
                    ) : (
                      <div className="size-full flex items-center justify-center text-muted-foreground">
                        <CalendarDots className="size-6" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    {ev.category && <Badge variant="secondary">{ev.category}</Badge>}
                    <button
                      type="button"
                      onClick={() => onInspectEventItem?.(ev)}
                      className="text-left text-sm font-extrabold text-foreground hover:text-primary line-clamp-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                    >
                      {ev.title}
                    </button>
                    <p className="text-xs text-muted-foreground font-mono">
                      {formatShortEventDate(ev.event_date)}
                    </p>
                    {(ev.venue || ev.venue_name || ev.location) && (
                      <p className="text-xs text-muted-foreground truncate">
                        {ev.venue || ev.venue_name || ev.location}
                      </p>
                    )}
                  </div>
                </div>

                {displayLots.length > 0 && (
                  <div className="divide-y divide-border/60 border-t border-border/60 px-4">
                    {displayLots.map((lot: any) => {
                      const lotPrice = Number(lot.price_cents ?? 0);
                      return (
                        <div
                          key={lot.id || lot.name}
                          className="py-3 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-foreground truncate">
                              {lot.name || "Lote Disponível"}
                            </p>
                            <p className="text-xs font-mono font-bold text-primary">
                              {ev.is_free || lotPrice === 0 ? "Gratuito" : formatMoney(lotPrice)}
                            </p>
                          </div>
                          {onBuyEventTicket && (
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => onBuyEventTicket(ev, lot)}
                              className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-1 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Ticket className="size-4" />
                              <span>Garantir</span>
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function AppSectionsRenderer({
  bundle,
  sections,
  activeTabId,
  isHomeTab = false,
  activeCity,
  isPreview = false,
  builderMode = false,
  selectedSectionId = null,
  activeTourismChannel = "pacotes",
  onTourismChannelChange,
  onOpenQuote,
  onSelectProductForModifiers,
  onInspectProduct,
  onInspectTourismItem,
  onInspectClassifiedItem,
  onInspectEventItem,
  onInspectJob,
  onBookService,
  onBuyEventTicket,
  onNavigateTab,
  onOpenPortalModule,
  isB2BGated = false,
  isAuthenticatedClient = false,
  clientPriceTableName,
  onRequireAuth,
  corporateAgencyApproved = false,
  corporateAccount = null,
  isFieldRep = false,
  onOpenDirectChat,
  onEscalateToStoreChat,
}: AppSectionsRendererProps) {
  const [copilotQuoteOpen, setCopilotQuoteOpen] = useState(false);
  const [mobileQuoteFormExpanded, setMobileQuoteFormExpanded] = useState(false);
  const taxonomy = useMemo(
    () =>
      resolveBrandedAppNicheTaxonomy(
        bundle.appConfig.template_id,
        bundle.store.primary_niche_id,
      ),
    [bundle.appConfig.template_id, bundle.store.primary_niche_id],
  );
  const canAccessCorporatePortal = Boolean(
    bundle.appConfig.niche_features.enableCorporateTravel !== false &&
      corporateAgencyApproved &&
      isAuthenticatedClient &&
      (corporateAccount || isFieldRep),
  );
  const effectiveHomeTab = isHomeTab || activeTabId === "home";

  const visibleSections = useMemo(
    () =>
      sections
        .filter((s) => {
          if (!s.is_active) return false;
          const tabMatch = s.tab_id === activeTabId || (effectiveHomeTab && !s.tab_id);
          if (!tabMatch) return false;
          if (!isPreview && !isBrandedAppSectionVisibleNow(s)) return false;
          return doesSectionMatchCity(s.city_filter, activeCity);
        })
        .sort((a, b) => a.section_order - b.section_order),
    [sections, activeTabId, effectiveHomeTab, activeCity, isPreview],
  );

  const scopeValue = useMemo(
    () => ({
      isBrandedApp: true,
      storeId: bundle.store.id,
      storeSlug: bundle.store.slug,
      onInspectProduct: (productOrId: any) => {
        if (!onInspectProduct) return;
        if (productOrId && typeof productOrId === "object" && productOrId.id) {
          onInspectProduct(productOrId);
          return;
        }
        const key = String(productOrId || "").trim();
        const found = (bundle.products || []).find(
          (p: any) => String(p.id) === key || String(p.slug) === key,
        );
        if (found) onInspectProduct(found);
      },
      onInspectClassified: (item: any) => onInspectClassifiedItem?.(item),
      onInspectEvent: (item: any) => onInspectEventItem?.(item),
      onInspectJob: (job: any) => onInspectJob?.(job),
      onBookService: (svc: any) => onBookService?.(svc),
      onOpenDirectChat,
      onNavigateTab,
      onOpenCatalog: () => {
        const catalogTab = bundle.appConfig.navigation_tabs.find(
          (t) => t.kind === "catalog" && t.enabled !== false,
        );
        onNavigateTab?.(catalogTab?.id || "catalogo");
      },
      onOpenPortalModule: () => {
        const portalTab = bundle.appConfig.navigation_tabs.find(
          (t) => t.kind === "client_portal" && t.enabled !== false,
        );
        onNavigateTab?.(portalTab?.id || "minha_area");
      },
    }),
    [
      bundle.store.id,
      bundle.store.slug,
      bundle.products,
      bundle.appConfig.navigation_tabs,
      onInspectProduct,
      onInspectClassifiedItem,
      onInspectEventItem,
      onInspectJob,
      onBookService,
      onOpenDirectChat,
      onNavigateTab,
    ],
  );

  if (visibleSections.length === 0) {
    if (isPreview && builderMode) {
      return (
        <BrandedAppScopeProvider value={scopeValue}>
          <div
            data-canvas-starter="true"
            className="rounded-2xl border border-border bg-card p-6 text-center space-y-4"
          >
            <div className="space-y-1">
              <h2 className="text-base font-extrabold text-foreground">
                Comece a montar esta tela
              </h2>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Aplique um modelo completo do seu segmento ou insira sua primeira seção visual.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2">
              <button
                type="button"
                data-builder-action="apply_recommended_template"
                data-builder-section-id={activeTabId || "home"}
                onClick={() => {
                  if (typeof window !== "undefined" && window.parent && window.parent !== window) {
                    window.parent.postMessage(
                      {
                        type: "WAESY_APP_PREVIEW_SECTION_ACTION",
                        action: "apply_recommended_template",
                        sectionId: activeTabId || "home",
                      },
                      window.location.origin,
                    );
                  }
                }}
                className="w-full sm:w-auto h-11 min-h-11 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Montar App Recomendado
              </button>
              <button
                type="button"
                data-builder-action="open_section_picker"
                data-builder-section-id={activeTabId || "home"}
                onClick={() => {
                  if (typeof window !== "undefined" && window.parent && window.parent !== window) {
                    window.parent.postMessage(
                      {
                        type: "WAESY_APP_PREVIEW_SECTION_ACTION",
                        action: "open_section_picker",
                        sectionId: activeTabId || "home",
                      },
                      window.location.origin,
                    );
                  }
                }}
                className="w-full sm:w-auto h-11 min-h-11 px-4 rounded-xl border border-border bg-background text-foreground text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Adicionar Seção
              </button>
            </div>
          </div>
        </BrandedAppScopeProvider>
      );
    }

    return (
      <BrandedAppScopeProvider value={scopeValue}>
        <EmptyState
          title="Nenhuma seção ativa nesta aba"
          description="Adicione seções ou aplique um template na biblioteca para montar esta tela."
        />
      </BrandedAppScopeProvider>
    );
  }

  return (
    <BrandedAppScopeProvider value={scopeValue}>
      <div className="space-y-6">
      {visibleSections.map((section) => {
        const renderedSection = (() => {
        // 0. Seções 100% nativas do catálogo expandido (Heros, Dock, Bento, Turismo, Serviços, FAQ, Social)
        const nativeView = renderNativeAppSectionView({
          section,
          bundle,
          onOpenQuote,
          onNavigateTab,
          onOpenDirectChat,
          onBookService,
        });
        if (nativeView !== null) {
          return nativeView;
        }

        // 1. Turismo: Dock Estilo CVC (com suporte completo a ServiceTile editável + imagem própria por item)
        if (section.section_type === "tourism_cvc_dock") {
          const customCards = Array.isArray(section.config?.cards) ? section.config.cards : [];
          if (customCards.length > 0) {
            const handleDockTileAction = (card: any, label: string) => {
              const normalizedChannel = label
                .toLowerCase()
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "");
              if (normalizedChannel.includes("corporativ") && onNavigateTab) {
                onTourismChannelChange?.("corporativo");
                const corpTab = bundle.appConfig.navigation_tabs.find(
                  (t) => t.kind === "corporate" && t.enabled,
                );
                if (corpTab) onNavigateTab(corpTab.id);
                return;
              }
              if (card.linkUrl) {
                const rawUrl = String(card.linkUrl).trim();
                if (rawUrl.startsWith("#")) {
                  const targetId = rawUrl.slice(1);
                  const foundTab = bundle.appConfig.navigation_tabs.find(
                    (t) => t.id === targetId || t.kind === targetId,
                  );
                  if (foundTab && onNavigateTab) {
                    onNavigateTab(foundTab.id);
                    return;
                  }
                }
                const safeHref = sanitizeBrandedAppHref(rawUrl, {
                  storeSlug: bundle.store.slug,
                });
                if (safeHref && typeof window !== "undefined") {
                  window.open(safeHref, "_blank", "noopener,noreferrer");
                  return;
                }
              }
              if (normalizedChannel.includes("hotel") || normalizedChannel.includes("hoteis")) {
                onTourismChannelChange?.("hoteis");
              } else if (normalizedChannel.includes("passag") || normalizedChannel.includes("voo") || normalizedChannel.includes("aereo")) {
                onTourismChannelChange?.("aereo");
              } else if (normalizedChannel.includes("cruzeir")) {
                onTourismChannelChange?.("cruzeiros");
              } else if (normalizedChannel.includes("circuit") || normalizedChannel.includes("rodovi")) {
                onTourismChannelChange?.("rodoviario");
              } else {
                onTourismChannelChange?.("pacotes");
              }
            };

            return (
              <section key={section.id} aria-label={section.title || "Serviços de viagem"} className="space-y-3">
                {section.title && (
                  <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                    {section.title}
                  </h2>
                )}
                <AppServiceDock
                  layout={section.layout_mode === "grid" ? "grid" : "rail"}
                  columnsMobile={2}
                  columnsDesktop={Math.min(5, Math.max(2, customCards.length))}
                >
                  {customCards.map((card: any, idx: number) => {
                    const tileId = String(card.id || `${section.id}-dock-${idx}`);
                    const label = String(card.title || `Serviço ${idx + 1}`);
                    const surfaceStyle =
                      card.surfaceStyle === "flat" ||
                      card.surfaceStyle === "outlined" ||
                      card.surfaceStyle === "soft_pill" ||
                      card.surfaceStyle === "filled"
                        ? card.surfaceStyle
                        : "squircle";
                    const presentation =
                      card.presentation === "text_only" ||
                      card.presentation === "icon_text" ||
                      card.presentation === "image_text" ||
                      card.presentation === "image_only" ||
                      card.presentation === "thumbnail_card" ||
                      card.presentation === "background_overlay"
                        ? card.presentation
                        : card.imageUrl
                          ? "image_text"
                          : "icon_text";
                    const orientation =
                      card.orientation === "bottom" ||
                      card.orientation === "left" ||
                      card.orientation === "right"
                        ? card.orientation
                        : "top";
                    const imageSize =
                      card.imageSize === "sm" ||
                      card.imageSize === "lg" ||
                      card.imageSize === "full"
                        ? card.imageSize
                        : "md";
                    return (
                      <ServiceTileView
                        key={tileId}
                        nodeId={tileId}
                        assets={{}}
                        props={{
                          label,
                          subtitle: card.subtitle ? String(card.subtitle) : undefined,
                          badgeText: card.tag ? String(card.tag) : undefined,
                          presentation,
                          imageUrl: card.imageUrl ? String(card.imageUrl) : null,
                          imageFit: card.imageFit === "cover" ? "cover" : "contain",
                          imageSize,
                          aspectRatio: "1/1",
                          iconName: card.icon ? String(card.icon) : "Compass",
                          surfaceStyle,
                          orientation,
                          disabled: false,
                          action: { type: "none" },
                        }}
                        onAction={() => handleDockTileAction(card, label)}
                      />
                    );
                  })}
                </AppServiceDock>
              </section>
            );
          }

          return (
            <section key={section.id} aria-label={section.title || "Serviços de viagem"} className="space-y-3">
              {section.title && (
                <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                  {section.title}
                </h2>
              )}
              <TourismNavigationDock
                activeId={activeTourismChannel}
                onSelect={(id) => {
                  onTourismChannelChange?.(id);
                  if (id === "corporativo" && onNavigateTab) {
                    const corpTab = bundle.appConfig.navigation_tabs.find((t) => t.kind === "corporate" && t.enabled);
                    if (corpTab) onNavigateTab(corpTab.id);
                  }
                }}
              />
            </section>
          );
        }

        // 2. Turismo: Cotador Direto na API InfoTravel/Wooba
        if (section.section_type === "travel_api_quoter") {
          const hasTourismDockAbove = visibleSections.some((s) => s.section_type === "tourism_cvc_dock");
          const whatsappDigits = (bundle.store.whatsapp || bundle.store.phone || "").replace(/\D/g, "");
          return (
            <section key={section.id} aria-label={section.title || "Cotação online"} className="space-y-4">
              {section.title && (
                <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                  {section.title}
                </h2>
              )}

              {/* Toggle unificado Busca por IA | Formulário (mobile minimalista + desktop rápido) */}
              <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    onClick={() => setCopilotQuoteOpen(true)}
                    className="flex-1 md:flex-none h-11 min-h-11 px-4 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>Cotar com Assistente</span>
                    <ArrowRight className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setMobileQuoteFormExpanded((v) => !v)}
                    className="md:hidden h-11 min-h-11 px-4 rounded-xl text-xs font-semibold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {mobileQuoteFormExpanded ? "Ocultar" : "Formulário"}
                  </Button>
                </div>
                <p className="text-2xs text-muted-foreground leading-snug">
                  Escreva destino, data e pessoas em uma frase — o assistente organiza o pedido e busca opções reais do catálogo.
                </p>
              </div>

              <div className={cn(mobileQuoteFormExpanded ? "block" : "hidden md:block")}>
                <TourismDynamicSearchPanel
                  activeChannel={activeTourismChannel === "todos" ? "pacotes" : activeTourismChannel}
                  onChannelChange={(ch) => onTourismChannelChange?.(ch)}
                  onOpenQuote={(dest, prefill) => onOpenQuote?.(dest, prefill)}
                  storeId={bundle.store.id}
                  agencyName={bundle.store.name}
                  agencyCatalogItems={bundle.tourismItems || []}
                  whatsappNumber={bundle.store.whatsapp || bundle.store.phone || null}
                  hideChannelTabs={hasTourismDockAbove}
                  showCorporateTab={
                    bundle.appConfig.niche_features.enableCorporateTravel !== false &&
                    corporateAgencyApproved
                  }
                  onCorporateAction={() => {
                    onTourismChannelChange?.("corporativo");
                    const corpTab = bundle.appConfig.navigation_tabs.find((t) => t.kind === "corporate" && t.enabled);
                    if (corpTab && onNavigateTab) onNavigateTab(corpTab.id);
                  }}
                />
              </div>

              <TourismAiCopilotSheet
                open={copilotQuoteOpen}
                onOpenChange={setCopilotQuoteOpen}
                storeId={bundle.store.id}
                agencyName={bundle.store.name}
                agencyCatalogItems={bundle.tourismItems || []}
                onConfirmQuote={(dest, prefill) => onOpenQuote?.(dest, prefill)}
              />

              {/* Faixa de Atendimento Direto & Benefícios da Agência */}
              <div className="rounded-2xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-foreground">
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="size-4 text-primary shrink-0" weight="fill" />
                    <span>Atendimento Consultivo</span>
                  </span>
                  <span className="text-muted-foreground">·</span>
                  <span className="inline-flex items-center gap-1">
                    <CreditCard className="size-4 text-primary shrink-0" weight="bold" />
                    <span>Em até 12x</span>
                  </span>
                  <span className="text-muted-foreground">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="size-4 text-primary shrink-0" weight="bold" />
                    <span>Suporte na Viagem</span>
                  </span>
                </div>

                {whatsappDigits ? (
                  <Button
                    asChild
                    variant="outline"
                    className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <a
                      href={`https://wa.me/${whatsappDigits.startsWith("55") ? whatsappDigits : `55${whatsappDigits}`}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <WhatsappLogo className="size-4 text-success" weight="fill" />
                      <span>Falar no WhatsApp</span>
                    </a>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onOpenQuote?.("Atendimento Consultivo")}
                    className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>Falar com Especialista</span>
                  </Button>
                )}
              </div>

              {activeTourismChannel === "corporativo" && (
                canAccessCorporatePortal ? (
                  <CorporateVollConciergeView
                    companyAccount={corporateAccount}
                    companyName={corporateAccount?.company_name || bundle.store.name}
                    agencyName={bundle.store.name}
                    agencyId={bundle.store.id}
                    whatsappNumber={whatsappDigits || undefined}
                    corporatePortalUrl={bundle.appConfig.niche_features.corporateAppUrl || undefined}
                    corporatePortalLabel={bundle.appConfig.niche_features.corporateAppLabel || undefined}
                    isBrandedApp
                  />
                ) : (
                  <div className="rounded-2xl border border-border bg-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <LockKey className="size-4 text-primary" weight="bold" />
                        <h3 className="text-sm font-extrabold text-foreground">
                          {corporateAgencyApproved
                            ? "Portal Corporativo Exclusivo"
                            : "Modo Corporativo Indisponível"}
                        </h3>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {corporateAgencyApproved
                          ? isAuthenticatedClient
                            ? `Sua conta não está vinculada a uma empresa homologada em ${bundle.store.name}.`
                            : "Entre com sua conta corporativa vinculada para acessar tarifas e faturamento B2B."
                          : "Esta agência não possui viagens corporativas habilitadas neste aplicativo."}
                      </p>
                    </div>
                    {corporateAgencyApproved && (
                      <Button
                        type="button"
                        onClick={() => {
                          const corpTab = bundle.appConfig.navigation_tabs.find(
                            (t) => t.kind === "corporate" && t.enabled !== false,
                          );
                          if (corpTab && onNavigateTab) {
                            onNavigateTab(corpTab.id);
                          } else if (!isAuthenticatedClient) {
                            onRequireAuth?.();
                          } else {
                            onOpenDirectChat?.();
                          }
                        }}
                        className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {isAuthenticatedClient ? "Solicitar Vínculo" : "Acessar Portal"}
                      </Button>
                    )}
                  </div>
                )
              )}
            </section>
          );
        }

        // 3. Botão / Bloco Viagens Corporativas
        if (section.section_type === "corporate_travel_cta") {
          if (bundle.appConfig.niche_features.enableCorporateTravel === false || !corporateAgencyApproved) {
            return null;
          }
          const rawTargetUrl =
            (section.config?.ctaUrl as string | undefined) ||
            bundle.appConfig.niche_features.corporateAppUrl ||
            null;
          const safeTargetUrl =
            canAccessCorporatePortal &&
            rawTargetUrl &&
            !isBlockedGlobalWaesyUrl(rawTargetUrl, bundle.store.slug)
              ? sanitizeBrandedAppHref(rawTargetUrl, { storeSlug: bundle.store.slug })
              : null;
          const label =
            (section.config?.ctaLabel as string | undefined) ||
            bundle.appConfig.niche_features.corporateAppLabel ||
            "Acessar Viagens Corporativas";

          return (
            <section key={section.id} aria-label="Viagens Corporativas">
              <div className="rounded-2xl border border-border bg-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="size-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <Briefcase className="size-6" weight="duotone" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-base font-extrabold text-foreground">
                      {section.title || "Viagens Corporativas para Empresas"}
                    </h2>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {section.config?.subtitle ||
                        `Gestão de passagens, hotéis, aprovações e faturamento B2B com a ${bundle.store.name}.`}
                    </p>
                  </div>
                </div>

                {safeTargetUrl ? (
                  <Button
                    asChild
                    className="h-11 min-h-11 px-5 rounded-lg text-xs font-bold gap-2 shrink-0 cursor-pointer"
                  >
                    <a href={safeTargetUrl} target="_blank" rel="noopener noreferrer">
                      <span>{label}</span>
                      <ArrowRight className="size-4" />
                    </a>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    onClick={() => {
                      onTourismChannelChange?.("corporativo");
                      const corpTab = bundle.appConfig.navigation_tabs.find(
                        (t) => t.kind === "corporate" && t.enabled !== false,
                      );
                      if (corpTab && onNavigateTab) {
                        onNavigateTab(corpTab.id);
                      } else if (!isAuthenticatedClient) {
                        onRequireAuth?.();
                      } else {
                        onOpenDirectChat?.();
                      }
                    }}
                    className="h-11 min-h-11 px-5 rounded-lg text-xs font-bold gap-2 shrink-0 cursor-pointer"
                  >
                    <span>{label}</span>
                    <ArrowRight className="size-4" />
                  </Button>
                )}
              </div>
            </section>
          );
        }

        // 4. Carrossel de Banners
        if (section.section_type === "banner_carousel") {
          const normalizedCity = String(activeCity || "").trim().toLowerCase();
          const geoFilteredBanners = (bundle.banners || []).filter((b: any) => {
            const nowMs = Date.now();
            if (b.starts_at && new Date(b.starts_at).getTime() > nowMs) return false;
            if (b.ends_at && new Date(b.ends_at).getTime() < nowMs) return false;
            const bCity = String(b.city_filter || "").trim().toLowerCase();
            if (!bCity || !normalizedCity) return true;
            return bCity === normalizedCity || normalizedCity.includes(bCity) || bCity.includes(normalizedCity);
          });
          if (geoFilteredBanners.length === 0) return null;
          return (
            <section key={section.id} aria-label={section.title || "Banners promocionais"} className="space-y-3">
              {section.title && (
                <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                  {section.title}
                </h2>
              )}
              <BannerHeroCarousel
                banners={geoFilteredBanners}
                fallbackHref={null}
                isBrandedApp
                storeSlug={bundle.store.slug}
                onBannerClick={(banner) => {
                  const prodSlugMatch = String(banner.target_url || "")
                    .trim()
                    .match(/^\/?(?:loja\/)?produto\/([^/?#]+)/i);
                  if (banner.target_type === "product" || prodSlugMatch) {
                    const targetKey = prodSlugMatch?.[1] || banner.target_id || "";
                    const matchedProduct = (bundle.products || []).find(
                      (p: any) =>
                        String(p.id) === String(targetKey) ||
                        String(p.slug) === String(targetKey),
                    );
                    if (matchedProduct) {
                      onInspectProduct?.(matchedProduct);
                      return true;
                    }
                  }
                  if (
                    banner.target_type === "category" ||
                    /^\/?mercado\?.*categoria=/i.test(String(banner.target_url || "").trim())
                  ) {
                    const catalogTab = bundle.appConfig.navigation_tabs.find(
                      (t) => t.kind === "catalog" && t.enabled !== false,
                    );
                    onNavigateTab?.(catalogTab?.id || "catalogo");
                    return true;
                  }
                  return false;
                }}
              />
            </section>
          );
        }

        // 5. Eventos & Ingressos (Hero + Filtros + Lotes + Atalho QR)
        if (section.section_type === "events_rail") {
          const evList = (bundle.events || []).slice(0, section.items_limit || 12);
          return (
            <EventsSymplaSection
              key={section.id}
              events={evList}
              title={section.title}
              onInspectEventItem={onInspectEventItem}
              onBuyEventTicket={onBuyEventTicket}
              onOpenMyTickets={() => {
                if (onOpenPortalModule) {
                  onOpenPortalModule("tickets");
                  return;
                }
                const portalTab = bundle.appConfig.navigation_tabs.find(
                  (t) => t.kind === "client_portal" && t.enabled !== false,
                );
                onNavigateTab?.(portalTab?.id || "minha_area");
              }}
            />
          );
        }

        // 5.05 Renderizadores estendidos das Ondas 2 e 7–14 ANTES dos catch-alls genéricos de services/classifieds
        const extendedNode = renderExtendedNativeSection({
          section,
          bundle,
          isPreview,
          onInspectProduct,
          onInspectClassifiedItem,
          onInspectTourismItem,
          onOpenBooking: onBookService,
          onOpenQuote: onOpenQuote ? () => onOpenQuote() : undefined,
          onQuickAddProduct: onSelectProductForModifiers,
          onNavigateTab,
          onOpenAiCopilot: (promptText?: string) => {
            if (promptText && onOpenQuote) {
              onOpenQuote(promptText, { prompt: promptText });
              return;
            }
            if (onOpenDirectChat) {
              onOpenDirectChat();
              return;
            }
            setCopilotQuoteOpen(true);
          },
        });
        if (extendedNode !== undefined) {
          return extendedNode;
        }

        // 5.1 Serviços & Agendamento
        if (section.section_type === "featured_services" || section.source_type === "services") {
          const svcList = (bundle.services || []).slice(0, section.items_limit || 12);
          return (
            <section key={section.id} aria-label={section.title || "Serviços"} className="space-y-3">
              {section.layout_mode !== "carousel" && section.title && (
                <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                  {section.title}
                </h2>
              )}
              {svcList.length === 0 ? (
                <EmptyState
                  title="Nenhum serviço agendável publicado"
                  description="Os serviços e horários de agendamento desta empresa aparecerão aqui."
                />
              ) : (
                renderItemsCollection(
                  svcList,
                  section.layout_mode,
                  (svc) => <ServiceBookingCard service={svc} onBook={onBookService} />,
                  section.layout_mode === "carousel" ? section.title : null,
                )
              )}
            </section>
          );
        }

        // 5.2 Portfólio, Veículos, Imóveis & Classificados da Loja
        if (section.source_type === "classifieds") {
          const clsList = (bundle.classifieds || []).slice(0, section.items_limit || 12);
          if (clsList.length === 0) return null;
          return (
            <section key={section.id} aria-label={section.title || "Portfólio"} className="space-y-3">
              {section.layout_mode !== "carousel" && section.title && (
                <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                  {section.title}
                </h2>
              )}
              {renderItemsCollection(
                clsList,
                section.layout_mode,
                (item) => (
                  <ClassifiedPortfolioCard item={item} onInspect={onInspectClassifiedItem} />
                ),
                section.layout_mode === "carousel" ? section.title : null,
              )}
            </section>
          );
        }

        // 6. Formulário / Pesquisa / Captura de Lead Inline
        if (section.section_type === "lead_form" || section.section_type === "survey_form") {
          const targetForm =
            bundle.leadForms.find(
              (f: any) =>
                String(f.id) === String(section.source_id || "") ||
                String(f.slug) === String(section.config?.formSlug || ""),
            ) || bundle.leadForms[0];

          if (!targetForm) return null;
          return (
            <section key={section.id} aria-label={section.title || targetForm.title} className="space-y-3">
              {section.title && (
                <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                  {section.title}
                </h2>
              )}
              <div className="rounded-2xl border border-border bg-card p-4 sm:p-6">
                <LeadFormRenderer
                  form={targetForm}
                  fields={targetForm.fields || []}
                  isStandalone={false}
                />
              </div>
            </section>
          );
        }

        // 7. Informações & Horários
        if (section.section_type === "contact_hours" || section.section_type === "brand_story") {
          return (
            <AppCompanyInfoTab
              key={section.id}
              store={bundle.store}
              jobs={bundle.jobs}
              reviews={bundle.reviews}
              onEscalateToStoreChat={onEscalateToStoreChat}
            />
          );
        }

        // 8. Bloco Customizado / Destaques Editoriais
        if (section.section_type === "highlight_cards" || section.section_type === "custom_text_block") {
          const cards = Array.isArray(section.config?.cards) ? section.config.cards : [];
          if (cards.length === 0 && !section.title && !section.config?.subtitle) return null;

          return (
            <section key={section.id} aria-label={section.title || "Destaques"} className="space-y-3">
              {section.title && (
                <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                  {section.title}
                </h2>
              )}
              {cards.length > 0 ? (
                renderItemsCollection(cards, section.layout_mode, (card) => (
                  <article className="rounded-2xl border border-border bg-card overflow-hidden flex flex-col justify-between h-full">
                    {card.imageUrl && (
                      <div className="aspect-4/3 w-full bg-muted overflow-hidden">
                        <img src={card.imageUrl} alt={card.title} className="size-full object-cover" />
                      </div>
                    )}
                    <div className="p-4 space-y-2 flex-1">
                      {card.tag && <Badge variant="secondary">{card.tag}</Badge>}
                      <h3 className="text-sm font-bold text-foreground">{card.title}</h3>
                      {card.subtitle && (
                        <p className="text-xs text-muted-foreground">{card.subtitle}</p>
                      )}
                    </div>
                    {card.linkUrl &&
                      !isBlockedGlobalWaesyUrl(card.linkUrl, bundle.store.slug) &&
                      (() => {
                        const safeCardUrl = sanitizeBrandedAppHref(card.linkUrl, {
                          storeSlug: bundle.store.slug,
                        });
                        if (!safeCardUrl) return null;
                        return (
                          <div className="p-4 pt-0">
                            <Button asChild variant="outline" className="w-full h-11 min-h-11 rounded-lg text-xs font-bold">
                              <a href={safeCardUrl}>Acessar</a>
                            </Button>
                          </div>
                        );
                      })()}
                  </article>
                ))
              ) : (
                <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
                  {section.config?.subtitle && (
                    <p className="text-sm text-foreground whitespace-pre-line break-words">
                      {section.config.subtitle}
                    </p>
                  )}
                  {section.config?.ctaLabel &&
                    section.config?.ctaUrl &&
                    !isBlockedGlobalWaesyUrl(section.config.ctaUrl, bundle.store.slug) &&
                    (() => {
                      const safeCtaUrl = sanitizeBrandedAppHref(section.config.ctaUrl, {
                        storeSlug: bundle.store.slug,
                      });
                      if (!safeCtaUrl) return null;
                      return (
                        <Button asChild className="h-11 min-h-11 rounded-lg text-xs font-bold">
                          <a href={safeCtaUrl}>{section.config.ctaLabel}</a>
                        </Button>
                      );
                    })()}
                </div>
              )}
            </section>
          );
        }

        // 9. Feed Infinito Conectado ao Banco
        if (section.section_type === "infinite_feed") {
          return (
            <InfiniteCatalogSection
              key={section.id}
              bundle={bundle}
              section={section}
              onSelectProductForModifiers={onSelectProductForModifiers}
              onInspectProduct={onInspectProduct}
              onInspectTourismItem={onInspectTourismItem}
              onInspectClassifiedItem={onInspectClassifiedItem}
              onInspectEventItem={onInspectEventItem}
              onBookService={onBookService}
              onBuyEventTicket={onBuyEventTicket}
              onOpenQuote={onOpenQuote}
              isB2BGated={isB2BGated}
              isAuthenticatedClient={isAuthenticatedClient}
              clientPriceTableName={clientPriceTableName}
              onRequireAuth={onRequireAuth}
            />
          );
        }

        // 10. Cupons de Desconto Reais da Loja
        if (section.section_type === "coupons_grid") {
          const coupons = (bundle.coupons || []).slice(0, section.items_limit || 12);
          if (coupons.length > 0) {
            return (
              <section key={section.id} aria-label={section.title || "Cupons de Desconto"} className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                    {section.title || "Cupons de Desconto"}
                  </h2>
                  <Badge variant="outline">{coupons.length} ativos</Badge>
                </div>
                {renderItemsCollection(coupons, section.layout_mode, (coupon) => {
                  const discountLabel =
                    coupon.discount_type === "percentage"
                      ? `${coupon.discount_value}% OFF`
                      : coupon.discount_type === "free_shipping"
                        ? "Frete Grátis"
                        : `${formatMoney(Math.round(Number(coupon.discount_value || 0) * 100))} OFF`;
                  return (
                    <article className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between gap-3 h-full">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="secondary" className="font-mono font-bold">
                            {discountLabel}
                          </Badge>
                          {coupon.expires_at && (
                            <span className="text-xs text-muted-foreground font-mono">
                              Até {new Date(coupon.expires_at).toLocaleDateString("pt-BR")}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-black font-mono tracking-wider text-foreground">
                          {coupon.code}
                        </p>
                        {coupon.min_order_cents && coupon.min_order_cents > 0 ? (
                          <p className="text-xs text-muted-foreground">
                            Pedido mínimo: {formatMoney(coupon.min_order_cents)}
                          </p>
                        ) : (
                          <p className="text-xs text-muted-foreground">Válido no checkout deste app</p>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(coupon.code);
                            toast.success(`Cupom ${coupon.code} copiado!`);
                          } catch {
                            toast.info(`Código: ${coupon.code}`);
                          }
                        }}
                        className="w-full h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer"
                      >
                        <Ticket className="size-4" weight="bold" />
                        <span>Copiar Cupom</span>
                      </Button>
                    </article>
                  );
                })}
              </section>
            );
          }
        }

        // 10b. Vales-Presente (Gift Cards) da Empresa
        if (section.section_type === "gift_cards") {
          const giftCards = (bundle.giftCardProducts || []).slice(0, section.items_limit || 12);
          if (giftCards.length === 0) return null;
          return (
            <section key={section.id} aria-label={section.title || "Vales-Presente"} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                  {section.title || "Vales-Presente"}
                </h2>
                <Badge variant="outline">{giftCards.length} opções</Badge>
              </div>
              {renderItemsCollection(giftCards, section.layout_mode, (gc) => (
                <article className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between gap-3 h-full">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="secondary">Vale-Presente</Badge>
                      <CreditCard className="size-4 text-primary" weight="bold" />
                    </div>
                    <h3 className="text-sm font-extrabold text-foreground line-clamp-2">{gc.name}</h3>
                    {gc.headline && (
                      <p className="text-xs text-muted-foreground line-clamp-2">{gc.headline}</p>
                    )}
                    {Array.isArray(gc.fixed_denominations_wz) && gc.fixed_denominations_wz.length > 0 && (
                      <p className="text-xs font-mono font-bold text-primary">
                        A partir de {formatMoney(Math.round(gc.fixed_denominations_wz[0] / 10))}
                      </p>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onOpenPortalModule?.("gift_cards")}
                    className="w-full h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer"
                  >
                    <CreditCard className="size-4" weight="bold" />
                    <span>Resgatar ou Consultar</span>
                  </Button>
                </article>
              ))}
            </section>
          );
        }

        // 10c. Encartes & Panfletos
        if (section.section_type === "promotional_flyers" || section.section_type === "coupons_grid") {
          const flyers = (bundle.flyers || []).slice(0, section.items_limit || 10);
          if (flyers.length === 0) return null;
          return (
            <section key={section.id} aria-label={section.title || "Encartes"} className="space-y-3">
              {section.title && (
                <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                  {section.title}
                </h2>
              )}
              {renderItemsCollection(flyers, section.layout_mode, (f) => (
                <article className="rounded-2xl border border-border bg-card overflow-hidden">
                  {(f.image_url || f.cover_url) && (
                    <div className="aspect-4/3 bg-muted overflow-hidden">
                      <img
                        src={f.image_url || f.cover_url}
                        alt={f.title || "Encarte"}
                        className="size-full object-cover"
                        loading="lazy"
                      />
                    </div>
                  )}
                  <div className="p-3">
                    <h3 className="text-xs font-bold text-foreground truncate">
                      {f.title || "Oferta Especial"}
                    </h3>
                  </div>
                </article>
              ))}
            </section>
          );
        }

        // 10.6 Mural de Vagas da Empresa dentro do App
        if (section.section_type === "jobs_board") {
          const jobs = (bundle.jobs || []).slice(0, section.items_limit || 12);
          if (jobs.length === 0) return null;
          return (
            <section key={section.id} aria-label={section.title || "Vagas abertas"} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                  {section.title || "Trabalhe Conosco"}
                </h2>
                <Badge variant="outline">{jobs.length} vagas</Badge>
              </div>
              {renderItemsCollection(jobs, section.layout_mode, (job) => (
                <article className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between gap-3 h-full">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-extrabold text-foreground line-clamp-2">{job.title}</h3>
                      {job.contract_type && <Badge variant="secondary">{job.contract_type}</Badge>}
                    </div>
                    {(job.location || job.workplace_type) && (
                      <p className="text-xs text-muted-foreground flex items-center gap-2">
                        <MapPin className="size-3.5 shrink-0" weight="bold" />
                        <span>{[job.location, job.workplace_type].filter(Boolean).join(" · ")}</span>
                      </p>
                    )}
                    {job.salary_display && (
                      <p className="text-xs font-bold text-primary">{job.salary_display}</p>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => (onInspectJob ? onInspectJob(job) : onNavigateTab?.("empresa"))}
                    className="w-full h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer"
                  >
                    <Briefcase className="size-4" weight="bold" />
                    <span>Ver Vaga e Candidatar</span>
                  </Button>
                </article>
              ))}
            </section>
          );
        }

        // 10.7 Avaliações Verificadas da Empresa (Zero fakes quando vazio)
        if (section.section_type === "reviews_showcase") {
          const reviews = (bundle.reviews || []).slice(0, section.items_limit || 12);
          if (reviews.length === 0) return null;
          return (
            <section key={section.id} aria-label={section.title || "Avaliações"} className="space-y-3">
              <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                {section.title || "Avaliações"}
              </h2>
              {renderItemsCollection(reviews, section.layout_mode, (rev) => (
                <article className="rounded-2xl border border-border bg-card p-4 space-y-2 h-full">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-foreground truncate">
                      {rev.reviewer_name || "Cliente"}
                    </span>
                    {Number(rev.rating) > 0 && (
                      <div className="flex items-center gap-1 text-primary font-mono text-xs font-bold">
                        <Star className="size-3.5" weight="fill" />
                        <span>{Number(rev.rating).toFixed(1)}</span>
                      </div>
                    )}
                  </div>
                  {rev.verified_purchase && (
                    <Badge variant="outline" className="gap-1 text-xs">
                      <ShieldCheck className="size-3" weight="bold" />
                      <span>Compra verificada</span>
                    </Badge>
                  )}
                  {rev.comment && (
                    <p className="text-xs text-muted-foreground whitespace-pre-line break-words">
                      {rev.comment}
                    </p>
                  )}
                </article>
              ))}
            </section>
          );
        }

        // 10.7b Notícias & Publicações da Empresa (Zero mídias falsas)
        if (section.section_type === "news_feed") {
          const newsArticles = (bundle.newsArticles || []).slice(0, section.items_limit || 12);
          const posts = newsArticles.length > 0 ? newsArticles : (bundle.posts || []).slice(0, section.items_limit || 12);
          if (posts.length === 0) return null;
          return (
            <section key={section.id} aria-label={section.title || "Notícias e Blog"} className="space-y-3">
              <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                {section.title || "Notícias & Novidades"}
              </h2>
              {renderItemsCollection(posts, section.layout_mode, (post: any) => {
                const media =
                  post.cover_media_url ||
                  post.cover_url ||
                  post.image_url ||
                  (Array.isArray(post.media_urls) ? post.media_urls[0] : null);
                const textContent = post.subtitle || post.content || post.excerpt || post.description || "";
                return (
                  <article className="rounded-2xl border border-border bg-card overflow-hidden flex flex-col h-full">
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
                    <div className="p-4 space-y-2 flex-1 flex flex-col">
                      {post.category && (
                        <Badge variant="outline" className="w-fit text-xs">
                          {post.category}
                        </Badge>
                      )}
                      <h3 className="text-sm font-extrabold text-foreground line-clamp-2">
                        {post.title || "Comunicado"}
                      </h3>
                      {textContent && (
                        <p className="text-xs text-muted-foreground line-clamp-3 whitespace-pre-line break-words">
                          {textContent}
                        </p>
                      )}
                    </div>
                  </article>
                );
              })}
            </section>
          );
        }

        // 10.7c Trilho de Edições da Revista Digital Mensal
        if (section.section_type === "magazine_issues_rail") {
          const issues = (bundle.magazineIssues || []).slice(0, section.items_limit || 8);
          if (issues.length === 0) return null;
          const ctaLabel = String(section.config?.ctaLabel || "Ler Edição");
          return (
            <section key={section.id} aria-label={section.title || "Revista Digital"} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                    {section.title || "Revista Digital Mensal"}
                  </h2>
                  {section.config?.subtitle && (
                    <p className="text-xs text-muted-foreground">{String(section.config.subtitle)}</p>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-11 min-h-11 rounded-xl text-xs font-bold gap-2"
                  onClick={() => {
                    const magTab = (bundle.appConfig?.navigation_tabs || []).find(
                      (t: any) => t.kind === "magazine",
                    );
                    onNavigateTab?.(magTab?.id || "revista");
                  }}
                >
                  <span>Ver Banca Completa</span>
                  <ArrowRight className="size-4" />
                </Button>
              </div>
              {renderItemsCollection(issues, section.layout_mode, (issue: any) => (
                <button
                  type="button"
                  onClick={() => {
                    const magTab = (bundle.appConfig?.navigation_tabs || []).find(
                      (t: any) => t.kind === "magazine",
                    );
                    onNavigateTab?.(magTab?.id || "revista");
                  }}
                  className="w-full text-left rounded-2xl border border-border bg-card overflow-hidden flex flex-col h-full hover:bg-muted/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {issue.cover_image_url && (
                    <div className="aspect-3/4 w-full bg-muted overflow-hidden">
                      <img
                        src={issue.cover_image_url}
                        alt={issue.title}
                        className="size-full object-cover"
                      />
                    </div>
                  )}
                  <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                    <div className="space-y-2">
                      <Badge variant="outline" className="w-fit text-xs">
                        Edição #{issue.edition_number} · {issue.month}/{issue.year}
                      </Badge>
                      <h3 className="text-sm font-extrabold text-foreground">
                        {issue.title}
                      </h3>
                      {issue.subtitle && (
                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {issue.subtitle}
                        </p>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-2 pt-2 text-xs font-bold text-primary">
                      <span>{ctaLabel}</span>
                      <ArrowRight className="size-4" />
                    </span>
                  </div>
                </button>
              ))}
            </section>
          );
        }

        // 10.7d Propaganda / Prévia da Próxima Edição da Revista
        if (section.section_type === "magazine_next_issue_promo") {
          const nextIssue = bundle.nextMagazineIssue || null;
          const headline =
            String(section.config?.headline || "").trim() ||
            nextIssue?.teaser_headline ||
            nextIssue?.title ||
            section.title ||
            "Próxima Edição da Revista";
          const description =
            String(section.config?.subtitle || "").trim() ||
            nextIssue?.teaser_description ||
            nextIssue?.subtitle ||
            "Acompanhe em primeira mão as reportagens especiais, entrevistas e novidades da próxima edição mensal.";
          const coverUrl =
            String(section.config?.coverUrl || "").trim() ||
            nextIssue?.cover_image_url ||
            null;
          const releaseDate =
            String(section.config?.releaseDateLabel || "").trim() ||
            (nextIssue?.scheduled_publish_at
              ? `Lançamento previsto: ${new Date(nextIssue.scheduled_publish_at).toLocaleDateString("pt-BR")}`
              : nextIssue
                ? `Edição #${nextIssue.edition_number} · ${nextIssue.month}/${nextIssue.year}`
                : "Em breve na banca digital");
          const ctaLabel = String(section.config?.ctaLabel || "Clique aqui e conheça");
          const rawCtaUrl = String(section.config?.ctaUrl || "").trim();
          const ctaUrl = rawCtaUrl
            ? sanitizeBrandedAppHref(rawCtaUrl, { storeSlug: bundle.store.slug })
            : "";

          return (
            <section
              key={section.id}
              aria-label={section.title || "Próxima Edição"}
              className="rounded-3xl border border-border bg-card overflow-hidden grid grid-cols-1 md:grid-cols-12"
            >
              {coverUrl && (
                <div className="md:col-span-4 aspect-video md:aspect-auto bg-muted overflow-hidden">
                  <img
                    src={coverUrl}
                    alt={headline}
                    className="size-full object-cover"
                  />
                </div>
              )}
              <div className={`${coverUrl ? "md:col-span-8" : "md:col-span-12"} p-6 flex flex-col justify-between gap-4`}>
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="default" className="text-xs">
                      Próxima Edição
                    </Badge>
                    <span className="text-xs font-semibold text-muted-foreground">
                      {releaseDate}
                    </span>
                  </div>
                  <h2 className="text-xl font-black tracking-tight text-foreground">
                    {headline}
                  </h2>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {description}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {ctaUrl ? (
                    <Button asChild className="h-11 min-h-11 rounded-xl gap-2 font-bold px-5">
                      <a href={ctaUrl} target="_blank" rel="noreferrer">
                        <span>{ctaLabel}</span>
                        <ArrowRight className="size-4" />
                      </a>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      className="h-11 min-h-11 rounded-xl gap-2 font-bold px-5"
                      onClick={() => {
                        const magTab = (bundle.appConfig?.navigation_tabs || []).find(
                          (t: any) => t.kind === "magazine",
                        );
                        onNavigateTab?.(magTab?.id || "revista");
                      }}
                    >
                      <span>{ctaLabel}</span>
                      <ArrowRight className="size-4" />
                    </Button>
                  )}
                </div>
              </div>
            </section>
          );
        }

        // 10.7e Bloco de Assinatura da Revista & Clube de Leitores
        if (section.section_type === "magazine_subscription_cta") {
          const plans = bundle.subscriptionPlans || [];
          return (
            <section key={section.id} aria-label={section.title || "Assinatura da Revista"}>
              <NewsPaywallCard
                storeId={bundle.store.id}
                storeName={bundle.store.name}
                plans={plans}
                title={section.title || "Assine a Revista e o Portal"}
                description={
                  String(section.config?.subtitle || "").trim() ||
                  "Tenha acesso ilimitado às edições mensais da revista digital, leitura offline e reportagens exclusivas."
                }
              />
            </section>
          );
        }

        // 10.7f Espaço Publicitário do Ad Server (Geolocalizado + Cotas + Telemetria IAB)
        if (section.section_type === "editorial_ad_banner") {
          const adZone = (section.config?.adZone || "portal_top_billboard") as any;
          return (
            <section key={section.id} aria-label={section.title || "Publicidade"} className="space-y-2">
              {section.title && (
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  {section.title}
                </span>
              )}
              <EditorialAdSlot
                placementZone={adZone}
                storeId={bundle.store.id}
                viewerCity={activeCity || undefined}
              />
            </section>
          );
        }

        // 10.8 Destaque do Aplicativo / Domínio Próprio (permanece no domínio do app)
        if (section.section_type === "custom_domain_cta") {
          return (
            <section key={section.id} aria-label={section.title || "Acesso Oficial"} className="rounded-2xl border border-border bg-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-base font-extrabold text-foreground flex items-center gap-2">
                  <Globe className="size-4 text-primary" weight="bold" />
                  <span>{section.title || `${bundle.store.name} sempre com você`}</span>
                </h2>
                <p className="text-xs text-muted-foreground">
                  {section.config?.subtitle || "Acompanhe pedidos, agendamentos e atendimento direto em um só lugar."}
                </p>
              </div>
              <Button
                type="button"
                onClick={() => {
                  const portalTab = bundle.appConfig.navigation_tabs.find(
                    (t) => t.kind === "client_portal" && t.enabled !== false,
                  );
                  onNavigateTab?.(portalTab?.id || "minha_area");
                }}
                className="h-11 min-h-11 px-5 rounded-lg text-xs font-bold shrink-0 cursor-pointer"
              >
                {section.config?.ctaLabel || "Acessar Minha Área"}
              </Button>
            </section>
          );
        }

        // 10.8B Blocos Canônicos de Landing Page (ML + Weasy Clean, 100% Bidirecionais)
        if (section.section_type === "landing_hero_immersive") {
          return (
            <LandingHeroImmersive
              key={section.id}
              id={`app-section-${section.id}`}
              data={{
                variant: section.config?.variant === "rounded_card" ? "rounded_card" : "full_bleed_wave",
                logoUrl: section.config?.logoUrl || bundle.store.logo_url || "",
                brandName: section.config?.brandName || bundle.store.name,
                badgeText: section.config?.badgeText || "",
                title: section.config?.title || section.title || bundle.store.name,
                subtitle: section.config?.subtitle || section.subtitle || "",
                desktopImageUrl: section.config?.desktopImageUrl || "",
                mobileImageUrl: section.config?.mobileImageUrl || "",
                videoUrl: section.config?.videoUrl || "",
                primaryCtaLabel: section.config?.primaryCtaLabel || "Explorar",
                primaryCtaHref: section.config?.primaryCtaHref || "#catalogo",
                secondaryCtaLabel: section.config?.secondaryCtaLabel || "",
                secondaryCtaHref: section.config?.secondaryCtaHref || "",
                topActionLabel: section.config?.topActionLabel || "",
                topActionHref: section.config?.topActionHref || "",
              }}
            />
          );
        }

        if (section.section_type === "landing_split_highlight_stack") {
          return (
            <LandingSplitHighlightStack
              key={section.id}
              id={`app-section-${section.id}`}
              data={{
                title: section.config?.title || section.title || "Como funciona?",
                subtitle: section.config?.subtitle || section.subtitle || "",
                highlightTitle: section.config?.highlightTitle || section.title || "Destaque",
                highlightImageUrl: section.config?.highlightImageUrl || "",
                highlightTone: section.config?.highlightTone || "accent",
                items: Array.isArray(section.config?.items) ? section.config.items : [],
              }}
            />
          );
        }

        if (section.section_type === "landing_wave_dual_cards") {
          return (
            <LandingWaveDualCards
              key={section.id}
              id={`app-section-${section.id}`}
              data={{
                surfaceTone: section.config?.surfaceTone || "dark",
                waveEnabled: section.config?.waveEnabled !== false,
                title: section.config?.title || section.title || "",
                subtitle: section.config?.subtitle || section.subtitle || "",
                cards: Array.isArray(section.config?.cards) ? section.config.cards : [],
                ctaLabel: section.config?.ctaLabel || "",
                ctaHref: section.config?.ctaHref || "",
              }}
            />
          );
        }

        if (section.section_type === "landing_process_timeline") {
          return (
            <LandingProcessTimeline
              key={section.id}
              id={`app-section-${section.id}`}
              data={{
                title: section.config?.title || section.title || "Como funciona",
                subtitle: section.config?.subtitle || section.subtitle || "",
                steps: Array.isArray(section.config?.steps) ? section.config.steps : [],
              }}
            />
          );
        }

        if (section.section_type === "landing_platform_tabs") {
          return (
            <LandingPlatformTabsShowcase
              key={section.id}
              id={`app-section-${section.id}`}
              data={{
                surfaceTone: section.config?.surfaceTone || "dark",
                title: section.config?.title || section.title || "Recursos",
                subtitle: section.config?.subtitle || section.subtitle || "",
                tabs: Array.isArray(section.config?.tabs) ? section.config.tabs : [],
              }}
            />
          );
        }

        if (section.section_type === "landing_intro_carousel") {
          return (
            <LandingIntroCarouselSplit
              key={section.id}
              id={`app-section-${section.id}`}
              data={{
                layout: section.config?.layout || "sticky_left",
                title: section.config?.title || section.title || "",
                subtitle: section.config?.subtitle || section.subtitle || "",
                ctaLabel: section.config?.ctaLabel || "",
                ctaHref: section.config?.ctaHref || "",
                slides: Array.isArray(section.config?.slides) ? section.config.slides : [],
              }}
            />
          );
        }

        if (section.section_type === "landing_checklist_illustration") {
          return (
            <LandingChecklistIllustration
              key={section.id}
              id={`app-section-${section.id}`}
              data={{
                title: section.config?.title || section.title || "Requisitos",
                subtitle: section.config?.subtitle || section.subtitle || "",
                items: Array.isArray(section.config?.items) ? section.config.items : [],
                ctaLabel: section.config?.ctaLabel || "",
                ctaHref: section.config?.ctaHref || "",
                disclaimerText: section.config?.disclaimerText || "",
                illustrationUrl: section.config?.illustrationUrl || "",
              }}
            />
          );
        }

        if (section.section_type === "landing_conversion_banner") {
          return (
            <LandingConversionBanner
              key={section.id}
              id={`app-section-${section.id}`}
              data={{
                variant: section.config?.variant || "brand_notch",
                badgeText: section.config?.badgeText || "",
                title: section.config?.title || section.title || "Comece agora",
                subtitle: section.config?.subtitle || section.subtitle || "",
                primaryCtaLabel: section.config?.primaryCtaLabel || "Começar agora",
                primaryCtaHref: section.config?.primaryCtaHref || "#contato",
                secondaryCtaLabel: section.config?.secondaryCtaLabel || "",
                secondaryCtaHref: section.config?.secondaryCtaHref || "",
              }}
            />
          );
        }

        // 10.9 Vitrine de Classificados / Imóveis / Veículos da Loja
        if (section.section_type === "classifieds_rail") {
          const classifiedsList = (bundle.classifieds || []).slice(0, section.items_limit || 12);
          if (classifiedsList.length === 0) return null;
          return (
            <section key={section.id} aria-label={section.title || "Classificados"} className="space-y-3">
              {section.layout_mode !== "carousel" && section.title && (
                <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                  {section.title}
                </h2>
              )}
              {renderItemsCollection(
                classifiedsList,
                section.layout_mode,
                (item) => (
                  <ClassifiedPortfolioCard
                    item={item}
                    onInspect={onInspectClassifiedItem}
                  />
                ),
                section.layout_mode === "carousel" ? section.title : null,
              )}
            </section>
          );
        }

        // 11. Trilhos e Grades de Pacotes Turísticos, Cardápio Delivery ou Produtos por Categoria/Coleção
        const isTourismSource =
          section.section_type === "tourism_destinations_carousel" ||
          section.source_type === "tourism";

        if (isTourismSource) {
          const rawTourismSource =
            bundle.tourismItems && bundle.tourismItems.length > 0
              ? bundle.tourismItems
              : bundle.products || [];
          const tourismList = rawTourismSource.slice(0, section.items_limit || 12);
          if (tourismList.length === 0) return null;
          const usesTourismEntity = Boolean(bundle.tourismItems && bundle.tourismItems.length > 0);
          return (
            <section key={section.id} aria-label={section.title || "Pacotes e roteiros"} className="space-y-3">
              {section.layout_mode !== "carousel" && section.title && (
                <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                  {section.title}
                </h2>
              )}
              {renderItemsCollection(
                tourismList,
                section.layout_mode,
                (item) => (
                  <TourismPackageCard
                    item={item}
                    onOpenQuote={onOpenQuote}
                    onInspect={usesTourismEntity ? onInspectTourismItem : onInspectProduct}
                  />
                ),
                section.layout_mode === "carousel" ? section.title : null,
              )}
            </section>
          );
        }

        const sectionProducts = resolveSectionProducts(section, bundle);
        if (
          section.section_type === "delivery_menu" ||
          section.section_type === "food_menu_tabs" ||
          section.section_type === "food_menu_streamlined"
        ) {
          if (sectionProducts.length === 0) {
            return (
              <section key={section.id} className="space-y-3">
                <h2 className="text-lg font-extrabold text-foreground">
                  {section.title || "Cardápio Digital"}
                </h2>
                <EmptyState
                  title="Cardápio em atualização"
                  description="Nenhum item publicado no momento."
                />
              </section>
            );
          }
          return (
            <DeliveryMenuSection
              key={section.id}
              title={section.title}
              products={sectionProducts}
              categories={bundle.categories || []}
              layoutMode={section.layout_mode}
              storeName={bundle.store.name}
              onSelectProductForModifiers={onSelectProductForModifiers}
              onInspectProduct={onInspectProduct}
              isB2BGated={isB2BGated}
              isAuthenticatedClient={isAuthenticatedClient}
              clientPriceTableName={clientPriceTableName}
              onRequireAuth={onRequireAuth}
            />
          );
        }

        if (sectionProducts.length === 0) {
          return null;
        }

        return (
          <section key={section.id} aria-label={section.title || "Produtos"} className="space-y-3">
            {section.layout_mode !== "carousel" && section.title && (
              <h2 className="text-lg font-extrabold text-foreground tracking-tight">
                {section.title}
              </h2>
            )}
            {renderItemsCollection(
              sectionProducts,
              section.layout_mode,
              (p) => (
                <BrandedProductItemCard
                  product={p}
                  storeName={bundle.store.name}
                  onSelectWithModifiers={onSelectProductForModifiers}
                  onInspectProduct={onInspectProduct}
                  isB2BGated={isB2BGated}
                  isAuthenticatedClient={isAuthenticatedClient}
                  clientPriceTableName={clientPriceTableName}
                  onRequireAuth={onRequireAuth}
                />
              ),
              section.layout_mode === "carousel" ? section.title : null,
            )}
          </section>
        );
        })();
        const sectionMeta = getBrandedAppSectionMeta(section.section_type);
        const isSelectedInPreview = isPreview && builderMode && selectedSectionId === section.id;
        return (
          <BlocksLayoutWrapper
            key={section.id}
            section={section}
            sectionMeta={sectionMeta}
            isPreview={isPreview}
            builderMode={builderMode}
            isSelectedInPreview={isSelectedInPreview}
          >
            {renderedSection}
          </BlocksLayoutWrapper>
        );
      })}
      </div>
    </BrandedAppScopeProvider>
  );
}
