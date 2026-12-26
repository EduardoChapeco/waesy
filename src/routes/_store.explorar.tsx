import React, { useState, useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Tag, Newspaper, Briefcase, CalendarDots, MapPin, Clock, WhatsappLogo, Buildings, Star, CheckCircle, Storefront, ArrowRight, Ticket, UserCircle, Target, Rss, ChatCircleDots } from "@phosphor-icons/react";
import { BannerHeroCarousel } from "@/components/commerce/banner-hero-carousel";
import { SquareCategoryButton } from "@/components/home/SquareCategoryButton";
import { HorizontalRail } from "@/components/commerce/horizontal-rail";
import { PlacesHighlightBadge } from "@/components/shell/places-highlight-badge";
import { NewsCard } from "@/components/news/news-card";
import { DiscoveryControlBar, type ViewModeType, type FilterChipOption } from "@/components/commerce/discovery-control-bar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/money";
import { trackAndOpenWhatsApp } from "@/lib/whatsapp";
import { ProceduralInfiniteFeed } from "@/components/commerce/procedural-infinite-feed";
import { AdTelemetryBeacon } from "@/components/commerce/ad-telemetry-beacon";
import { VitrineEngineSelector } from "@/components/commerce/vitrine-engine-selector";
import type { VitrineEngineMode } from "@/types/marketplace-compliance";

import { resolveActiveCity } from "@/lib/city-helper";

// BFF Functions — 100% Real no Supabase | Zero Mocks
import { listActiveBanners, type BannerDTO } from "@/services/banner.functions";
import { listHomeHeroCards, type HotpageDTO } from "@/services/hotpage.functions";
import { listPublicHomePageSections, type HomePageSectionDTO } from "@/services/admin-home-cms.functions";
import { getPublicDirectory, type DirectoryListingDTO } from "@/services/directory.functions";
import { getPublicClassifieds } from "@/services/classifieds.functions";
import { listPublicJobs, type JobItemDTO } from "@/services/jobs.functions";
import { getPublicEvents } from "@/services/events.functions";
import { listPublicArticles, type NewsArticleDTO } from "@/services/news.functions";
import { getMuralFeed, type MuralFeedResponse } from "@/services/social.functions";
import { getAllPublicConcursos, type RaffleDTO } from "@/services/invite.functions";
import { getMarketplaceFeed, type FlashOfferDTO } from "@/services/marketplace.functions";
import { listUnifiedListings } from "@/services/unified-listing.functions";
import { resolveSurfacePageExperienceDocument } from "@/services/surface-cms.functions";
import { OmniPageRenderer } from "@/components/builder/OmniPageRenderer";
import { OfferCard } from "@/components/commerce/offer-card";
import type { UnifiedListing } from "@/types/unified-ad-engine";

const CANONICAL_PILLARS = [
  {
    slug: "places",
    title: "Places (Lista Telefônica)",
    to: "/diretorio",
    isPlacesBadge: true,
  },
  {
    slug: "marketplace",
    title: "Marketplace",
    to: "/marketplace",
  },
  {
    slug: "classificados",
    title: "Classificados",
    to: "/classificados",
  },
  {
    slug: "feed",
    title: "Feed",
    to: "/feed",
  },
  {
    slug: "noticias",
    title: "Notícias",
    to: "/noticias",
  },
  {
    slug: "empregos",
    title: "Empregos",
    to: "/empregos",
  },
  {
    slug: "eventos",
    title: "Eventos",
    to: "/eventos",
  },
  {
    slug: "agenda",
    title: "Agenda",
    to: "/agenda",
  },
  {
    slug: "afiliados",
    title: "Afiliados",
    to: "/afiliados",
  },
  {
    slug: "concursos",
    title: "Concursos",
    to: "/concursos",
  },
];

const DISCOVERY_CATEGORIES: FilterChipOption[] = [
  { id: "todos", label: "Todos os Anúncios", icon: Tag },
  { id: "places", label: "Guia de Lugares", icon: MapPin },
  { id: "marketplace", label: "Marketplace de Empresas", icon: Storefront },
  { id: "classificados", label: "Classificados", icon: Tag },
  { id: "feed", label: "Feed", icon: Rss },
  { id: "noticias", label: "Notícias", icon: Newspaper },
  { id: "empregos", label: "Empregos", icon: Briefcase },
  { id: "eventos", label: "Eventos", icon: Ticket },
  { id: "agenda", label: "Agenda", icon: CalendarDots },
  { id: "afiliados", label: "Afiliados", icon: Target },
  { id: "concursos", label: "Concursos de Sorte", icon: Target },
];

export const Route = createFileRoute("/_store/explorar")({
  head: () => ({
    meta: [
      { title: "Waesy — Explorar Vitrine Comunitária e Negócios Locais" },
      {
        name: "description",
        content:
          "Encontre lugares, empresas, vagas de emprego, classificados e notícias da sua cidade.",
      },
    ],
  }),
  loader: async ({ location }) => {
    try {
      const filteredCity = resolveActiveCity(location.search as any);

      const [
        banners,
        middleBanners,
        footerBanners,
        heroCards,
        placesListings,
        classifieds,
        jobs,
        events,
        newsArticles,
        feedResponse,
        concursos,
        marketplaceFeed,
        workspaceListings,
        cmsSections,
        surfaceExperience,
      ] = await Promise.all([
        listActiveBanners({ data: { placement: "home", city: filteredCity } }).catch(() => []),
        listActiveBanners({ data: { placement: "home_middle", city: filteredCity } }).catch(() => []),
        listActiveBanners({ data: { placement: "home_footer", city: filteredCity } }).catch(() => []),
        listHomeHeroCards().catch(() => []),
        getPublicDirectory({ data: { limit: 12, city: filteredCity } }).catch(() => []),
        getPublicClassifieds({ data: { limit: 12, city: filteredCity } }).catch(() => []),
        listPublicJobs({ data: { limit: 8, city: filteredCity } }).catch(() => []),
        getPublicEvents({ data: { limit: 8, city: filteredCity } }).catch(() => []),
        listPublicArticles({ data: { limit: 6, city: filteredCity } }).catch(() => []),
        getMuralFeed({ data: { limit: 8 } }).catch(() => ({ items: [] })),
        getAllPublicConcursos({ data: { filter: "all" } }).catch(() => []),
        getMarketplaceFeed().catch(() => ({ sections: [], allProducts: [] })),
        listUnifiedListings({ data: { origin: "workspace", limit: 36 } }).catch(() => []),
        listPublicHomePageSections({ data: { city: filteredCity } }).catch(() => []),
        resolveSurfacePageExperienceDocument({ data: { surfaceSlug: "explorar", city: filteredCity } }).catch(
          () => null,
        ),
      ]);

      const directWorkspaceProducts = (workspaceListings || []).map((item: UnifiedListing) => {
        const origPrice = item.compare_at_cents || item.price_cents;
        const price = item.price_cents;
        const discount = origPrice > price ? Math.round(((origPrice - price) / origPrice) * 100) : 0;
        return {
          id: item.id,
          title: item.title,
          slug: item.slug || item.id,
          store_id: item.store_id,
          store_name: item.store_name || "Loja Credenciada",
          price_cents: price,
          original_price_cents: origPrice,
          discount_percent: discount,
          mechanic_label: discount > 0 ? `${discount}% OFF` : "Verificado",
          cover_image: item.cover_url || item.media_urls?.[0] || "",
          selling_unit: item.selling_unit || "un",
          in_stock: item.is_unlimited_stock || (item.stock_quantity ?? 1) > 0,
          has_flash_offer: discount > 0,
        };
      });

      const combinedMap = new Map<string, any>();
      for (const p of directWorkspaceProducts) {
        if (p.id) combinedMap.set(p.id, p);
      }
      for (const p of (marketplaceFeed?.allProducts || [])) {
        if (p.id && !combinedMap.has(p.id)) combinedMap.set(p.id, p);
      }

      return {
        banners: banners || [],
        middleBanners: middleBanners || [],
        footerBanners: footerBanners || [],
        heroCards: heroCards || [],
        placesListings: placesListings || [],
        classifieds: classifieds || [],
        jobs: jobs || [],
        events: events || [],
        newsArticles: newsArticles || [],
        feedPosts: (feedResponse as MuralFeedResponse)?.items || [],
        concursos: concursos || [],
        marketplaceProducts: Array.from(combinedMap.values()),
        cmsSections: cmsSections || [],
        surfaceExperience: surfaceExperience || null,
        activeCity: filteredCity,
      };
    } catch (err) {
      console.error("[loader:_store.explorar] Unhandled loader error:", err);
      return {
        banners: [],
        middleBanners: [],
        footerBanners: [],
        heroCards: [],
        placesListings: [],
        classifieds: [],
        jobs: [],
        events: [],
        newsArticles: [],
        feedPosts: [],
        concursos: [],
        marketplaceProducts: [],
        cmsSections: [],
        surfaceExperience: null,
        activeCity: undefined,
      };
    }
  },
  component: CommunityHomePage,
});

const CANONICAL_EXPLORAR_SHORTCUTS = [
  { id: "exp-restaurantes", title: "Restaurantes", targetUrl: "/gastronomia" },
  { id: "exp-mercados", title: "Mercados", targetUrl: "/mercado" },
  { id: "exp-farmacias", title: "Farmácias", targetUrl: "/farmacia" },
  { id: "exp-explorar", title: "Explorar", targetUrl: "/explorar" },
  { id: "exp-marketplace", title: "Marketplace", targetUrl: "/marketplace" },
  { id: "exp-classificados", title: "Classificados", targetUrl: "/classificados" },
  { id: "exp-viagens", title: "Viagens", targetUrl: "/turismo" },
  { id: "exp-corridas", title: "Corridas", targetUrl: "/mobilidade" },
  { id: "exp-servicos", title: "Serviços", targetUrl: "/diretorio" },
  { id: "exp-mais", title: "Mais", targetUrl: "/explorar" },
];

function CommunityHomePage() {
  const {
    banners = [],
    middleBanners = [],
    footerBanners = [],
    heroCards = [],
    placesListings = [],
    classifieds = [],
    jobs = [],
    events = [],
    newsArticles = [],
    feedPosts = [],
    concursos = [],
    marketplaceProducts = [],
    cmsSections = [],
    surfaceExperience = null,
  } = ((Route.useLoaderData?.() as any) || {});

  const resolvedExploreShortcuts = useMemo(() => {
    const expCatSection = (cmsSections as HomePageSectionDTO[]).find(
      (s) => s.section_key === "explore_categories" && s.is_active !== false,
    );
    const activeItems = (expCatSection?.items || []).filter((it) => it.is_active !== false);
    if (activeItems.length > 0) {
      return activeItems.map((it) => ({
        id: it.id,
        title: it.title || "Categoria",
        targetUrl: it.target_url || "/explorar",
        imageUrl: it.image_desktop_url || it.image_url || it.image_mobile_url || null,
        iconName: it.icon_name || null,
        badgeText: it.badge_text || null,
        bgColor: it.bg_color || null,
        textColor: it.text_color || null,
        buttonShape: it.button_shape || null,
        gradient: it.metadata?.gradient || null,
        shadowMode: it.metadata?.shadow_mode || null,
        showText: it.show_text !== false,
      }));
    }
    return CANONICAL_EXPLORAR_SHORTCUTS.map((c) => ({
      ...c,
      imageUrl: null,
      iconName: null,
      badgeText: null,
      bgColor: null,
      textColor: null,
      buttonShape: null,
      gradient: null,
      shadowMode: null,
      showText: true,
    }));
  }, [cmsSections]);

  // Estado dos 3 Modos Canônicos de Visualização (Feed, Grid, List) e Filtros
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("todos");
  const [viewMode, setViewMode] = useState<ViewModeType>("feed");
  const [engineMode, setEngineMode] = useState<VitrineEngineMode>("empresas");

  // Resolução dinâmica dos cards do topo onde o gestor/admin faz upload de imagens
  const displayHeroCards = useMemo(() => {
    return CANONICAL_PILLARS.map((pillar) => {
      const match = heroCards.find(
        (h: HotpageDTO) =>
          h.slug === pillar.slug ||
          h.slug === `home-${pillar.slug}` ||
          h.target_route === pillar.to ||
          (h.target_route && h.target_route.startsWith(pillar.to))
      );

      const coverUrl = match?.cover_image_url || match?.bg_media_url || null;
      const title = pillar.title;
      const to = pillar.to;

      return {
        ...pillar,
        coverUrl,
        title,
        to,
        isActive: match ? match.is_active !== false : true,
        // Configurações visuais persistidas no banco — Zero sombra por padrão
        showOverlay: match?.show_overlay === true,
        showShadow: match?.show_shadow === true,
        bgOverlayOpacity: typeof match?.bg_overlay_opacity === "number" ? match.bg_overlay_opacity : 30,
        bgColor: match?.bg_color || "var(--color-neutral-950)",
        showTitle: match?.show_title !== false,
        textColor: match?.text_color || null,
      };
    }).filter((card) => (card as any).isActive !== false);
  }, [heroCards]);

  // Filtragem contextual por termo de busca
  const term = search.trim().toLowerCase();

  const filteredPlaces = useMemo(() => {
    if (!term) return placesListings;
    return placesListings.filter(
      (p: any) =>
        (p.business_name || "").toLowerCase().includes(term) ||
        (p.category || "").toLowerCase().includes(term) ||
        (p.address || "").toLowerCase().includes(term)
    );
  }, [placesListings, term]);

  const filteredMarketplaceProducts = useMemo(() => {
    if (!term) return marketplaceProducts;
    return marketplaceProducts.filter(
      (m: any) =>
        (m.title || "").toLowerCase().includes(term) ||
        (m.store_name || "").toLowerCase().includes(term)
    );
  }, [marketplaceProducts, term]);

  const filteredClassifieds = useMemo(() => {
    if (!term) return classifieds;
    return classifieds.filter(
      (c: any) =>
        (c.title || "").toLowerCase().includes(term) ||
        (c.category || "").toLowerCase().includes(term) ||
        (c.location_name || "").toLowerCase().includes(term)
    );
  }, [classifieds, term]);

  const filteredFeed = useMemo(() => {
    if (!term) return feedPosts;
    return feedPosts.filter(
      (f: any) =>
        (f.content_text || "").toLowerCase().includes(term) ||
        (f.profiles?.full_name || "").toLowerCase().includes(term) ||
        (f.location_name || "").toLowerCase().includes(term)
    );
  }, [feedPosts, term]);

  const filteredNews = useMemo(() => {
    if (!term) return newsArticles;
    return newsArticles.filter(
      (n: any) =>
        (n.title || "").toLowerCase().includes(term) ||
        (n.summary || "").toLowerCase().includes(term) ||
        (n.category || "").toLowerCase().includes(term)
    );
  }, [newsArticles, term]);

  const filteredJobs = useMemo(() => {
    if (!term) return jobs;
    return jobs.filter(
      (j: any) =>
        (j.title || "").toLowerCase().includes(term) ||
        (j.company_name || "").toLowerCase().includes(term) ||
        (j.location || "").toLowerCase().includes(term)
    );
  }, [jobs, term]);

  const filteredEvents = useMemo(() => {
    if (!term) return events;
    return events.filter(
      (e: any) =>
        (e.title || "").toLowerCase().includes(term) ||
        (e.category || "").toLowerCase().includes(term) ||
        (e.location || "").toLowerCase().includes(term)
    );
  }, [events, term]);

  const filteredConcursos = useMemo(() => {
    if (!term) return concursos;
    return concursos.filter(
      (c: RaffleDTO) =>
        (c.title || "").toLowerCase().includes(term) ||
        (c.storeName || "").toLowerCase().includes(term) ||
        (c.description || "").toLowerCase().includes(term)
    );
  }, [concursos, term]);

  // Total de itens combinados
  const totalResults =
    filteredPlaces.length +
    filteredMarketplaceProducts.length +
    filteredClassifieds.length +
    filteredFeed.length +
    filteredNews.length +
    filteredJobs.length +
    filteredEvents.length +
    filteredConcursos.length +
    (activeCategory === "todos" || activeCategory === "afiliados" ? 1 : 0);

  // Lista unificada para os modos Grade e Lista (extraindo dados reais sem misturar pilares)
  const unifiedItems = useMemo(() => {
    const list: Array<{
      id: string;
      pillar: "places" | "marketplace" | "classifieds" | "feed" | "noticias" | "empregos" | "eventos" | "agenda" | "afiliados" | "concursos";
      badge: string;
      title: string;
      image?: string | null;
      to: string;
      priceOrDate?: string;
      location?: string;
      phone?: string;
    }> = [];

    // 0. MARKETPLACE (PRODUTOS DE EMPRESAS VERIFICADAS)
    if (activeCategory === "todos" || activeCategory === "marketplace") {
      filteredMarketplaceProducts.forEach((item: any) => {
        list.push({
          id: `mkt-${item.id}`,
          pillar: "marketplace",
          badge: item.store_name || "Marketplace",
          title: item.title,
          image: item.cover_image || null,
          to: `/produto/${item.slug || item.id}`,
          priceOrDate: item.price_cents ? formatMoney(item.price_cents) : undefined,
          location: item.store_name || "Empresa Verificada",
        });
      });
    }

    // 1. PLACES (LISTA TELEFÔNICA)
    if (activeCategory === "todos" || activeCategory === "places") {
      filteredPlaces.forEach((item: any) => {
        const cover = item.banner_url || item.avatar_url || null;
        list.push({
          id: `place-${item.id}`,
          pillar: "places",
          badge: item.category || "Empresa",
          title: item.business_name,
          image: cover,
          to: `/diretorio/${item.id}`,
          priceOrDate: item.rating ? ` ${Number(item.rating).toFixed(1)}` : undefined,
          location: item.address || "Localidade da região",
          phone: item.contact_whatsapp || item.contact_phone,
        });
      });
    }

    // 2. CLASSIFICADOS
    if (activeCategory === "todos" || activeCategory === "classificados") {
      filteredClassifieds.forEach((item: any) => {
        const cover =
          (item.images && item.images[0]) ||
          (item.photos && item.photos[0]) ||
          item.image_url ||
          item.media?.[0] ||
          item.cover_image ||
          null;
        list.push({
          id: `class-${item.id}`,
          pillar: "classifieds",
          badge: item.deal_type || item.category || "Classificado",
          title: item.title,
          image: cover,
          to: `/classificados/${item.id}`,
          priceOrDate: item.price_cents ? formatMoney(item.price_cents) : "Sob Consulta",
          location: item.location_name || item.location_text || "Na região",
          phone: item.contact_whatsapp || item.whatsapp,
        });
      });
    }

    // 3. FEED SOCIAL
    if (activeCategory === "todos" || activeCategory === "feed") {
      filteredFeed.forEach((post: any) => {
        const cover = (post.media_urls && post.media_urls[0]) || null;
        list.push({
          id: `feed-${post.id}`,
          pillar: "feed",
          badge: "Feed",
          title: post.content_text ? post.content_text.slice(0, 90) : "Publicação da comunidade",
          image: cover,
          to: "/feed",
          priceOrDate: post.profiles?.full_name || "Membro local",
          location: post.location_name || "Na cidade",
        });
      });
    }

    // 4. NOTÍCIAS
    if (activeCategory === "todos" || activeCategory === "noticias") {
      filteredNews.forEach((news: any) => {
        list.push({
          id: `news-${news.id}`,
          pillar: "noticias",
          badge: news.category || "Notícia",
          title: news.title,
          image: news.cover_image || null,
          to: `/noticias/${news.slug || news.id}`,
          priceOrDate: news.read_time_minutes ? `${news.read_time_minutes} min de leitura` : undefined,
          location: "Notícia local",
        });
      });
    }

    // 5. EMPREGOS
    if (activeCategory === "todos" || activeCategory === "empregos") {
      filteredJobs.forEach((job: any) => {
        const cover = job.cover_image_url || job.company_logo_url || null;
        list.push({
          id: `job-${job.id}`,
          pillar: "empregos",
          badge: job.contract_type || "Vaga",
          title: job.title,
          image: cover,
          to: `/empregos/${job.id}`,
          priceOrDate: job.salary_display || "A combinar",
          location: job.location || job.company_name || "Na região",
        });
      });
    }

    // 6. EVENTOS
    if (activeCategory === "todos" || activeCategory === "eventos") {
      filteredEvents.forEach((ev: any) => {
        const cover = ev.cover_image || ev.image_url || ev.banner_url || null;
        list.push({
          id: `event-${ev.id}`,
          pillar: "eventos",
          badge: ev.category || "Evento",
          title: ev.title,
          image: cover,
          to: `/evento/${ev.id}`,
          priceOrDate: ev.date_display || ((ev as any).is_free ? "Gratuito" : "Ingressos"),
          location: ev.location || "Na região",
        });
      });
    }

    // 7. AGENDA
    if (activeCategory === "todos" || activeCategory === "agenda") {
      filteredEvents.forEach((ev: any) => {
        const cover = ev.cover_image || ev.image_url || ev.banner_url || null;
        list.push({
          id: `agenda-${ev.id}`,
          pillar: "agenda",
          badge: "Agenda",
          title: ev.title,
          image: cover,
          to: "/agenda",
          priceOrDate: ev.date_display || "Programação confirmada",
          location: ev.location || "Na cidade",
        });
      });
    }

    // 8. AFILIADOS
    if (activeCategory === "todos" || activeCategory === "afiliados") {
      list.push({
        id: "module-afiliados",
        pillar: "afiliados",
        badge: "Afiliados",
        title: "Programa de Afiliados Waesy",
        image: null,
        to: "/afiliados",
        priceOrDate: "Comissões & Tokens",
        location: "Indique empresas e receba recompensas",
      });
    }

    // 9. CONCURSOS DE SORTE
    if (activeCategory === "todos" || activeCategory === "concursos") {
      filteredConcursos.forEach((conc: RaffleDTO) => {
        list.push({
          id: `conc-${conc.id}`,
          pillar: "concursos",
          badge: conc.storeName || "Concurso de Sorte",
          title: conc.title,
          image: null,
          to: `/concursos?concursoId=${conc.id}`,
          priceOrDate: conc.status === "completed" ? "Apurado" : "Gratuito",
          location: "Comunidade Local",
        });
      });
    }

    return list;
  }, [
    activeCategory,
    filteredMarketplaceProducts,
    filteredPlaces,
    filteredClassifieds,
    filteredFeed,
    filteredNews,
    filteredJobs,
    filteredEvents,
    filteredConcursos,
  ]);

  if (surfaceExperience?.mode === "omni_published" && surfaceExperience.document) {
    const live = surfaceExperience.liveData || {};
    return (
      <main className="w-full pb-14 bg-background">
        <OmniPageRenderer
          document={surfaceExperience.document}
          products={live.products?.length ? live.products : marketplaceProducts}
          stores={live.stores?.length ? live.stores : placesListings}
          banners={live.banners?.length ? live.banners : banners}
          newsArticles={live.newsArticles?.length ? live.newsArticles : newsArticles}
          events={live.events?.length ? live.events : events}
          jobs={live.jobs?.length ? live.jobs : jobs}
          classifieds={live.classifieds?.length ? live.classifieds : classifieds}
          hotpages={live.hotpages?.length ? live.hotpages : heroCards}
          posts={live.posts?.length ? live.posts : feedPosts}
        />
      </main>
    );
  }

  return (
    <div className="w-full space-y-4 sm:space-y-4 pb-14">
      {/* ── 1. NAVEGAÇÃO CANÔNICA DE CATEGORIAS (Grid 5x2 Mobile / TetrisGrid Desktop) ── */}
      <section aria-label="Categorias Principais" className="w-full">
        {/* design-lint-ignore DL-29 reason:"Grade iFood canonica 5 colunas movel" expiry:"2027-12-31" */}
        <div className="grid grid-cols-5 md:grid-cols-5 lg:grid-cols-10 gap-y-3 gap-x-2 sm:gap-3">
          {resolvedExploreShortcuts.map((cat) => (
            <SquareCategoryButton
              key={cat.id}
              id={cat.id}
              title={cat.title}
              imageUrl={cat.imageUrl}
              iconName={cat.iconName}
              targetUrl={cat.targetUrl}
              showText={cat.showText}
              badgeText={cat.badgeText}
              bgColor={cat.bgColor}
              textColor={cat.textColor}
              buttonShape={cat.buttonShape}
              gradient={cat.gradient}
              shadowMode={cat.shadowMode}
            />
          ))}
        </div>
      </section>

      {/* ── 2. CARROSSEL DE BANNERS HERO (Se cadastrados) ── */}
      {banners && banners.length > 0 && (
        <section aria-label="Destaques Principais">
          <BannerHeroCarousel banners={banners} />
        </section>
      )}

      {/* ── 2.8. SELETOR TRI-ENGINE: EMPRESAS VS MARKETPLACE PRO VS CLASSIFICADOS LOCAIS ── */}
      <VitrineEngineSelector
        activeMode={engineMode}
        onModeChange={(mode) => {
          setEngineMode(mode);
          if (mode === "empresas") {
            setActiveCategory("places");
          } else if (mode === "marketplace") {
            setActiveCategory("marketplace");
          } else {
            setActiveCategory("classificados");
          }
        }}
      />

      {/* ── 3. BARRA DE CONTROLE CANÔNICA (DiscoveryControlBar: Busca + Categorias + Feed/Grid/List) ── */}
      <DiscoveryControlBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar classificados, eventos, empresas e vagas..."
        categories={DISCOVERY_CATEGORIES}
        activeCategory={activeCategory}
        onSelectCategory={setActiveCategory}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        allowedViewModes={["feed", "grid", "list"]}
      />

      {/* ── 4. RENDERIZAÇÃO DOS 3 MODOS DE VISUALIZAÇÃO ── */}

      {/* ─────────────────────────────────────────────────────────────────────────────
          MODO 1: FEED (TRILHOS HORIZONTAIS COM SNAP SCROLL POR PILAR)
          ───────────────────────────────────────────────────────────────────────────── */}
      {viewMode === "feed" && (
        <div className="space-y-4 sm:space-y-5 mt-2">
          {/* PLACES (LISTA TELEFÔNICA) */}
          {(activeCategory === "todos" || activeCategory === "places") && filteredPlaces.length > 0 && (
            <section aria-label="Places" className="space-y-2">
              <HorizontalRail
                title="Places (Lista Telefônica)"
                actionLabel="Ver todas"
                onAction={() => {}}
                actionTo="/diretorio"
              >
                {filteredPlaces.map((item: DirectoryListingDTO) => {
                  const coverImage = item.banner_url || item.avatar_url;
                  return (
                    <div
                      key={item.id}
                      className="min-w-72 sm:min-w-80 max-w-xs shrink-0 group flex flex-col justify-between rounded-lg border border-border/60 bg-card overflow-hidden hover:border-foreground/30 transition-colors duration-200 h-72"
                    >
                      <Link to="/diretorio/$id" params={{ id: item.id }} className="block">
                        <div className="relative aspect-video w-full overflow-hidden bg-muted/40">
                          {coverImage ? (
                            <img
                              src={coverImage}
                              alt={item.business_name || undefined}
                              className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                              loading="lazy"
                            />
                          ) : (
                            <div className="size-full bg-muted/50 flex items-center justify-center">
                              <Storefront size={28} className="text-muted-foreground/40" />
                            </div>
                          )}
                          <div className="absolute top-2.5 right-2.5">
                            <Badge variant="secondary" className="bg-background/90 text-xs font-bold">
                              {item.category}
                            </Badge>
                          </div>
                        </div>

                        <div className="p-4 space-y-1 h-16 flex flex-col justify-start">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="font-bold text-sm text-foreground truncate group-hover:text-primary transition-colors">
                              {item.business_name}
                            </h3>
                            {item.is_verified && (
                              <CheckCircle size={15} weight="fill" className="text-info shrink-0" />
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground line-clamp-1">
                            {item.address || null}
                          </p>
                        </div>
                      </Link>

                      <div className="px-4 pb-3 pt-0 flex items-center justify-between gap-2 border-t border-border/30 mt-auto h-10">
                        {item.rating ? (
                          <div className="flex items-center gap-1 text-xs font-bold text-warning-strong">
                            <Star size={13} weight="fill" />
                            <span>{Number(item.rating).toFixed(1)}</span>
                          </div>
                        ) : (
                          <span className="text-xs font-medium text-muted-foreground">
                            {item.is_verified ? "Verificado" : "Local"}
                          </span>
                        )}

                        {(item.contact_whatsapp || item.contact_phone) && (
                          <button
                            type="button"
                            onClick={() =>
                              trackAndOpenWhatsApp({
                                phone: item.contact_whatsapp || item.contact_phone || "",
                                message: `Olá! Vi o perfil da ${item.business_name} no Places do Waesy.`,
                                storeId: (item as any).store_id || null,
                                entityType: "directory",
                                entityId: item.id,
                                entityTitle: item.business_name,
                                niche: item.category || undefined,
                              })
                            }
                            className="inline-flex items-center gap-1 text-xs text-muted-foreground/75 font-bold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <WhatsappLogo size={14} weight="bold" />
                            <span>WhatsApp</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </HorizontalRail>
            </section>
          )}

          {/* MARKETPLACE PRODUTOS & OFERTAS DE EMPRESAS HOMOLOGADAS */}
          {(activeCategory === "todos" || activeCategory === "marketplace") && (
            filteredMarketplaceProducts.length > 0 ? (
              <section aria-label="Marketplace de Empresas" className="space-y-2">
                <HorizontalRail
                  title="Marketplace"
                  badge="Empresas Verificadas"
                  actionLabel="Ver vitrine completa"
                  actionTo="/marketplace"
                >
                  {filteredMarketplaceProducts.map((offer: any) => (
                    <div key={offer.id} className="min-w-64 sm:min-w-72 max-w-xs shrink-0 snap-start">
                      <OfferCard {...offer} />
                    </div>
                  ))}
                </HorizontalRail>
              </section>
            ) : activeCategory === "marketplace" ? (
              <div className="py-16 text-center space-y-3 bg-card rounded-lg border border-border/60 p-8">
                <Storefront className="size-10 text-muted-foreground/40 mx-auto" />
                <h2 className="text-sm font-bold text-foreground">
                  Nenhum produto anunciado por empresas no momento
                </h2>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  Novos produtos de empresas parceiras serão listados em breve.
                </p>
              </div>
            ) : null
          )}

          {/* CLASSIFICADOS */}
          {(activeCategory === "todos" || activeCategory === "classificados") && filteredClassifieds.length > 0 && (
            <section aria-label="Classificados" className="space-y-2">
              <HorizontalRail
                title="Classificados"
                actionLabel="Ver todos"
                onAction={() => {}}
                actionTo="/classificados"
              >
                {filteredClassifieds.map((item: any) => {
                  const coverImage =
                    (item.images && item.images[0]) ||
                    (item.photos && item.photos[0]) ||
                    item.image_url ||
                    item.media?.[0] ||
                    item.cover_image;
                  const priceDisplay = item.price_cents ? formatMoney(item.price_cents) : "Sob Consulta";

                  return (
                    <Link
                      key={item.id}
                      to="/classificados/$id"
                      params={{ id: item.id }}
                      className="min-w-60 sm:min-w-68 max-w-72 shrink-0 group flex flex-col justify-between rounded-lg border border-border/60 bg-card overflow-hidden hover:border-foreground/30 transition-colors duration-200 h-80"
                    >
                      <div className="relative aspect-square w-full overflow-hidden bg-muted/30">
                        {coverImage ? (
                          <img
                            src={coverImage}
                            alt={item.title}
                            className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                            loading="lazy"
                          />
                        ) : (
                          <div className="size-full bg-muted/50 flex items-center justify-center">
                            <Tag size={28} className="text-muted-foreground/30" />
                          </div>
                        )}
                        <div className="absolute top-2 left-2">
                          <Badge variant="secondary" className="bg-background/90 text-xs font-bold uppercase">
                            {item.deal_type || item.category || "Anúncio"}
                          </Badge>
                        </div>
                      </div>

                      <div className="p-3 space-y-1 flex-1 flex flex-col justify-between">
                        <p className="font-bold text-sm text-foreground line-clamp-1 group-hover:text-primary transition-colors">
                          {item.title}
                        </p>
                        <p className="text-xs font-black text-foreground font-mono">
                          {priceDisplay}
                        </p>
                        <p className="text-xs text-muted-foreground/75 text-muted-foreground truncate">
                          {item.location_name || item.location_text || "Na sua região"}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </HorizontalRail>
            </section>
          )}

          {/* 3. FEED SOCIAL */}
          {(activeCategory === "todos" || activeCategory === "feed") && filteredFeed.length > 0 && (
            <section aria-label="Feed da Comunidade" className="space-y-2">
              <HorizontalRail
                title="Feed"
                actionLabel="Ver feed"
                onAction={() => {}}
                actionTo="/feed"
              >
                {filteredFeed.map((post: any) => {
                  const coverImage = post.media_urls && post.media_urls[0];
                  return (
                    <Link
                      key={post.id}
                      to="/feed"
                      className="min-w-64 sm:min-w-72 max-w-xs shrink-0 p-4 rounded-lg border border-border/60 bg-card hover:border-foreground/30 hover: transition-colors duration-200 flex flex-col justify-between group space-y-3"
                    >
                      <div className="flex items-center gap-3">
                        <div className="size-8 rounded-full bg-muted/60 overflow-hidden flex items-center justify-center text-muted-foreground shrink-0 border border-border/40">
                          {post.profiles?.avatar_url ? (
                            <img
                              src={post.profiles.avatar_url}
                              alt=""
                              className="size-full object-cover"
                            />
                          ) : (
                            <UserCircle size={18} weight="bold" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-foreground truncate">
                            {post.profiles?.full_name || post.stores?.name || "Membro local"}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            {post.location_name || "Na cidade"}
                          </p>
                        </div>
                      </div>

                      {coverImage && (
                        <div className="relative aspect-video w-full rounded-lg overflow-hidden bg-muted/40">
                          <img
                            src={coverImage}
                            alt=""
                            className="size-full object-cover group-hover:scale-105 transition-transform duration-200"
                            loading="lazy"
                          />
                        </div>
                      )}

                      <p className="text-xs text-muted-foreground line-clamp-3 leading-relaxed">
                        {post.content_text || "Publicação compartilhada no feed da comunidade"}
                      </p>

                      <div className="pt-2 border-t border-border/30 flex items-center justify-between text-xs text-muted-foreground/75 text-muted-foreground font-medium">
                        <span className="flex items-center gap-1">
                          <Clock size={12} />
                          <span>Recente</span>
                        </span>
                        <span className="text-primary font-bold group-hover:underline">Ver no feed</span>
                      </div>
                    </Link>
                  );
                })}
              </HorizontalRail>
            </section>
          )}

          {/* 4. NOTÍCIAS */}
          {(activeCategory === "todos" || activeCategory === "noticias") && filteredNews.length > 0 && (
            <section aria-label="Notícias" className="space-y-2">
              <HorizontalRail
                title="Notícias"
                actionLabel="Ver todas"
                onAction={() => {}}
                actionTo="/noticias"
              >
                {filteredNews.map((article: NewsArticleDTO) => (
                  <div key={article.id} className="min-w-72 sm:min-w-80 max-w-sm shrink-0">
                    <NewsCard article={article} variant="compact" />
                  </div>
                ))}
              </HorizontalRail>
            </section>
          )}

          {/* 5. EMPREGOS */}
          {(activeCategory === "todos" || activeCategory === "empregos") && filteredJobs.length > 0 && (
            <section aria-label="Empregos" className="space-y-2">
              <HorizontalRail
                title="Empregos"
                actionLabel="Ver todas"
                onAction={() => {}}
                actionTo="/empregos"
              >
                {filteredJobs.map((job: JobItemDTO) => {
                  const coverImage = (job as any).cover_image_url || job.company_logo_url;

                  return (
                    <Link
                      key={job.id}
                      to="/empregos/$id"
                      params={{ id: job.id }}
                      className="min-w-72 sm:min-w-80 max-w-xs shrink-0 p-4 rounded-lg border border-border/60 bg-card hover:border-foreground/30 hover: transition-colors duration-200 space-y-3 group flex flex-col justify-between"
                    >
                      <div className="flex items-start gap-3">
                        <div className="size-12 rounded-lg overflow-hidden bg-muted/40 border border-border/60 shrink-0 flex items-center justify-center">
                          {coverImage ? (
                            <img
                              src={coverImage}
                              alt={job.company_name}
                              className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
                              loading="lazy"
                            />
                          ) : (
                            <Briefcase size={20} className="text-muted-foreground/30" />
                          )}
                        </div>
                        <div className="space-y-1 min-w-0 flex-1">
                          <h3 className="font-bold text-sm text-foreground group-hover:text-primary transition-colors line-clamp-1">
                            {job.title}
                          </h3>
                          <p className="text-xs text-muted-foreground font-medium flex items-center gap-1">
                            <Buildings size={13} className="shrink-0" />
                            <span className="truncate">{job.company_name}</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-border/30 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <MapPin size={12} />
                          <span className="truncate max-w-32">{job.location}</span>
                        </span>
                        <span className="font-bold text-foreground">
                          {job.salary_display || "A combinar"}
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </HorizontalRail>
            </section>
          )}

          {/* 6. EVENTOS */}
          {(activeCategory === "todos" || activeCategory === "eventos") && filteredEvents.length > 0 && (
            <section aria-label="Eventos" className="space-y-2">
              <HorizontalRail
                title="Eventos"
                actionLabel="Ver todos"
                onAction={() => {}}
                actionTo="/eventos"
              >
                {filteredEvents.map((ev: any) => {
                  const coverImage = ev.cover_image || ev.image_url || ev.banner_url;

                  return (
                    <Link
                      key={ev.id}
                      to="/evento/$id"
                      params={{ id: ev.id }}
                      className="min-w-72 sm:min-w-80 max-w-xs shrink-0 rounded-lg border border-border/60 bg-card overflow-hidden hover:border-foreground/30 hover: transition-colors duration-200 flex flex-col justify-between group"
                    >
                      <div className="relative aspect-video w-full overflow-hidden bg-muted/40">
                        {coverImage ? (
                          <img
                            src={coverImage}
                            alt={ev.title}
                            className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                            loading="lazy"
                          />
                        ) : (
                          <div className="size-full bg-muted/50 flex items-center justify-center">
                            <Ticket size={28} className="text-muted-foreground/30" />
                          </div>
                        )}
                        <div className="absolute top-2.5 left-2.5">
                          <Badge variant="secondary" className="bg-background/90 text-xs font-bold">
                            {ev.category || "Evento"}
                          </Badge>
                        </div>
                        <div className="absolute bottom-2.5 right-2.5">
                          <span className="bg-foreground/75 text-foreground text-xs font-mono font-bold px-2 py-1 rounded-md">
                            {ev.date_display || "A Confirmar"}
                          </span>
                        </div>
                      </div>

                      <div className="p-4 space-y-2">
                        <h3 className="font-bold text-sm text-foreground group-hover:text-primary transition-colors line-clamp-1">
                          {ev.title}
                        </h3>
                        <p className="text-xs text-muted-foreground line-clamp-1 flex items-center gap-1">
                          <MapPin size={12} className="shrink-0" />
                          <span>{ev.location || "Localidade da região"}</span>
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </HorizontalRail>
            </section>
          )}

          {/* 7. AGENDA CULTURAL COM CARDS PADRONIZADOS E FOTOS */}
          {(activeCategory === "todos" || activeCategory === "agenda") && filteredEvents.length > 0 && (
            <section aria-label="Agenda Cultural" className="space-y-2">
              <HorizontalRail
                title="Agenda"
                badge="Programação cultural"
                actionLabel="Ver agenda"
                onAction={() => {}}
                actionTo="/agenda"
              >
                {filteredEvents.map((ev: any) => {
                  const coverImage = ev.cover_image || ev.image_url || ev.banner_url;

                  return (
                    <Link
                      key={`agenda-${ev.id}`}
                      to="/agenda"
                      className="min-w-72 sm:min-w-80 max-w-xs shrink-0 rounded-lg border border-border/60 bg-card overflow-hidden hover:border-foreground/30 hover: transition-colors duration-200 flex flex-col justify-between group"
                    >
                      <div className="relative aspect-video w-full overflow-hidden bg-muted/40">
                        {coverImage ? (
                          <img
                            src={coverImage}
                            alt={ev.title}
                            className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                            loading="lazy"
                          />
                        ) : (
                          <div className="size-full bg-muted/50 flex items-center justify-center">
                            <CalendarDots size={28} className="text-muted-foreground/30" />
                          </div>
                        )}
                        <div className="absolute top-2.5 left-2.5">
                          <Badge variant="secondary" className="bg-background/90 text-xs font-bold">
                            {ev.category || "Agenda"}
                          </Badge>
                        </div>
                        <div className="absolute bottom-2.5 right-2.5">
                          <span className="bg-foreground/75 text-foreground text-xs font-mono font-bold px-2 py-1 rounded-md">
                            {ev.date_display || "Data confirmada"}
                          </span>
                        </div>
                      </div>

                      <div className="p-4 space-y-2">
                        <h3 className="font-bold text-sm text-foreground group-hover:text-primary transition-colors line-clamp-1">
                          {ev.title}
                        </h3>
                        <p className="text-xs text-muted-foreground line-clamp-1 flex items-center gap-1">
                          <MapPin size={12} className="shrink-0" />
                          <span>{ev.location || "Na cidade"}</span>
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </HorizontalRail>
            </section>
          )}

          {/* 8. BANNER INTERMEDIÁRIO DINÂMICO (CMS / ADMIN MASTER COM CONTROLE ERGONÔMICO) */}
          {((middleBanners.length > 0 && !!middleBanners[0].image_url) || activeCategory === "afiliados") && (
            <section aria-label="Destaque Promocional" className="space-y-3">
              {middleBanners.length > 0 && middleBanners[0].image_url ? (
                <AdTelemetryBeacon
                  storeId={middleBanners[0].store_id || null}
                  className="w-full"
                >
                  <Link
                    to={(middleBanners[0].link_url || "/afiliados") as any}
                    className="group relative block w-full aspect-video sm:aspect-video rounded-lg overflow-hidden bg-card border border-border/60 hover:border-foreground/30 transition-colors duration-200"
                  >
                    {middleBanners[0].media_type === "video" ? (
                      <video
                        src={middleBanners[0].image_url}
                        autoPlay
                        muted
                        loop
                        playsInline
                        className="size-full object-cover group-hover:scale-102 transition-transform duration-200"
                      />
                    ) : (
                      <img
                        src={middleBanners[0].image_url}
                        alt={middleBanners[0].title || "Destaque"}
                        className="size-full object-cover group-hover:scale-102 transition-transform duration-200"
                      />
                    )}
                    <div className="absolute inset-0 bg-neutral-950/60" />
                    <div className="absolute bottom-4 left-4 right-4 text-left">
                      {middleBanners[0].badge_text && (
                        <span className="inline-block px-3 py-1 rounded-md text-xs font-mono font-bold uppercase tracking-wider bg-neutral-900 text-neutral-50 border border-neutral-700 mb-2">
                          {middleBanners[0].badge_text}
                        </span>
                      )}
                      <h3 className="text-base sm:text-lg font-bold text-neutral-50 leading-tight">
                        {middleBanners[0].title}
                      </h3>
                      {middleBanners[0].subtitle && (
                        <p className="text-xs text-neutral-200 line-clamp-1 mt-1">
                          {middleBanners[0].subtitle}
                        </p>
                      )}
                    </div>
                  </Link>
                </AdTelemetryBeacon>
              ) : activeCategory === "afiliados" ? (
                /* Card Editorial de Afiliados exibido exclusivamente na categoria Afiliados */
                <div className="p-5 sm:p-6 rounded-lg border border-border/60 bg-card flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="space-y-1 max-w-xl">
                    <Badge variant="outline" className="text-xs font-mono uppercase tracking-wider font-bold">
                      Afiliados
                    </Badge>
                    <h3 className="text-base sm:text-lg font-bold text-foreground">
                      Programa de Afiliados Waesy
                    </h3>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Indique empresas para a plataforma e receba comissões e benefícios na sua conta.
                    </p>
                  </div>
                  <Button asChild size="sm" className="h-10 px-5 rounded-lg text-xs font-bold shrink-0 cursor-pointer min-h-11 sm:min-h-0">
                    <Link to="/afiliados">
                      <span>Conhecer Afiliados</span>
                      <ArrowRight size={13} className="ml-2" />
                    </Link>
                  </Button>
                </div>
              ) : null}
            </section>
          )}

          {/* 9. SCROLL INFINITO PROCEDURAL (Trilhos Contínuos de Descoberta Vertical) */}
          <ProceduralInfiniteFeed
            initialExcludedStoreIds={filteredPlaces.map((p: any) => p.store_id || p.id).filter(Boolean)}
            initialExcludedProductIds={[]}
          />
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          MODO 2: GRADE EXPANDIDA (GRID DE CARDS UNIFORMES COM FOTOS REAIS)
          ───────────────────────────────────────────────────────────────────────────── */}
      {viewMode === "grid" && (
        <section aria-label="Grade de Anúncios">
          {unifiedItems.length === 0 ? (
            <div className="py-20 text-center space-y-3 bg-card rounded-lg border border-border/60 p-8">
              <Tag className="size-10 text-muted-foreground/40 mx-auto" />
              <h2 className="text-sm font-bold text-foreground">
                Nenhum anúncio encontrado com estes filtros
              </h2>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Tente alterar os termos da busca ou selecionar outra categoria.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
              {unifiedItems.map((item) => (
                <div
                  key={item.id}
                  className="group rounded-lg border border-border/60 bg-card overflow-hidden hover:border-foreground/30 hover: transition-colors duration-200 flex flex-col justify-between"
                >
                  <Link to={item.to as any} className="flex-1 flex flex-col cursor-pointer">
                    <div className="relative aspect-video w-full overflow-hidden bg-muted/40 shrink-0">
                      {item.image ? (
                        <img
                          src={item.image}
                          alt={item.title}
                          className="size-full object-cover group-hover:scale-105 transition-transform duration-200"
                          loading="lazy"
                        />
                      ) : (
                        <div className="size-full bg-muted/40 flex items-center justify-center">
                          <Tag size={28} className="text-muted-foreground/30" />
                        </div>
                      )}
                      <div className="absolute top-2.5 left-2.5">
                        <Badge className="bg-background/95 text-foreground font-mono text-xs uppercase font-bold px-2 py-1 rounded-md border border-border/40">
                          {item.badge}
                        </Badge>
                      </div>
                    </div>

                    <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                      <div className="space-y-1">
                        {item.priceOrDate && (
                          <p className="text-base sm:text-lg font-black text-foreground font-mono truncate">
                            {item.priceOrDate}
                          </p>
                        )}
                        <h3 className="text-sm font-bold text-foreground line-clamp-2 leading-snug group-hover:text-primary transition-colors">
                          {item.title}
                        </h3>
                      </div>

                      {item.location && (
                        <div className="pt-2 border-t border-border/30 flex items-center justify-between text-xs text-muted-foreground">
                          <span className="flex items-center gap-1 truncate">
                            <MapPin size={12} className="shrink-0 text-primary" />
                            <span className="truncate">{item.location}</span>
                          </span>
                        </div>
                      )}
                    </div>
                  </Link>

                  {item.phone && (
                    <div className="p-3 pt-0 flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          trackAndOpenWhatsApp({
                            phone: item.phone || "",
                            message: `Olá! Vi o anúncio "${item.title}" no Waesy.`,
                            storeId: null,
                            entityType: (item.pillar === "marketplace" ? "product" : item.pillar) as any,
                            entityId: item.id,
                            entityTitle: item.title,
                          })
                        }
                        className="inline-flex items-center gap-1 text-xs text-muted-foreground/75 font-bold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <WhatsappLogo size={14} weight="bold" />
                        <span>WhatsApp</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          MODO 3: LISTA COMPACTA (SPLIT COM IMAGEM À ESQUERDA)
          ───────────────────────────────────────────────────────────────────────────── */}
      {viewMode === "list" && (
        <section aria-label="Lista de Anúncios" className="space-y-3">
          {unifiedItems.length === 0 ? (
            <div className="py-20 text-center space-y-3 bg-card rounded-lg border border-border/60 p-8">
              <Tag className="size-10 text-muted-foreground/40 mx-auto" />
              <h2 className="text-sm font-bold text-foreground">
                Nenhum anúncio encontrado com estes filtros
              </h2>
            </div>
          ) : (
            unifiedItems.map((item) => (
              <div
                key={item.id}
                className="group flex flex-col sm:flex-row items-stretch justify-between rounded-lg border border-border/60 bg-card hover:border-foreground/30 hover: transition-colors duration-200 overflow-hidden p-0 w-full"
              >
                <Link
                  to={item.to as any}
                  className="relative w-full sm:w-56 md:w-64 h-44 sm:h-auto min-h-36 overflow-hidden bg-muted/40 shrink-0 cursor-pointer"
                >
                  {item.image ? (
                    <img
                      src={item.image}
                      alt={item.title}
                      className="size-full object-cover group-hover:scale-105 transition-transform duration-200"
                      loading="lazy"
                    />
                  ) : (
                    <div className="size-full bg-muted/40 flex items-center justify-center">
                      <Tag size={28} className="text-muted-foreground/30" />
                    </div>
                  )}
                  <div className="absolute top-2.5 left-2.5">
                    <Badge className="bg-background/95 text-foreground font-mono text-xs uppercase font-bold px-2 py-1 rounded-md border border-border/40">
                      {item.badge}
                    </Badge>
                  </div>
                </Link>

                <div className="flex-1 min-w-0 p-4 sm:p-5 flex flex-col justify-between space-y-2">
                  <Link to={item.to as any} className="space-y-1 block cursor-pointer">
                    {item.priceOrDate && (
                      <p className="text-lg sm:text-xl font-black text-foreground font-mono">
                        {item.priceOrDate}
                      </p>
                    )}
                    <h3 className="font-bold text-sm sm:text-base text-foreground leading-snug line-clamp-2 group-hover:text-primary transition-colors">
                      {item.title}
                    </h3>
                  </Link>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/30">
                    <span className="flex items-center gap-1 text-xs text-muted-foreground truncate">
                      <MapPin size={12} className="shrink-0 text-primary" />
                      <span className="truncate">{item.location || "Na sua região"}</span>
                    </span>

                    <div className="flex items-center gap-2">
                      {item.phone && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            trackAndOpenWhatsApp({
                              phone: item.phone || "",
                              message: `Olá! Vi o anúncio "${item.title}" no Waesy.`,
                              storeId: null,
                              entityType: (item.pillar === "marketplace" ? "product" : item.pillar) as any,
                              entityId: item.id,
                              entityTitle: item.title,
                            })
                          }
                          className="h-10 sm:h-8 px-3 rounded-lg text-xs gap-2 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/10 cursor-pointer min-h-11 sm:min-h-0"
                        >
                          <WhatsappLogo size={15} weight="bold" />
                          <span>WhatsApp</span>
                        </Button>
                      )}

                      <Button
                        asChild
                        size="sm"
                        className="h-10 sm:h-8 px-4 rounded-lg text-xs font-bold transition-colors duration-200 cursor-pointer min-h-11 sm:min-h-0"
                      >
                        <Link to={item.to as any}>
                          <span>Ver</span>
                          <ArrowRight size={14} className="ml-1" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </section>
      )}

      {/* ── 5. BANNER DE RODAPÉ DINÂMICO (CMS COM FALLBACK CLEAN APPLE HIG) ── */}
      <section aria-label="Portal de Negócios" className="space-y-3">
        {footerBanners.length > 0 && footerBanners[0].image_url ? (
          <AdTelemetryBeacon
            storeId={footerBanners[0].store_id || null}
            className="w-full"
          >
            <Link
              to={(footerBanners[0].link_url || "/criar-negocio") as any}
              className="group relative block w-full aspect-video sm:aspect-video rounded-lg overflow-hidden bg-card border border-border/60 hover:border-foreground/30 transition-colors duration-200"
            >
              {footerBanners[0].media_type === "video" ? (
                <video
                  src={footerBanners[0].image_url}
                  autoPlay
                  muted
                  loop
                  playsInline
                  className="size-full object-cover group-hover:scale-102 transition-transform duration-200"
                />
              ) : (
                <img
                  src={footerBanners[0].image_url}
                  alt={footerBanners[0].title || "Divulgue sua empresa"}
                  className="size-full object-cover group-hover:scale-102 transition-transform duration-200"
                />
              )}
              <div className="absolute inset-0 bg-neutral-950/60" />
              <div className="absolute bottom-5 left-5 right-5 text-left">
                {footerBanners[0].badge_text && (
                  <span className="inline-block px-3 py-1 rounded-md text-xs font-mono font-bold uppercase tracking-wider bg-neutral-900 text-neutral-50 border border-neutral-700 mb-2">
                    {footerBanners[0].badge_text}
                  </span>
                )}
                <h3 className="text-lg sm:text-xl font-bold text-neutral-50 leading-tight">
                  {footerBanners[0].title}
                </h3>
                {footerBanners[0].subtitle && (
                  <p className="text-xs sm:text-sm text-neutral-200 line-clamp-1 mt-1">
                    {footerBanners[0].subtitle}
                  </p>
                )}
              </div>
            </Link>
          </AdTelemetryBeacon>
        ) : (
          <div className="p-6 sm:p-8 rounded-lg border border-border/60 bg-card space-y-4">
            <div className="max-w-xl space-y-1">
              <Badge variant="outline" className="text-xs font-mono uppercase tracking-wider font-bold">
                Empresas e Negócios
              </Badge>
              <h2 className="text-lg sm:text-xl font-black tracking-tight text-foreground">
                Divulgue seu negócio no <PlacesHighlightBadge className="text-lg sm:text-xl" />
              </h2>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Cadastre o perfil da sua empresa com endereço, fotos e WhatsApp para ser encontrado por clientes da sua cidade.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button asChild className="h-10 px-5 rounded-lg font-bold text-xs cursor-pointer min-h-11 sm:min-h-0">
                <Link to="/criar-negocio">
                  <Storefront size={15} weight="bold" className="mr-2" />
                  Cadastrar Empresa
                </Link>
              </Button>
              <Button asChild variant="outline" className="h-10 px-5 rounded-lg font-bold text-xs border-border/80 hover:bg-muted/60 cursor-pointer min-h-11 sm:min-h-0">
                <Link to="/portal-completo">
                  Conhecer o Sistema Pro
                </Link>
              </Button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
