/**
 * native-section-views.tsx — Renderizador 100% Nativo de Seções Avançadas do App Próprio.
 * Zero acoplamento com OmniEditor / OmniPageRenderer.
 * Consome estritamente tokens semânticos, grade 4px, touch targets >= 44px e zero hex hardcoded.
 */

import React, { useState } from "react";
import {
  ArrowRight,
  CalendarDots,
  CaretDown,
  ChatCircleDots,
  Clock,
  Compass,
  MagnifyingGlass,
  MapPin,
  ShieldCheck,
  Sparkle,
  Star,
  Ticket,
  UserCircle,
  WhatsappLogo,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { sanitizeBrandedAppHref, isVideoMediaUrl } from "@/lib/branded-app-links";
import { cn } from "@/lib/utils";
import type {
  BrandedAppCustomCard,
  BrandedAppRuntimeBundleDTO,
  BrandedAppSectionDTO,
  BrandedAppSectionStyleConfig,
} from "@/types/branded-app";

export interface NativeAppSectionViewProps {
  section: BrandedAppSectionDTO;
  bundle: BrandedAppRuntimeBundleDTO;
  onOpenQuote?: (destination?: string, prefill?: any) => void;
  onNavigateTab?: (tabId: string) => void;
  onOpenDirectChat?: () => void;
  onBookService?: (service: any) => void;
}

function getSectionSurfaceClasses(style?: BrandedAppSectionStyleConfig): string {
  const radius =
    style?.radius === "none"
      ? "rounded-none"
      : style?.radius === "md"
        ? "rounded-lg"
        : style?.radius === "2xl"
          ? "rounded-2xl"
          : "rounded-xl";

  const surface =
    style?.surface === "flat"
      ? "bg-muted/40 border-transparent"
      : style?.surface === "elevated"
        ? "bg-card border-border"
        : "bg-card border-border/80";

  const spacing =
    style?.spacing === "compact"
      ? "p-3"
      : style?.spacing === "spacious"
        ? "p-6"
        : "p-4 sm:p-5";

  return cn("border", radius, surface, spacing);
}

function getAspectClass(ratio?: BrandedAppSectionStyleConfig["aspectRatio"]): string {
  switch (ratio) {
    case "16:9":
      return "aspect-video";
    case "1:1":
      return "aspect-square";
    case "4:5":
      return "aspect-4/5";
    case "4:3":
    default:
      return "aspect-4/3";
  }
}

export function renderNativeAppSectionView({
  section,
  bundle,
  onOpenQuote,
  onNavigateTab,
  onOpenDirectChat,
  onBookService,
}: NativeAppSectionViewProps): React.ReactNode | null {
  const type = section.section_type;
  const cfg = section.config || {};
  const style = cfg.style as BrandedAppSectionStyleConfig | undefined;
  const cards: BrandedAppCustomCard[] = Array.isArray(cfg.cards) ? cfg.cards : [];
  const safeCtaUrl = sanitizeBrandedAppHref(cfg.ctaUrl, {
    storeSlug: bundle.store.slug,
    allowHttp: true,
  });
  const mediaUrl = String(cfg.coverUrl || cfg.imageUrl || cfg.videoUrl || "").trim();
  const surfaceBox = getSectionSurfaceClasses(style);
  const aspectCls = getAspectClass(style?.aspectRatio);
  const showHeader = style?.showHeader !== false;

  const triggerDefaultAction = () => {
    if (safeCtaUrl && typeof window !== "undefined") {
      window.open(safeCtaUrl, "_blank", "noopener,noreferrer");
      return;
    }
    if (
      type === "tourism_quote_hero" ||
      type === "travel_package_hero" ||
      type === "travel_itinerary_timeline" ||
      type === "travel_hotel_slider"
    ) {
      onOpenQuote?.(section.title || bundle.store.name);
      return;
    }
    if (type === "customer_travel_portal") {
      const portal = bundle.appConfig.navigation_tabs.find((t) => t.kind === "client_portal");
      if (portal) onNavigateTab?.(portal.id);
      return;
    }
    if (type === "booking_calendar" && bundle.services?.[0]) {
      onBookService?.(bundle.services[0]);
      return;
    }
    if (type === "contact_form" || type === "table_booking_card" || type === "newsletter_capture") {
      onOpenDirectChat?.();
      return;
    }
    const catalogTab = bundle.appConfig.navigation_tabs.find((t) => t.kind === "catalog");
    if (catalogTab) onNavigateTab?.(catalogTab.id);
  };

  // ── 1. ANNOUNCEMENT BAR ──
  if (type === "announcement_bar") {
    return (
      <section
        aria-label={section.title || "Aviso"}
        className={cn(
          "rounded-xl border border-primary/20 bg-primary/10 px-4 py-3 flex items-center justify-between gap-3",
        )}
      >
        <div className="min-w-0 space-y-1">
          {section.title && (
            <p className="text-xs font-extrabold text-foreground truncate">{section.title}</p>
          )}
          {cfg.subtitle && (
            <p className="text-xs text-muted-foreground line-clamp-2">{cfg.subtitle}</p>
          )}
        </div>
        {cfg.ctaLabel && (
          <Button
            type="button"
            variant="default"
            onClick={triggerDefaultAction}
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {cfg.ctaLabel}
          </Button>
        )}
      </section>
    );
  }

  // ── 2. SEARCH EXPLORE BAR ──
  if (type === "search_explore_bar") {
    return (
      <section aria-label={section.title || "Buscar no app"} className="space-y-2">
        <button
          type="button"
          onClick={() => {
            const cat = bundle.appConfig.navigation_tabs.find((t) => t.kind === "catalog");
            if (cat) onNavigateTab?.(cat.id);
          }}
          className="w-full h-11 min-h-11 px-4 rounded-xl border border-border bg-card flex items-center gap-3 text-left text-xs text-muted-foreground hover:border-primary/40 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <MagnifyingGlass className="size-4 text-muted-foreground shrink-0" />
          <span className="truncate">
            {cfg.subtitle || `Buscar em ${bundle.appConfig.app_name || bundle.store.name}...`}
          </span>
        </button>
      </section>
    );
  }

  // ── 3. HEROS EDITORIAIS (hero_carousel, split_banner, flash_sale_hero, metamorphic_banner, landing_hero_immersive, tourism_quote_hero, travel_package_hero, chef_special_banner, countdown_timer) ──
  if (
    type === "hero_carousel" ||
    type === "split_banner" ||
    type === "flash_sale_hero" ||
    type === "metamorphic_banner" ||
    type === "landing_hero_immersive" ||
    type === "tourism_quote_hero" ||
    type === "travel_package_hero" ||
    type === "chef_special_banner" ||
    type === "countdown_timer"
  ) {
    const heroCards =
      cards.length > 0
        ? cards
        : [
            {
              id: `${section.id}-hero`,
              title: section.title || bundle.appConfig.app_name || bundle.store.name,
              subtitle: cfg.subtitle || bundle.store.description || "",
              tag: cfg.badge || null,
              imageUrl: mediaUrl || null,
            },
          ];

    return (
      <section aria-label={section.title || "Destaque"} className="space-y-3">
        <div
          className={cn(
            heroCards.length > 1
              ? "grid grid-cols-1 lg:grid-cols-2 gap-3"
              : "grid grid-cols-1",
          )}
        >
          {heroCards.map((card, idx) => {
            const cardMedia = card.imageUrl || (idx === 0 ? mediaUrl : "");
            return (
              <div
                key={card.id || idx}
                className={cn(
                  surfaceBox,
                  "overflow-hidden flex flex-col justify-between gap-4",
                  heroCards.length > 1 && "min-w-72 sm:min-w-96 snap-start shrink-0",
                )}
              >
                {cardMedia && (
                  <div className={cn("w-full overflow-hidden rounded-xl bg-muted", aspectCls)}>
                    {isVideoMediaUrl(cardMedia) ? (
                      <video
                        src={cardMedia}
                        muted
                        loop
                        playsInline
                        autoPlay
                        className="size-full object-cover"
                      />
                    ) : (
                      <img
                        src={cardMedia}
                        alt={card.title || section.title || "Destaque"}
                        loading="lazy"
                        className="size-full object-cover"
                      />
                    )}
                  </div>
                )}
                <div className="space-y-2">
                  {card.tag && (
                    <Badge variant="secondary" className="text-xs font-bold">
                      {card.tag}
                    </Badge>
                  )}
                  <h2 className="text-lg sm:text-xl font-extrabold text-foreground tracking-tight break-words">
                    {card.title || section.title}
                  </h2>
                  {card.subtitle && (
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed whitespace-pre-line break-words">
                      {card.subtitle}
                    </p>
                  )}
                </div>
                {cfg.ctaLabel && (
                  <div>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={triggerDefaultAction}
                      className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span>{cfg.ctaLabel}</span>
                      <ArrowRight className="size-4" />
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  // ── 4. VIDEO SECTION ──
  if (type === "video_section") {
    return (
      <section aria-label={section.title || "Vídeo"} className={cn(surfaceBox, "space-y-3")}>
        {showHeader && section.title && (
          <h2 className="text-base font-extrabold text-foreground tracking-tight">
            {section.title}
          </h2>
        )}
        {mediaUrl && isVideoMediaUrl(mediaUrl) ? (
          <div className="aspect-video w-full rounded-xl overflow-hidden bg-muted">
            <video src={mediaUrl} controls playsInline className="size-full object-cover" />
          </div>
        ) : mediaUrl ? (
          <div className="aspect-video w-full rounded-xl overflow-hidden bg-muted">
            <img src={mediaUrl} alt={section.title || "Capa"} className="size-full object-cover" />
          </div>
        ) : (
          <div className="aspect-video w-full rounded-xl bg-muted/60 flex flex-col items-center justify-center p-4 text-center gap-2">
            <Sparkle className="size-6 text-primary" />
            <p className="text-xs text-muted-foreground">
              {cfg.subtitle || "Envie um vídeo MP4/WebM no inspetor lateral para exibir aqui."}
            </p>
          </div>
        )}
      </section>
    );
  }

  // ── 5. DOCK DE ATALHOS / CATEGORIAS / PÍLULAS (buttons_dock, category_icon_grid, subcategory_pills) ──
  if (type === "buttons_dock" || type === "category_icon_grid" || type === "subcategory_pills") {
    const items: Array<{ id: string; title: string; imageUrl?: string | null; linkUrl?: string | null }> =
      cards.length > 0
        ? cards.map((c, i) => ({
            id: c.id || `dock-${i}`,
            title: c.title,
            imageUrl: c.imageUrl,
            linkUrl: c.linkUrl,
          }))
        : (bundle.categories || []).slice(0, section.items_limit || 12).map((cat) => ({
            id: cat.id,
            title: cat.name,
            imageUrl: cat.image_url || null,
          }));

    if (items.length === 0) return null;

    if (type === "subcategory_pills") {
      return (
        <section aria-label={section.title || "Subcategorias"} className="space-y-2">
          {showHeader && section.title && (
            <h2 className="text-sm font-extrabold text-foreground">{section.title}</h2>
          )}
          <div className="flex items-center gap-2 flex-wrap">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={triggerDefaultAction}
                className="h-11 min-h-11 px-4 rounded-full border border-border bg-card text-xs font-semibold text-foreground hover:border-primary/40 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {item.title}
              </button>
            ))}
          </div>
        </section>
      );
    }

    const isGrid = section.layout_mode === "grid";
    return (
      <section aria-label={section.title || "Atalhos"} className="space-y-3">
        {showHeader && section.title && (
          <h2 className="text-base font-extrabold text-foreground tracking-tight">
            {section.title}
          </h2>
        )}
        <div
          className={cn(
            isGrid
              ? "grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3"
              : "flex items-stretch gap-3 flex-wrap",
          )}
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={triggerDefaultAction}
              className={cn(
                "min-h-11 rounded-xl border border-border bg-card p-3 flex flex-col items-center justify-center gap-2 text-center hover:border-primary/40 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                !isGrid && "min-w-24 snap-start shrink-0",
              )}
            >
              {item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  className="size-10 rounded-lg object-cover shrink-0"
                />
              ) : (
                <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <Compass className="size-5" />
                </div>
              )}
              <span className="text-xs font-semibold text-foreground line-clamp-2">
                {item.title}
              </span>
            </button>
          ))}
        </div>
      </section>
    );
  }

  // ── 6. BENTO / MOSAICO / CARDS EDITORIAIS & SERVIÇOS (bento_tetris_grid, mosaic_banners, tourism_services_grid, service_pricing_table, specialist_team_grid, gallery_grid, testimonial_carousel, trust_badges, property_features_grid, size_guide_table, hotpages, shop_the_look_hotspots, before_after_slider) ──
  if (
    type === "bento_tetris_grid" ||
    type === "mosaic_banners" ||
    type === "tourism_services_grid" ||
    type === "service_pricing_table" ||
    type === "specialist_team_grid" ||
    type === "gallery_grid" ||
    type === "testimonial_carousel" ||
    type === "trust_badges" ||
    type === "property_features_grid" ||
    type === "size_guide_table" ||
    type === "hotpages" ||
    type === "shop_the_look_hotspots" ||
    type === "before_after_slider"
  ) {
    const isCarousel = section.layout_mode === "carousel";
    const isBento = section.layout_mode === "bento" || type === "bento_tetris_grid";
    const displayCards =
      cards.length > 0
        ? cards
        : [
            {
              id: `${section.id}-item-1`,
              title: section.title || "Destaque",
              subtitle: cfg.subtitle || "Personalize este bloco no inspetor lateral.",
              tag: cfg.badge || null,
              imageUrl: mediaUrl || null,
            },
          ];

    return (
      <section aria-label={section.title || "Seção"} className="space-y-3">
        {showHeader && (section.title || cfg.subtitle) && (
          <div className="space-y-1">
            {section.title && (
              <h2 className="text-base sm:text-lg font-extrabold text-foreground tracking-tight">
                {section.title}
              </h2>
            )}
            {cfg.subtitle && (
              <p className="text-xs text-muted-foreground">{cfg.subtitle}</p>
            )}
          </div>
        )}
        <div
          className={cn(
            isCarousel
              ? "grid grid-cols-1 lg:grid-cols-2 gap-3"
              : isBento
                ? "grid grid-cols-1 sm:grid-cols-2 grid-flow-dense gap-3"
                : "grid grid-cols-1 sm:grid-cols-2 gap-3",
          )}
        >
          {displayCards.map((card, idx) => (
            <div
              key={card.id || idx}
              className={cn(
                surfaceBox,
                "flex flex-col justify-between gap-3",
                isCarousel && "min-w-64 sm:min-w-72 snap-start shrink-0",
                isBento && idx === 0 && displayCards.length >= 3 && "sm:col-span-2",
              )}
            >
              {card.imageUrl && (
                <div className={cn("w-full rounded-xl overflow-hidden bg-muted", aspectCls)}>
                  <img
                    src={card.imageUrl}
                    alt={card.title}
                    loading="lazy"
                    className="size-full object-cover"
                  />
                </div>
              )}
              <div className="space-y-1">
                {card.tag && (
                  <Badge variant="outline" className="text-xs font-semibold">
                    {card.tag}
                  </Badge>
                )}
                <h3 className="text-sm font-bold text-foreground break-words">{card.title}</h3>
                {card.subtitle && (
                  <p className="text-xs text-muted-foreground leading-relaxed break-words">
                    {card.subtitle}
                  </p>
                )}
              </div>
              {cfg.ctaLabel && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={triggerDefaultAction}
                  className="h-11 min-h-11 w-full rounded-xl text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {cfg.ctaLabel}
                </Button>
              )}
            </div>
          ))}
        </div>
      </section>
    );
  }

  // ── 7. TIMELINE DE ROTEIRO (travel_itinerary_timeline) ──
  if (type === "travel_itinerary_timeline") {
    return (
      <section aria-label={section.title || "Roteiro"} className={cn(surfaceBox, "space-y-4")}>
        {showHeader && section.title && (
          <h2 className="text-base font-extrabold text-foreground">{section.title}</h2>
        )}
        <ol className="space-y-3 border-l-2 border-primary/30 pl-4">
          {cards.map((step, idx) => (
            <li key={step.id || idx} className="space-y-1">
              {step.tag && (
                <span className="text-xs font-bold text-primary">{step.tag}</span>
              )}
              <h3 className="text-sm font-bold text-foreground">{step.title}</h3>
              {step.subtitle && (
                <p className="text-xs text-muted-foreground">{step.subtitle}</p>
              )}
            </li>
          ))}
        </ol>
        {cfg.ctaLabel && (
          <Button
            type="button"
            variant="secondary"
            onClick={triggerDefaultAction}
            className="h-11 min-h-11 w-full sm:w-auto px-4 rounded-xl text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {cfg.ctaLabel}
          </Button>
        )}
      </section>
    );
  }

  // ── 8. FAQ ACCORDION ──
  if (type === "faq_accordion") {
    return <NativeFaqSection section={section} cards={cards} surfaceBox={surfaceBox} />;
  }

  // ── 9. PORTAL / AGENDAMENTO / COMANDA / RESERVA / CONTATO / MAPA / REPUTAÇÃO ──
  if (
    type === "customer_travel_portal" ||
    type === "booking_calendar" ||
    type === "table_order_comanda" ||
    type === "table_booking_card" ||
    type === "restaurant_hours_delivery" ||
    type === "contact_form" ||
    type === "newsletter_capture" ||
    type === "location_map_card" ||
    type === "reputation_score_header"
  ) {
    const icon =
      type === "booking_calendar" ? (
        <CalendarDots className="size-5 text-primary shrink-0" />
      ) : type === "location_map_card" ? (
        <MapPin className="size-5 text-primary shrink-0" />
      ) : type === "reputation_score_header" ? (
        <ShieldCheck className="size-5 text-primary shrink-0" weight="fill" />
      ) : type === "restaurant_hours_delivery" ? (
        <Clock className="size-5 text-primary shrink-0" />
      ) : type === "customer_travel_portal" ? (
        <Ticket className="size-5 text-primary shrink-0" />
      ) : type === "contact_form" ? (
        <WhatsappLogo className="size-5 text-primary shrink-0" />
      ) : (
        <ChatCircleDots className="size-5 text-primary shrink-0" />
      );

    const addressLine = [bundle.store.address, bundle.store.city, bundle.store.state]
      .filter(Boolean)
      .join(" · ");

    return (
      <section
        aria-label={section.title || "Bloco interativo"}
        className={cn(
          surfaceBox,
          "flex flex-col sm:flex-row sm:items-center justify-between gap-4",
        )}
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="size-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
            {icon}
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="text-sm sm:text-base font-extrabold text-foreground break-words">
              {section.title || bundle.store.name}
            </h2>
            <p className="text-xs text-muted-foreground leading-relaxed break-words">
              {cfg.subtitle ||
                (type === "location_map_card"
                  ? addressLine || "Consulte o endereço oficial na aba Empresa."
                  : type === "reputation_score_header"
                    ? `${bundle.store.name} — canal oficial verificado no aplicativo.`
                    : "Atendimento oficial diretamente pelo aplicativo.")}
            </p>
          </div>
        </div>
        {cfg.ctaLabel && (
          <Button
            type="button"
            variant="secondary"
            onClick={triggerDefaultAction}
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {cfg.ctaLabel}
          </Button>
        )}
      </section>
    );
  }

  // ── 10. STORIES RING / SOCIAL STREAM / COMMUNITY FEED ──
  if (type === "stories_ring") {
    const stories = bundle.stories || [];
    if (stories.length === 0) return null;
    return (
      <section aria-label={section.title || "Stories"} className="space-y-2">
        <div className="flex items-center gap-3 flex-wrap">
          {stories.slice(0, 12).map((st: any, idx: number) => (
            <div
              key={st.id || idx}
              className="flex flex-col items-center gap-1 shrink-0 w-18"
            >
              <div className="size-14 rounded-full border-2 border-primary p-1 overflow-hidden bg-muted">
                {st.media_url ? (
                  <img
                    src={st.media_url}
                    alt={st.caption || bundle.store.name}
                    className="size-full rounded-full object-cover"
                  />
                ) : (
                  <div className="size-full rounded-full bg-primary/10 flex items-center justify-center text-primary">
                    <UserCircle className="size-6" />
                  </div>
                )}
              </div>
              <span className="text-xs text-muted-foreground truncate w-full text-center">
                {st.caption || "Story"}
              </span>
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (type === "social_stream" || type === "community_feed") {
    const posts = (bundle.posts || []).slice(0, section.items_limit || 6);
    if (posts.length === 0) return null;
    return (
      <section aria-label={section.title || "Publicações"} className="space-y-3">
        {showHeader && section.title && (
          <h2 className="text-base font-extrabold text-foreground">{section.title}</h2>
        )}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {posts.map((post: any) => {
            const postMedia = post.media_url || post.image_url || null;
            return (
              <article key={post.id} className={cn(surfaceBox, "space-y-3")}>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-foreground">{bundle.store.name}</span>
                  {bundle.store.is_verified && (
                    <ShieldCheck className="size-3.5 text-primary" weight="fill" />
                  )}
                </div>
                {post.content && (
                  <p className="text-xs text-foreground leading-relaxed whitespace-pre-line break-words">
                    {post.content}
                  </p>
                )}
                {postMedia && (
                  <div className="aspect-4/3 w-full rounded-xl overflow-hidden bg-muted">
                    {isVideoMediaUrl(postMedia) ? (
                      <video src={postMedia} controls playsInline className="size-full object-cover" />
                    ) : (
                      <img src={postMedia} alt="Publicação" className="size-full object-cover" />
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>
    );
  }

  // ── 11. VITRINE DE HOSPEDAGENS (travel_hotel_slider) ──
  if (type === "travel_hotel_slider") {
    return (
      <section aria-label={section.title || "Hospedagens"} className={cn(surfaceBox, "space-y-3")}>
        <div className="flex items-center justify-between gap-2">
          <div className="space-y-1">
            <h2 className="text-base font-extrabold text-foreground">{section.title}</h2>
            {cfg.subtitle && <p className="text-xs text-muted-foreground">{cfg.subtitle}</p>}
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={triggerDefaultAction}
            className="h-11 min-h-11 px-3 rounded-xl text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {cfg.ctaLabel || "Cotar"}
          </Button>
        </div>
      </section>
    );
  }

  return null;
}

function NativeFaqSection({
  section,
  cards,
  surfaceBox,
}: {
  section: BrandedAppSectionDTO;
  cards: BrandedAppCustomCard[];
  surfaceBox: string;
}) {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const faqItems =
    cards.length > 0
      ? cards
      : [
          {
            id: "faq-default",
            title: "Como posso falar com o atendimento?",
            subtitle: "Use a aba Empresa ou o botão de atendimento direto no aplicativo.",
          },
        ];

  return (
    <section aria-label={section.title || "Perguntas Frequentes"} className={cn(surfaceBox, "space-y-3")}>
      {section.title && (
        <h2 className="text-base font-extrabold text-foreground">{section.title}</h2>
      )}
      <div className="divide-y divide-border/60">
        {faqItems.map((item, idx) => {
          const isOpen = openIdx === idx;
          return (
            <div key={item.id || idx} className="py-2">
              <button
                type="button"
                onClick={() => setOpenIdx(isOpen ? null : idx)}
                className="w-full min-h-11 flex items-center justify-between gap-3 text-left text-xs font-bold text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg px-1"
              >
                <span>{item.title}</span>
                <CaretDown
                  className={cn(
                    "size-4 text-muted-foreground shrink-0 transition-transform",
                    isOpen && "rotate-180",
                  )}
                />
              </button>
              {isOpen && item.subtitle && (
                <p className="px-1 pt-1 pb-2 text-xs text-muted-foreground leading-relaxed whitespace-pre-line">
                  {item.subtitle}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
