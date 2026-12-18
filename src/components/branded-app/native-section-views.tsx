/**
 * native-section-views.tsx — Dispatcher 100% Nativo de Seções do App Próprio.
 * Delega para renderizadores dedicados por família (`native-hero-views`, `native-showcase-views`,
 * `native-interactive-views`) eliminando qualquer colapso genérico.
 * Zero acoplamento com OmniEditor / OmniPageRenderer. Zero hex hardcoded.
 */

import React, { useState } from "react";
import {
  CaretDown,
  Compass,
  MagnifyingGlass,
  PlayCircle,
  ShieldCheck,
  UserCircle,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { sanitizeBrandedAppHref, isVideoMediaUrl } from "@/lib/branded-app-links";
import { renderNativeHeroView } from "@/components/branded-app/renderers/native-hero-views";
import { renderNativeShowcaseView } from "@/components/branded-app/renderers/native-showcase-views";
import { renderNativeInteractiveView } from "@/components/branded-app/renderers/native-interactive-views";
import {
  AppServiceDock,
  ServiceTileView,
} from "@/features/branded-app/runtime/primitives/AppPrimitives";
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
        data-native-widget="announcement_bar"
        className="rounded-xl border border-primary/25 bg-primary/10 px-4 py-3 flex items-center justify-between gap-3"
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
      <section aria-label={section.title || "Buscar no app"} data-native-widget="search_explore_bar" className="space-y-2">
        <button
          type="button"
          onClick={() => {
            const cat = bundle.appConfig.navigation_tabs.find((t) => t.kind === "catalog");
            if (cat) onNavigateTab?.(cat.id);
          }}
          data-app-surface="card"
          className="w-full h-11 min-h-11 px-4 rounded-xl border border-border bg-card flex items-center gap-3 text-left text-xs text-muted-foreground hover:border-primary/40 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <MagnifyingGlass className="size-4 text-primary shrink-0" weight="bold" />
          <span className="truncate">
            {cfg.subtitle || `Buscar em ${bundle.appConfig.app_name || bundle.store.name}...`}
          </span>
        </button>
      </section>
    );
  }

  // ── 3. HEROS EDITORIAIS DISTINTOS ──
  const heroView = renderNativeHeroView({
    section,
    bundle,
    surfaceBox,
    aspectCls,
    mediaUrl,
    cards,
    onTriggerDefault: triggerDefaultAction,
    onOpenQuote,
    onNavigateTab,
  });
  if (heroView !== null) return heroView;

  // ── 4. VIDEO SECTION ──
  if (type === "video_section") {
    return (
      <section
        aria-label={section.title || "Vídeo"}
        data-native-widget="video_section"
        data-app-surface="card"
        className={cn(surfaceBox, "space-y-3")}
      >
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
            <PlayCircle className="size-8 text-primary" weight="duotone" />
            <p className="text-xs text-muted-foreground">
              {cfg.subtitle || "Envie um vídeo MP4/WebM no inspetor lateral para exibir aqui."}
            </p>
          </div>
        )}
      </section>
    );
  }

  // ── 5. DOCK DE ATALHOS / CATEGORIAS / PÍLULAS (Noor Dock / iFood 4x2 / Pills) ──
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
        <section aria-label={section.title || "Subcategorias"} data-native-widget="subcategory_pills" className="space-y-2">
          {showHeader && section.title && (
            <h2 className="text-sm font-extrabold text-foreground">{section.title}</h2>
          )}
          <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar pb-1">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={triggerDefaultAction}
                data-app-surface="card"
                className="h-11 min-h-11 px-4 rounded-full border border-border bg-card text-xs font-semibold text-foreground hover:border-primary/50 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {item.title}
              </button>
            ))}
          </div>
        </section>
      );
    }

    const dockLayout = section.layout_mode === "grid" || type === "category_icon_grid" ? "grid" : "rail";
    return (
      <section aria-label={section.title || "Atalhos"} data-native-widget={type} className="space-y-3">
        {showHeader && section.title && (
          <h2 className="text-base font-extrabold text-foreground tracking-tight">
            {section.title}
          </h2>
        )}
        <AppServiceDock layout={dockLayout} columnsMobile={2} columnsDesktop={4}>
          {items.map((item, idx) => {
            const rawCard = cards[idx];
            const rawFit = rawCard?.imageFit;
            const rawSurface = rawCard?.surfaceStyle;
            const rawPresentation = rawCard?.presentation;
            const rawOrientation = rawCard?.orientation;
            const rawImageSize = rawCard?.imageSize;
            const presentation =
              rawPresentation === "text_only" ||
              rawPresentation === "icon_text" ||
              rawPresentation === "image_text" ||
              rawPresentation === "image_only" ||
              rawPresentation === "thumbnail_card" ||
              rawPresentation === "background_overlay"
                ? rawPresentation
                : item.imageUrl
                  ? "image_text"
                  : "icon_text";
            const orientation =
              rawOrientation === "bottom" ||
              rawOrientation === "left" ||
              rawOrientation === "right"
                ? rawOrientation
                : "top";
            const imageSize =
              rawImageSize === "sm" ||
              rawImageSize === "lg" ||
              rawImageSize === "full"
                ? rawImageSize
                : "md";
            return (
              <ServiceTileView
                key={item.id}
                nodeId={item.id}
                assets={{}}
                props={{
                  label: item.title,
                  subtitle: rawCard?.subtitle || undefined,
                  badgeText: rawCard?.tag || undefined,
                  presentation,
                  iconName: rawCard?.icon || "Compass",
                  imageUrl: item.imageUrl || null,
                  imageFit: rawFit === "cover" ? "cover" : "contain",
                  imageSize,
                  aspectRatio: "1/1",
                  orientation,
                  surfaceStyle:
                    rawSurface === "soft_pill" ||
                    rawSurface === "outlined" ||
                    rawSurface === "filled" ||
                    rawSurface === "flat"
                      ? rawSurface
                      : "squircle",
                  disabled: false,
                  action: { type: "none" },
                }}
                onAction={() => {
                  if (item.linkUrl) {
                    const trimmed = item.linkUrl.trim();
                    if (trimmed.startsWith("#") && onNavigateTab) {
                      const targetId = trimmed.slice(1);
                      const tabMatch = bundle.appConfig.navigation_tabs.find(
                        (t) => t.id === targetId || t.kind === targetId,
                      );
                      if (tabMatch) {
                        onNavigateTab(tabMatch.id);
                        return;
                      }
                    }
                    const safeHref = sanitizeBrandedAppHref(trimmed, {
                      storeSlug: bundle.store.slug,
                      allowHttp: true,
                    });
                    if (safeHref && /^https?:\/\//i.test(safeHref)) {
                      window.open(safeHref, "_blank", "noopener,noreferrer");
                      return;
                    }
                  }
                  triggerDefaultAction();
                }}
              />
            );
          })}
        </AppServiceDock>
      </section>
    );
  }

  // ── 6. SHOWCASES, BENTO, PREÇOS, EQUIPE, DEPOIMENTOS, ANTES/DEPOIS, HOTSPOTS, MEDIDAS, GALERIA ──
  const showcaseView = renderNativeShowcaseView({
    section,
    bundle,
    surfaceBox,
    aspectCls,
    mediaUrl,
    cards,
    showHeader,
    onTriggerDefault: triggerDefaultAction,
    onOpenQuote,
    onBookService,
  });
  if (showcaseView !== null) return showcaseView;

  // ── 7. TIMELINE DE ROTEIRO (travel_itinerary_timeline) ──
  if (type === "travel_itinerary_timeline") {
    const timelineSteps =
      cards.length > 0
        ? cards
        : [
            { id: "it-1", tag: "Passo 1", title: "Escolha seu destino e datas", subtitle: "Conte o estilo da viagem pelo app ou WhatsApp." },
            { id: "it-2", tag: "Passo 2", title: "Curadoria personalizada", subtitle: "Montamos voos, hospedagens e roteiros sob medida." },
            { id: "it-3", tag: "Passo 3", title: "Embarque tranquilo", subtitle: "Receba seus vouchers e checklist na Minha Área." },
          ];

    return (
      <section
        aria-label={section.title || "Roteiro"}
        data-native-widget="travel_itinerary_timeline"
        data-app-surface="card"
        className={cn(surfaceBox, "space-y-4")}
      >
        {showHeader && section.title && (
          <h2 className="text-base font-extrabold text-foreground">{section.title}</h2>
        )}
        <ol className="space-y-4 border-l-2 border-primary/40 pl-4">
          {timelineSteps.map((step, idx) => (
            <li key={step.id || idx} className="relative space-y-1">
              <span
                aria-hidden="true"
                className="absolute -left-5.5 top-1 size-3 rounded-full bg-primary border-2 border-card"
              />
              {step.tag && (
                <span className="text-2xs font-extrabold uppercase tracking-wider text-primary block">
                  {step.tag}
                </span>
              )}
              <h3 className="text-sm font-extrabold text-foreground">{step.title}</h3>
              {step.subtitle && (
                <p className="text-xs text-muted-foreground leading-relaxed">{step.subtitle}</p>
              )}
            </li>
          ))}
        </ol>
        {cfg.ctaLabel && (
          <Button
            type="button"
            variant="secondary"
            onClick={triggerDefaultAction}
            className="h-11 min-h-11 w-full sm:w-auto px-5 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

  // ── 9. MÓDULOS INTERATIVOS REAIS (Agenda, Contato, Newsletter, Mapa, Horários, Comanda, Portal, Reputação, Hotéis) ──
  const interactiveView = renderNativeInteractiveView({
    section,
    bundle,
    surfaceBox,
    cards,
    onTriggerDefault: triggerDefaultAction,
    onOpenQuote,
    onNavigateTab,
    onOpenDirectChat,
    onBookService,
  });
  if (interactiveView !== null) return interactiveView;

  // ── 10. STORIES RING / SOCIAL STREAM / COMMUNITY FEED ──
  if (type === "stories_ring") {
    const stories = bundle.stories || [];
    if (stories.length === 0) return null;
    return (
      <section aria-label={section.title || "Stories"} data-native-widget="stories_ring" className="space-y-2">
        <div className="flex items-center gap-3 overflow-x-auto scroll-area-carousel no-scrollbar pb-1">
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
      <section aria-label={section.title || "Publicações"} data-native-widget={type} className="space-y-3">
        {showHeader && section.title && (
          <h2 className="text-base font-extrabold text-foreground">{section.title}</h2>
        )}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {posts.map((post: any) => {
            const postMedia = post.media_url || post.image_url || null;
            return (
              <article key={post.id} data-app-surface="card" className={cn(surfaceBox, "space-y-3")}>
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
    <section
      aria-label={section.title || "Perguntas Frequentes"}
      data-native-widget="faq_accordion"
      data-app-surface="card"
      className={cn(surfaceBox, "space-y-3")}
    >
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
