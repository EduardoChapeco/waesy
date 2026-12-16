import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState, useEffect, useRef, useMemo } from "react";
import { z } from "zod";
import { ShoppingBag, Calendar, Tag, Store, ChevronRight, Layers, Clock, Star, TrendingUp, X, CookingPot } from 'lucide-react';
import { Button } from "@/components/ui/button";

import { federatedSearch, getSearchDiscoveryData, type FederatedSearchResponse, type SearchResultProduct, type SearchResultEvent, type SearchResultClassified, type SearchResultStore, type SearchResultRecipe } from "@/services/search.functions";
import { searchFacetedCatalog, type FacetedSearchFacets } from "@/services/faceted-search.functions";
import { FacetedSearchSheet } from "@/components/search/faceted-search-sheet";
import { getUserTopAffinities } from "@/services/telemetry-affinity.functions";
import { useTelemetry } from "@/hooks/use-telemetry";
import { ProductGrid } from "@/components/commerce/product-grid";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/state/states";
import { PageSkeleton } from "@/components/state/loading";
import { formatMoney } from "@/lib/money";
import { toast } from "sonner";
import { DiscoveryControlBar, type ViewModeType, type FilterChipOption } from "@/components/commerce/discovery-control-bar";
import { useWindowSizeClass } from "@/hooks/use-mobile";
import { MapLibreCanvas, type MapMarkerItem } from "@/components/mobility/maplibre-canvas";
import { resolveActiveCity } from "@/lib/city-helper";

const SearchSchema = z.object({
  q: z.string().optional(),
  tipo: z.enum(["product", "event", "classified", "store", "recipe"]).optional(),
  city: z.string().optional(),
});

export const Route = createFileRoute("/_store/buscar")({
  head: () => ({ meta: [{ title: "Buscar na Plataforma" }] }),
  validateSearch: SearchSchema,
  loader: async ({ location }) => {
    try {
      const searchObj = (location.search || {}) as Record<string, unknown>;
      const q = typeof searchObj.q === "string" ? searchObj.q : undefined;
      const activeCity = resolveActiveCity(searchObj);
      const [discoveryData, userAffinities] = await Promise.all([
        getSearchDiscoveryData().catch(() => null),
        getUserTopAffinities({ data: { limit: 5 } }).catch(() => []),
      ]);

      if (!q || q.trim().length < 2) {
        return { result: null, query: q ?? "", activeCity: activeCity || null, discoveryData, userAffinities };
      }
      try {
        const result = await federatedSearch({ data: { query: q.trim(), city: activeCity } });
        return { result, query: q, activeCity: activeCity || null, discoveryData, userAffinities };
      } catch {
        return { result: null, query: q, activeCity: activeCity || null, discoveryData, userAffinities };
      }
    } catch (err) {
      console.error("[loader:_store.buscar] Unhandled loader error:", err);
      return { result: null, query: "", activeCity: null, discoveryData: null, userAffinities: [] };
    }
  },
  pendingComponent: PageSkeleton,
  component: SearchPage,
});

const TYPE_FILTERS: FilterChipOption[] = [
 { id: "todos", label: "Tudo", icon: Layers as any },
 { id: "product", label: "Produtos", icon: ShoppingBag as any },
 { id: "classified", label: "Classificados", icon: Tag as any },
 { id: "store", label: "Lojas e Negócios", icon: Store as any },
 { id: "event", label: "Eventos", icon: Calendar as any },
  { id: "recipe", label: "Receitas", icon: CookingPot as any },
];


function RecipeCard({ recipe, isMobileList = false }: { recipe: SearchResultRecipe; isMobileList?: boolean }) {
  if (isMobileList) {
    return (
      <Link
        to="/receitas/$id"
        params={{ id: recipe.id }}
        className="flex items-center gap-3 p-3 hover:bg-muted/40 transition-colors group cursor-pointer"
      >
        <div className="size-12 rounded-lg overflow-hidden bg-muted shrink-0 relative border border-border/40 flex items-center justify-center">
          {recipe.cover_image_url ? (
            <img
              src={recipe.cover_image_url}
              alt={recipe.title}
              className="size-full object-cover group-hover:scale-105 transition-transform"
              loading="lazy"
            />
          ) : (
            <CookingPot className="size-5 text-muted-foreground/60" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-2xs uppercase font-bold text-primary font-mono tracking-wider">
              {recipe.category || "Receita"}
            </span>
            {recipe.prep_time && (
              <span className="text-2xs text-muted-foreground font-mono">
                • {recipe.prep_time}
              </span>
            )}
          </div>
          <h4 className="text-xs font-semibold text-foreground truncate group-hover:text-primary transition-colors">
            {recipe.title}
          </h4>
          {recipe.description && (
            <p className="text-2xs text-muted-foreground truncate">
              {recipe.description}
            </p>
          )}
        </div>
        <ChevronRight className="size-4 text-muted-foreground/50 shrink-0 group-hover:text-foreground group-hover:translate-x-0.5 transition-transform duration-200" />
      </Link>
    );
  }

  return (
    <Link
      to="/receitas/$id"
      params={{ id: recipe.id }}
      className="group rounded-lg border border-border/50 bg-card overflow-hidden hover:border-primary/40 transition-colors duration-200 flex flex-col justify-between"
    >
      <div className="aspect-video w-full bg-muted overflow-hidden relative flex items-center justify-center">
        {recipe.cover_image_url ? (
          <img
            src={recipe.cover_image_url}
            alt={recipe.title}
            className="size-full object-cover group-hover:scale-103 transition-transform duration-300"
            loading="lazy"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-1 text-muted-foreground/60 p-4">
            <CookingPot className="size-8" />
            <span className="text-2xs font-mono">Gastronomia</span>
          </div>
        )}
        {recipe.prep_time && (
          <span className="absolute bottom-2 left-2 rounded-md bg-background/90 px-2 py-1 text-2xs font-mono font-medium text-foreground">
            {recipe.prep_time}
          </span>
        )}
      </div>
      <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
        <div>
          <span className="text-2xs font-mono uppercase text-primary font-semibold">
            {recipe.category || "Receita"}
          </span>
          <h4 className="text-sm font-semibold text-foreground line-clamp-2 group-hover:text-primary transition-colors">
            {recipe.title}
          </h4>
        </div>
        {recipe.description && (
          <p className="text-xs text-muted-foreground line-clamp-2">
            {recipe.description}
          </p>
        )}
      </div>
    </Link>
  );
}

function getTotalCount(result: FederatedSearchResponse | null): number {
 if (!result) return 0;
 return result.total;
}

// ── Cards de resultado ─────────────────────────────────────────────────────

function EventCard({ event, isMobileList = false }: { event: SearchResultEvent; isMobileList?: boolean }) {
  const date = new Date(event.event_date);
  const formatted = date.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  if (isMobileList) {
    return (
      <Link
        to="/evento/$id"
        params={{ id: event.id }}
        className="p-3 flex items-center justify-between gap-3 hover:bg-muted/40 transition-colors group cursor-pointer"
      >
        <div className="size-12 rounded-lg bg-muted/20 border border-border/40 shrink-0 overflow-hidden flex items-center justify-center">
          {event.cover_image ? (
            <img src={event.cover_image} alt={event.title} className="size-full object-cover" />
          ) : (
            <Calendar className="size-5 text-muted-foreground/40" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-bold text-xs text-foreground line-clamp-2 text-anti-truncate group-hover:text-primary transition-colors">
            {event.title}
          </p>
          <div className="flex items-center gap-2 text-2xs text-muted-foreground flex-wrap">
            <span>{formatted}</span>
            {event.location && (
              <>
                <span>•</span>
                <span className="line-clamp-1">{event.location}</span>
              </>
            )}
          </div>
          <span className="text-2xs font-mono font-semibold text-muted-foreground">
            {event.is_free ? "Gratuito" : "Ingresso"}
          </span>
        </div>
        <ChevronRight className="size-4 text-muted-foreground shrink-0 group-hover:translate-x-0.5 transition-transform" />
      </Link>
    );
  }

  return (
    <Link
      to="/evento/$id"
      params={{ id: event.id }}
      className="flex items-stretch rounded-lg bg-card hover:bg-muted transition-colors overflow-hidden p-0 group border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="relative w-20 sm:w-24 bg-muted shrink-0 overflow-hidden">
        {event.cover_image ? (
          <img
            src={event.cover_image}
            alt={event.title}
            className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          <div className="size-full bg-muted flex items-center justify-center">
            <Calendar className="size-6 text-muted-foreground" />
          </div>
        )}
      </div>
      <div className="flex-1 min-w-0 p-3 space-y-1">
        <p className="font-semibold text-xs sm:text-sm text-foreground line-clamp-2 text-anti-truncate group-hover:text-primary">
          {event.title}
        </p>
        <p className="text-xs text-muted-foreground">{formatted}</p>
        {event.location && (
          <p className="text-xs text-muted-foreground line-clamp-1">{event.location}</p>
        )}
        <Badge variant="outline" className="mt-1 text-2xs font-mono border-border py-1 px-2">
          {event.is_free ? "Gratuito" : "Pago"}
        </Badge>
      </div>
      <ChevronRight className="size-4 text-muted-foreground self-center mr-3 shrink-0" />
    </Link>
  );
}

function ClassifiedCard({ classified, isMobileList = false }: { classified: SearchResultClassified; isMobileList?: boolean }) {
  if (isMobileList) {
    return (
      <Link
        to="/classificados/$id"
        params={{ id: classified.id }}
        className="p-3 flex items-center justify-between gap-3 hover:bg-muted transition-colors group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="size-12 rounded-lg bg-muted border border-border shrink-0 overflow-hidden flex items-center justify-center">
          {classified.images && classified.images[0] ? (
            <img
              src={classified.images[0]}
              alt={classified.title}
              className="size-full object-cover"
              loading="lazy"
            />
          ) : (
            <Tag size={20} className="text-muted-foreground" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="font-bold text-xs text-foreground line-clamp-2 text-anti-truncate group-hover:text-primary transition-colors">
              {classified.title}
            </h4>
            {classified.category && (
              <span className="text-3xs font-mono uppercase px-1 py-1 rounded border border-border text-muted-foreground">
                {classified.category}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="font-mono font-black text-foreground text-xs">
              {classified.price_cents ? formatMoney(classified.price_cents) : "A combinar"}
            </span>
            {classified.location_text && (
              <>
                <span className="text-muted-foreground">•</span>
                <span className="text-muted-foreground text-2xs line-clamp-1">{classified.location_text}</span>
              </>
            )}
          </div>
        </div>
        <ChevronRight className="size-4 text-muted-foreground shrink-0 group-hover:translate-x-0.5 transition-transform" />
      </Link>
    );
  }

  return (
    <Link
      to="/classificados/$id"
      params={{ id: classified.id }}
      className="flex items-stretch justify-between rounded-lg bg-card hover:border-ring transition-colors duration-200 overflow-hidden p-0 group border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="relative w-24 sm:w-28 bg-muted shrink-0 overflow-hidden">
        {classified.images && classified.images[0] ? (
          <img
            src={classified.images[0]}
            alt={classified.title}
            className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
            loading="lazy"
          />
        ) : (
          <div className="size-full flex items-center justify-center text-muted-foreground">
            <Tag size={24} />
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0 p-3 space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          {classified.category && (
            <Badge variant="outline" className="text-3xs uppercase font-mono px-2 py-1 border-border">
              {classified.category}
            </Badge>
          )}
          {(classified as any).deal_type && (
            <span className="text-2xs font-mono text-muted-foreground uppercase font-bold">
              • {(classified as any).deal_type}
            </span>
          )}
        </div>

        <h3 className="font-bold text-xs sm:text-sm text-foreground line-clamp-2 text-anti-truncate group-hover:text-primary transition-colors">
          {classified.title}
        </h3>

        <div className="flex items-center gap-2 text-xs">
          <span className="font-mono font-black text-foreground text-sm">
            {classified.price_cents ? formatMoney(classified.price_cents) : "A combinar"}
          </span>
          {classified.location_text && (
            <>
              <span className="text-muted-foreground">•</span>
              <span className="text-muted-foreground line-clamp-1">{classified.location_text}</span>
            </>
          )}
        </div>
      </div>
    </Link>
  );
}

function StoreCard({ store, isMobileList = false }: { store: SearchResultStore; isMobileList?: boolean }) {
  if (isMobileList) {
    return (
      <Link
        to="/loja/$slug"
        params={{ slug: store.slug }}
        className="p-3 flex items-center justify-between gap-3 hover:bg-muted transition-colors group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="size-11 rounded-lg bg-muted border border-border shrink-0 overflow-hidden flex items-center justify-center">
          {store.logo_url ? (
            <img src={store.logo_url} alt={store.name} className="size-full object-cover" />
          ) : (
            <Store className="size-5 text-muted-foreground" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-bold text-xs text-foreground line-clamp-2 text-anti-truncate group-hover:text-primary transition-colors">
            {store.name}
          </p>
          {store.description && (
            <p className="text-2xs text-muted-foreground line-clamp-1">{store.description}</p>
          )}
        </div>
        <ChevronRight className="size-4 text-muted-foreground shrink-0 group-hover:translate-x-0.5 transition-transform" />
      </Link>
    );
  }

  return (
    <Link
      to="/loja/$slug"
      params={{ slug: store.slug }}
      className="flex gap-3 p-3 rounded-lg bg-card hover:bg-muted transition-colors group border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {store.logo_url ? (
        <img
          src={store.logo_url}
          alt={store.name}
          className="size-12 object-cover rounded-lg shrink-0"
        />
      ) : (
        <div className="size-12 bg-muted rounded-lg shrink-0 flex items-center justify-center">
          <Store className="size-5 text-muted-foreground" />
        </div>
      )}
      <div className="flex-1 min-w-0 self-center">
        <p className="font-semibold text-sm text-foreground group-hover:text-primary line-clamp-2 text-anti-truncate">
          {store.name}
        </p>
        {store.description && (
          <p className="text-xs text-muted-foreground line-clamp-2">{store.description}</p>
        )}
      </div>
      <ChevronRight className="size-4 text-muted-foreground self-center shrink-0" />
    </Link>
  );
}

function ResultSection({
 title,
 count,
 icon: Icon,
 children,
}: {
 title: string;
 count: number;
 icon: React.ElementType;
 children: React.ReactNode;
}) {
 if (count === 0) return null;
 return (
 <section className="mb-8 space-y-3">
 <div className="flex items-center gap-2">
 <Icon className="size-4 text-primary" />
 <h2 className="text-sm font-bold text-foreground">{title}</h2>
 </div>
 <div className="space-y-2">{children}</div>
 </section>
 );
}

// ── Componente Principal ───────────────────────────────────────────────────

function SearchPage() {
  const {
    result: initialResult = null,
    query: initialQuery = "",
    activeCity: initialActiveCity = null,
    discoveryData = null,
    userAffinities = [],
  } = ((Route.useLoaderData() as any) || {});
  const navigate = useNavigate();
  const { isCompact } = useWindowSizeClass();
  const [input, setInput] = useState(initialQuery ?? "");
  const [cityFilter, setCityFilter] = useState<string | undefined>(() => initialActiveCity || resolveActiveCity());
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      if (typeof window !== "undefined") {
        const stored = localStorage.getItem("waesy_recent_searches");
        return stored ? JSON.parse(stored) : [];
      }
    } catch {}
    return [];
  });

  const saveRecentSearch = (term: string) => {
    const trimmed = term.trim();
    if (!trimmed || trimmed.length < 2) return;
    setRecentSearches((prev) => {
      const next = [trimmed, ...prev.filter((t) => t.toLowerCase() !== trimmed.toLowerCase())].slice(0, 8);
      try {
        localStorage.setItem("waesy_recent_searches", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const removeRecentSearch = (term: string) => {
    setRecentSearches((prev) => {
      const next = prev.filter((t) => t !== term);
      try {
        localStorage.setItem("waesy_recent_searches", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const clearRecentSearches = () => {
    setRecentSearches([]);
    try {
      localStorage.removeItem("waesy_recent_searches");
    } catch {}
  };

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const [result, setResult] = useState<FederatedSearchResponse | null>(initialResult);
  const { trackSearch } = useTelemetry();
  const [activeType, setActiveType] = useState<string>("todos");
  const [viewMode, setViewMode] = useState<ViewModeType>("grid");

  // Estados do Motor de Busca Facetada (V135 Deep Engine)
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedNiches, setSelectedNiches] = useState<string[]>([]);
  const [selectedMinPrice, setSelectedMinPrice] = useState<number | undefined>();
  const [selectedMaxPrice, setSelectedMaxPrice] = useState<number | undefined>();
  const [selectedSort, setSelectedSort] = useState<string>("relevance_telemetry");
  const [facetedFacets, setFacetedFacets] = useState<FacetedSearchFacets | null>(null);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (selectedCategories.length > 0) count += selectedCategories.length;
    if (selectedNiches.length > 0) count += selectedNiches.length;
    if (selectedMinPrice !== undefined) count += 1;
    if (selectedMaxPrice !== undefined) count += 1;
    if (selectedSort !== "relevance_telemetry") count += 1;
    return count;
  }, [selectedCategories, selectedNiches, selectedMinPrice, selectedMaxPrice, selectedSort]);

  const handleApplyFilters = async (filters: {
    categories: string[];
    niches: string[];
    minPrice?: number;
    maxPrice?: number;
    sort: string;
  }) => {
    setSelectedCategories(filters.categories);
    setSelectedNiches(filters.niches);
    setSelectedMinPrice(filters.minPrice);
    setSelectedMaxPrice(filters.maxPrice);
    setSelectedSort(filters.sort);

    try {
      const facetedRes = await searchFacetedCatalog({
        data: {
          query: input.trim(),
          category_slugs: filters.categories,
          niches: filters.niches,
          min_price_cents: filters.minPrice,
          max_price_cents: filters.maxPrice,
          sort_by: filters.sort as any,
        },
      });

      if (facetedRes) {
        setFacetedFacets(facetedRes.facets);
        setResult((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            products: facetedRes.items.map((it) => ({
              type: "product" as const,
              id: it.id,
              title: it.title,
              slug: it.slug,
              price_cents: it.price_cents,
              cover_url: it.cover_url,
              store_id: it.store.id,
              status: "published",
            })),
          };
        });
      }
    } catch (err) {
      console.error("[faceted-search] Erro ao aplicar filtros facetados:", err);
    }
  };

  const handleSearch = async (
    q: string,
    overrideFilters?: {
      categories?: string[];
      niches?: string[];
      minPrice?: number;
      maxPrice?: number;
      sort?: string;
    }
  ) => {
    const trimmed = q.trim();
    if (!trimmed || trimmed.length < 2) return;

    saveRecentSearch(trimmed);
    navigate({ to: Route.fullPath, search: { q: trimmed } });

    const categoriesToUse = overrideFilters?.categories ?? selectedCategories;
    const nichesToUse = overrideFilters?.niches ?? selectedNiches;
    const minPriceToUse =
      overrideFilters?.minPrice !== undefined
        ? overrideFilters.minPrice
        : selectedMinPrice;
    const maxPriceToUse =
      overrideFilters?.maxPrice !== undefined
        ? overrideFilters.maxPrice
        : selectedMaxPrice;
    const sortToUse = overrideFilters?.sort ?? selectedSort;

    try {
      const effectiveCity = overrideFilters && "city" in (overrideFilters as any) ? (overrideFilters as any).city : cityFilter;
      const [res, facetedRes] = await Promise.all([
        federatedSearch({ data: { query: trimmed, city: effectiveCity } }),
        searchFacetedCatalog({
          data: {
            query: trimmed,
            category_slugs: categoriesToUse,
            niches: nichesToUse,
            min_price_cents: minPriceToUse,
            max_price_cents: maxPriceToUse,
            sort_by: sortToUse as any,
          },
        }).catch(() => null),
      ]);

      if (facetedRes) {
        setFacetedFacets(facetedRes.facets);
        if (facetedRes.items.length > 0 && res) {
          res.products = facetedRes.items.map((it) => ({
            type: "product" as const,
            id: it.id,
            title: it.title,
            slug: it.slug,
            price_cents: it.price_cents,
            cover_url: it.cover_url,
            store_id: it.store.id,
            status: "published",
          }));
        }
      }

      setResult(res);
      trackSearch(trimmed, nichesToUse[0] || "geral", res?.total ?? 0, {
        categories: categoriesToUse,
        sort: sortToUse,
      });
    } catch (e: unknown) {
      toast.error(
        (e instanceof Error ? e.message : String(e)) || "Erro ao buscar. Tente novamente.",
      );
      setResult(null);
    }
  };

  const onSearchInputChange = (val: string) => {
    setInput(val);
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    if (!val || val.trim().length < 2) {
      setResult(null);
      return;
    }
    debounceRef.current = setTimeout(() => {
      handleSearch(val);
    }, 300);
  };

  const total = getTotalCount(result);
  const hasResults = result !== null && total > 0;

  // Filtrar por tipo ativo
  const filteredProducts = activeType === "todos" || activeType === "product" ? (result?.products ?? []) : [];
  const filteredEvents = activeType === "todos" || activeType === "event" ? (result?.events ?? []) : [];
  const filteredClassifieds =
    activeType === "todos" || activeType === "classified" ? (result?.classifieds ?? []) : [];
  const filteredStores = activeType === "todos" || activeType === "store" ? (result?.stores ?? []) : [];
  const filteredRecipes = activeType === "todos" || activeType === "recipe" ? (result?.recipes ?? []) : [];

  const [selectedStoreMarker, setSelectedStoreMarker] = useState<any | null>(null);

  // Marcadores do Mapa — apenas lojas com coordenadas reais
  const mapMarkers: MapMarkerItem[] = useMemo(() => {
    return filteredStores
      .filter((s) => s.latitude && s.longitude)
      .map((s) => ({
        id: s.id,
        title: s.name,
        lat: s.latitude!,
        lng: s.longitude!,
        category: "store",
        image_url: s.logo_url,
      }));
  }, [filteredStores]);

  return (
    <div className="w-full max-w-7xl mx-auto space-y-4 sm:space-y-6 pb-20 px-0 sm:px-6">
      {/* ── 1. Barra de Busca Canônica Padronizada ── */}
      <DiscoveryControlBar
        search={input}
        onSearchChange={onSearchInputChange}
        searchPlaceholder="Busque por produtos, lojas, serviços, eventos..."
        categories={TYPE_FILTERS}
        activeCategory={activeType}
        onSelectCategory={setActiveType}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        allowedViewModes={["grid", "list", "feed"]}
        resultsCount={total}
        onFilterClick={() => setIsFilterSheetOpen(true)}
        activeFiltersCount={activeFiltersCount}
      />

      {cityFilter && (
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="text-xs font-medium px-3 py-1 rounded-full flex items-center gap-2">
            <span>Cidade: {cityFilter}</span>
            <button
              type="button"
              onClick={() => {
                setCityFilter(undefined);
                if (input && input.trim().length >= 2) {
                  void handleSearch(input, { city: undefined } as any);
                }
              }}
              aria-label="Buscar em todas as cidades"
              className="size-11 min-h-11 min-w-11 sm:size-6 sm:min-h-0 sm:min-w-0 rounded-full flex items-center justify-center hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-3" />
            </button>
          </Badge>
        </div>
      )}

      {/* ── 2. Estado Inicial de Descoberta Visual (Instagram / Mercado Livre Style) ── */}
      {!input && !hasResults && (
        <div className="space-y-6 pt-1">
          {/* Histórico de Buscas Recentes */}
          {recentSearches.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-foreground flex items-center gap-2">
                  <Clock className="size-3.5 text-muted-foreground" />
                  <span>Buscas recentes</span>
                </span>
                <button
                  type="button"
                  onClick={clearRecentSearches}
                  className="text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
                >
                  Limpar tudo
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {recentSearches.map((term) => (
                  <div
                    key={term}
                    className="inline-flex items-center gap-2 pl-3 pr-2 py-1 rounded-lg text-xs font-semibold bg-muted/60 hover:bg-muted text-foreground transition-colors duration-200 group"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setInput(term);
                        handleSearch(term);
                      }}
                      className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {term}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeRecentSearch(term);
                      }}
                      className="size-4 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
                      title="Remover termo"
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recomendado para Você (Afinidade Real do Usuário) */}
          {userAffinities && userAffinities.length > 0 && (
            <div className="space-y-2">
              <span className="text-xs font-bold text-foreground flex items-center gap-2">
                <Star className="size-3.5 text-primary" />
                <span>Recomendado para você</span>
              </span>
              <div className="flex flex-wrap gap-2">
                {userAffinities.map((item: any) => {
                  const tagLabel = item.tag || item.category || String(item);
                  return (
                    <button
                      key={tagLabel}
                      type="button"
                      onClick={() => {
                        setInput(tagLabel);
                        handleSearch(tagLabel);
                      }}
                      className="px-3 py-2 rounded-lg text-xs font-semibold bg-muted/40 text-foreground border border-border/40 hover:bg-muted transition-colors duration-200 cursor-pointer select-none active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      #{tagLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Em Alta na Cidade (Trending dinâmico do banco) */}
          {discoveryData?.trendingTerms && discoveryData.trendingTerms.length > 0 && (
            <div className="space-y-2">
              <span className="text-xs font-bold text-foreground flex items-center gap-2">
                <TrendingUp className="size-3.5 text-primary" />
                <span>Em alta na região</span>
              </span>
              <div className="flex flex-wrap gap-2">
                {discoveryData.trendingTerms.map((term: string) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => {
                      setInput(term);
                      handleSearch(term);
                    }}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-card border border-border/60 hover:border-primary/40 hover:text-primary text-foreground transition-colors duration-200 cursor-pointer select-none active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Atalhos Rápidos para Verticais */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
            {[
              { to: "/mercado", label: "Mercado e Feira", icon: ShoppingBag, color: "text-foreground bg-muted/30 border border-border/40" },
              { to: "/gastronomia", label: "Gastronomia", icon: Store, color: "text-foreground bg-muted/30 border border-border/40" },
              { to: "/classificados", label: "Classificados", icon: Tag, color: "text-foreground bg-muted/30 border border-border/40" },
              { to: "/agenda", label: "Eventos e Festas", icon: Calendar, color: "text-foreground bg-muted/30 border border-border/40" },
            ].map((cat) => {
              const Icon = cat.icon;
              return (
                <Link
                  key={cat.to}
                  to={cat.to as any}
                  className="flex items-center gap-3 p-3 min-h-11 rounded-lg bg-card border border-border/60 hover:bg-muted/40 transition-colors duration-200 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className={`flex size-9 items-center justify-center rounded-lg ${cat.color} shrink-0 group-hover:scale-105 transition-transform`}>
                    <Icon className="size-4.5" />
                  </div>
                  <span className="text-xs font-semibold text-foreground truncate">
                    {cat.label}
                  </span>
                </Link>
              );
            })}
          </div>

          {/* Mural de Descoberta Visual (Estilo Instagram / Mercado Livre) */}
          {discoveryData?.products && discoveryData.products.length > 0 && (
            <div className="space-y-3 pt-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold tracking-tight text-foreground">
                  Destaques da Comunidade
                </h3>
                <Link to="/mercado" className="text-xs font-semibold text-primary hover:underline">
                  Ver catálogo
                </Link>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {discoveryData.products.slice(0, 8).map((p: any) => (
                  <Link
                    key={p.id}
                    to="/produto/$slug"
                    params={{ slug: p.slug || p.id }}
                    className="flex flex-col rounded-lg overflow-hidden bg-card border border-border/60 hover:border-border transition-colors duration-200 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="aspect-square bg-muted overflow-hidden relative">
                      {p.cover_url ? (
                        <img
                          src={p.cover_url}
                          alt={p.title}
                          className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="size-full flex items-center justify-center text-muted-foreground/30">
                          <ShoppingBag className="size-8" />
                        </div>
                      )}
                    </div>
                    <div className="p-3 space-y-1">
                      <p className="text-xs font-semibold text-foreground truncate group-hover:text-primary transition-colors">
                        {p.title}
                      </p>
                      <p className="text-xs font-semibold font-mono text-foreground">
                        {formatMoney(p.price_cents)}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Lojas em Destaque no Mural */}
          {discoveryData?.stores && discoveryData.stores.length > 0 && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold tracking-tight text-foreground">
                  Lojas e Negócios Locais
                </h3>
                <Link to="/diretorio" className="text-xs font-semibold text-primary hover:underline">
                  Guia completo
                </Link>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {discoveryData.stores.slice(0, 4).map((s: any) => (
                  <Link
                    key={s.id}
                    to="/bio/$slug"
                    params={{ slug: s.slug }}
                    className="flex items-center gap-3 p-3 rounded-lg bg-card border border-border/60 hover:bg-muted/50 transition-colors duration-200 group"
                  >
                    <div className="size-10 rounded-lg overflow-hidden bg-muted shrink-0 flex items-center justify-center border border-border/40">
                      {s.logo_url ? (
                        <img src={s.logo_url} alt={s.name} className="size-full object-cover" />
                      ) : (
                        <Store className="size-5 text-muted-foreground" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-foreground truncate group-hover:text-primary">
                        {s.name}
                      </p>
                      <p className="text-2xs text-muted-foreground truncate">{s.category}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

 {input.length >= 2 && result !== null && total === 0 && (
 <div className="py-12 text-center space-y-4 bg-card rounded-lg p-6">
 <EmptyState
 title={`Nenhum resultado encontrado para "${input}"`}
 description="Tente buscar por termos mais genéricos ou explore as categorias abaixo."
 />
 <div className="flex flex-wrap justify-center gap-2 pt-2">
 <Link
 to="/mercado"
 className="px-4 py-2 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 transition-colors duration-200"
 >
 Ir para o Mercado
 </Link>
 <Link
 to="/gastronomia"
 className="px-4 py-2 rounded-lg text-xs font-bold bg-muted hover:bg-muted/80 text-foreground transition-colors duration-200"
 >
 Ver Restaurantes
 </Link>
 <Link
 to="/classificados"
 className="px-4 py-2 rounded-lg text-xs font-bold bg-muted hover:bg-muted/80 text-foreground transition-colors duration-200"
 >
 Explorar Desapegos
 </Link>
 </div>
 </div>
 )}

 {/* Visualização de Radar no Mapa quando viewMode === "feed" */}
 {hasResults && viewMode === "feed" && (
 <div className="space-y-4">
 <div className="h-115 w-full rounded-lg overflow-hidden border border-border/60 relative">
 <MapLibreCanvas
 markers={mapMarkers}
 selectedMarkerId={selectedStoreMarker?.id}
 onMarkerClick={(m) => {
 const found = filteredStores.find((s) => s.id === m.id);
 setSelectedStoreMarker(found || null);
 }}
 className="size-full"
 />

 {/* Bottom Card Flutuante de Estabelecimento Selecionado */}
 {selectedStoreMarker && (
 <div className="absolute bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:w-80 p-4 rounded-lg border border-border bg-card flex items-center justify-between gap-3 animate-in fade-in slide-in-from-bottom-2">
 <div className="flex items-center gap-3 min-w-0">
 <div className="size-10 rounded-lg overflow-hidden bg-muted shrink-0 flex items-center justify-center">
 {selectedStoreMarker.logo_url ? (
 <img src={selectedStoreMarker.logo_url} alt={selectedStoreMarker.name} className="size-full object-cover" />
 ) : (
 <Store className="size-5 text-muted-foreground" />
 )}
 </div>
 <div className="min-w-0">
 <span className="text-xs font-bold text-foreground line-clamp-2 text-anti-truncate block">{selectedStoreMarker.name}</span>
 <span className="text-2xs text-success font-semibold">• Aberto agora</span>
 </div>
 </div>

 <Button size="sm" asChild className="text-xs h-8 font-semibold shrink-0 min-h-11 sm:min-h-0">
 <Link to="/bio/$slug" params={{ slug: selectedStoreMarker.slug }}>
 Ver Loja
 </Link>
 </Button>
 </div>
 )}
 </div>
 </div>
 )}

  {/* Visualização Padrão em Grade/Lista quando viewMode !== "feed" */}
  {hasResults && viewMode !== "feed" && (
    <div className="space-y-6 pt-2">
      {/* Seção de Lojas */}
      <ResultSection
        title="Lojas"
        count={filteredStores.length}
        icon={Store}
      >
        {isCompact ? (
          <div className="divide-y divide-border/30 rounded-lg border border-border/40 bg-card overflow-hidden">
            {filteredStores.map((store) => (
              <StoreCard key={store.id} store={store} isMobileList />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {filteredStores.map((store) => (
              <StoreCard key={store.id} store={store} />
            ))}
          </div>
        )}
      </ResultSection>

      {/* Seção de Produtos */}
      {filteredProducts.length > 0 && (
        <section className="mb-8 space-y-3">
          <div className="flex items-center gap-2">
            <ShoppingBag className="size-4 text-primary" />
            <h2 className="text-sm font-bold text-foreground">Produtos</h2>
            <Badge variant="outline" className="text-2xs font-mono border-border/70">
              {filteredProducts.length}
            </Badge>
          </div>
          <ProductGrid
            result={{
              status: "ok",
              data: filteredProducts.map((p) => ({
                ...p,
                priceCents: p.price_cents ?? 0,
                coverUrl: p.cover_url ?? null,
                compareAtCents: (p as any).compare_at_cents ?? null,
                isBoosted: Boolean((p as any).is_boosted),
              })) as any,
              total: filteredProducts.length,
            } as any}
            viewMode={viewMode === "list" ? "list" : "grid"}
          />
        </section>
      )}

      {/* Seção de Classificados */}
      <ResultSection
        title="Classificados"
        count={filteredClassifieds.length}
        icon={Tag}
      >
        {isCompact ? (
          <div className="divide-y divide-border/30 rounded-lg border border-border/40 bg-card overflow-hidden">
            {filteredClassifieds.map((classified) => (
              <ClassifiedCard key={classified.id} classified={classified} isMobileList />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filteredClassifieds.map((classified) => (
              <ClassifiedCard key={classified.id} classified={classified} />
            ))}
          </div>
        )}
      </ResultSection>

      
      {/* Seção de Receitas */}
      <ResultSection
        title="Receitas"
        count={filteredRecipes.length}
        icon={CookingPot}
      >
        {isCompact ? (
          <div className="divide-y divide-border/30 rounded-lg border border-border/40 bg-card overflow-hidden">
            {filteredRecipes.map((recipe) => (
              <RecipeCard key={recipe.id} recipe={recipe} isMobileList />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filteredRecipes.map((recipe) => (
              <RecipeCard key={recipe.id} recipe={recipe} />
            ))}
          </div>
        )}
      </ResultSection>

      {/* Seção de Eventos */}
      <ResultSection
        title="Eventos"
        count={filteredEvents.length}
        icon={Calendar}
      >
        {isCompact ? (
          <div className="divide-y divide-border/30 rounded-lg border border-border/40 bg-card overflow-hidden">
            {filteredEvents.map((event) => (
              <EventCard key={event.id} event={event} isMobileList />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {filteredEvents.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </div>
        )}
      </ResultSection>
    </div>
  )}

  {/* ── 3. Motor de Busca Facetada (FacetedSearchSheet Bottom Sheet / Slide-over) ── */}
  <FacetedSearchSheet
    isOpen={isFilterSheetOpen}
    onClose={() => setIsFilterSheetOpen(false)}
    facets={facetedFacets}
    selectedCategories={selectedCategories}
    selectedNiches={selectedNiches}
    selectedMinPrice={selectedMinPrice}
    selectedMaxPrice={selectedMaxPrice}
    selectedSort={selectedSort}
    totalResultsCount={total}
    onApplyFilters={handleApplyFilters}
    onResetFilters={() => {
      setSelectedCategories([]);
      setSelectedNiches([]);
      setSelectedMinPrice(undefined);
      setSelectedMaxPrice(undefined);
      setSelectedSort("relevance_telemetry");
      if (input.trim()) {
        handleSearch(input.trim(), {
          categories: [],
          niches: [],
          minPrice: undefined,
          maxPrice: undefined,
          sort: "relevance_telemetry",
        });
      }
    }}
  />
 </div>
 );
}
