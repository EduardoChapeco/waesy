/**
 * native-hero-views.tsx — Renderizadores Nativos Distintos de Heros do App Próprio.
 * Cada tipo de hero possui anatomia visual e interatividade próprias (carrossel real,
 * split assimétrico, cronômetro regressivo vivo, cotador turístico inline, destaque de pacote e chef).
 * Zero acoplamento com OmniEditor / OmniPageRenderer. Zero hex hardcoded.
 */

import React, { useEffect, useState } from "react";
import {
  AirplaneTilt,
  ArrowRight,
  CaretLeft,
  CaretRight,
  Clock,
  CookingPot,
  Fire,
  MagnifyingGlass,
  MapPin,
  Tag,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { isVideoMediaUrl } from "@/lib/branded-app-links";
import { cn } from "@/lib/utils";
import type {
  BrandedAppCustomCard,
  BrandedAppRuntimeBundleDTO,
  BrandedAppSectionDTO,
  BrandedAppSectionStyleConfig,
} from "@/types/branded-app";

export interface NativeHeroViewProps {
  section: BrandedAppSectionDTO;
  bundle: BrandedAppRuntimeBundleDTO;
  surfaceBox: string;
  aspectCls: string;
  mediaUrl: string;
  cards: BrandedAppCustomCard[];
  onTriggerDefault: () => void;
  onOpenQuote?: (destination?: string, prefill?: any) => void;
  onNavigateTab?: (tabId: string) => void;
}

function getHeroRadiusClass(style?: BrandedAppSectionStyleConfig): string {
  if (style?.radius === "none") return "rounded-none";
  if (style?.radius === "md") return "rounded-lg";
  if (style?.radius === "xl") return "rounded-xl";
  return "rounded-2xl";
}

function renderHeroMedia(src: string, alt: string) {
  if (isVideoMediaUrl(src)) {
    return (
      <video
        src={src}
        muted
        loop
        playsInline
        autoPlay
        className="size-full object-cover"
      />
    );
  }
  return <img src={src} alt={alt} className="size-full object-cover" />;
}

export function renderNativeHeroView({
  section,
  bundle,
  surfaceBox,
  aspectCls,
  mediaUrl,
  cards,
  onTriggerDefault,
  onOpenQuote,
  onNavigateTab,
}: NativeHeroViewProps): React.ReactNode | null {
  const type = section.section_type;
  const cfg = section.config || {};
  const style = cfg.style as BrandedAppSectionStyleConfig | undefined;
  const radiusCls = getHeroRadiusClass(style);

  // `landing_hero_immersive` é tratado pelo componente dedicado `<LandingHeroImmersive />` em app-sections-renderer.tsx
  if (type === "landing_hero_immersive") {
    return null;
  }

  // 1. HERO CAROUSEL REAL (controles, paginação por pontos e overlay editorial)
  if (type === "hero_carousel") {
    return (
      <InteractiveHeroCarousel
        section={section}
        bundle={bundle}
        cards={cards}
        mediaUrl={mediaUrl}
        aspectCls={aspectCls}
        radiusCls={radiusCls}
        surfaceBox={surfaceBox}
        onTriggerDefault={onTriggerDefault}
      />
    );
  }

  // 2. SPLIT BANNER ASSIMÉTRICO (2 colunas desktop, empilhado elegante no mobile)
  if (type === "split_banner") {
    const heroMedia = mediaUrl || cards[0]?.imageUrl || "";
    return (
      <section
        aria-label={section.title || "Destaque Editorial"}
        data-app-surface="card"
        className={cn(
          "overflow-hidden border border-border bg-card grid grid-cols-1 md:grid-cols-12 items-stretch",
          radiusCls,
        )}
      >
        <div className="md:col-span-6 p-5 sm:p-7 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            {cfg.badge && (
              <Badge variant="secondary" className="text-xs font-bold uppercase tracking-wider">
                {cfg.badge}
              </Badge>
            )}
            <h2 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight leading-tight break-words">
              {section.title || bundle.appConfig.app_name || bundle.store.name}
            </h2>
            {(cfg.subtitle || bundle.store.description) && (
              <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line break-words">
                {cfg.subtitle || bundle.store.description}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="default"
              onClick={onTriggerDefault}
              className="h-11 min-h-11 px-5 rounded-xl text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>{cfg.ctaLabel || "Explorar agora"}</span>
              <ArrowRight className="size-4" weight="bold" />
            </Button>
          </div>
        </div>
        {heroMedia ? (
          <div className={cn("md:col-span-6 w-full bg-muted overflow-hidden", aspectCls, "md:aspect-auto md:min-h-64")}>
            {renderHeroMedia(heroMedia, section.title || bundle.store.name)}
          </div>
        ) : (
          <div className="md:col-span-6 bg-primary/10 p-6 flex flex-col justify-end gap-2 border-t md:border-t-0 md:border-l border-border">
            <span className="text-xs font-bold uppercase tracking-wider text-primary">
              {bundle.store.city || bundle.appConfig.app_name || bundle.store.name}
            </span>
            <p className="text-lg font-extrabold text-foreground">
              {cfg.highlightText || "Atendimento oficial direto no aplicativo"}
            </p>
          </div>
        )}
      </section>
    );
  }

  // 3. FLASH SALE HERO & COUNTDOWN TIMER (cronômetro regressivo real ao vivo)
  if (type === "flash_sale_hero" || type === "countdown_timer") {
    return (
      <LiveCountdownHero
        section={section}
        bundle={bundle}
        mediaUrl={mediaUrl}
        radiusCls={radiusCls}
        onTriggerDefault={onTriggerDefault}
      />
    );
  }

  // 4. METAMORPHIC BANNER (campanha full-bleed adaptativa com scrim de alto contraste)
  if (type === "metamorphic_banner") {
    const cover = mediaUrl || cards[0]?.imageUrl || "";
    if (cover) {
      return (
        <section
          aria-label={section.title || "Campanha"}
          className={cn("relative overflow-hidden border border-border bg-muted", radiusCls, aspectCls)}
        >
          {renderHeroMedia(cover, section.title || "Campanha")}
          <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6 waesy-app-hero-scrim text-neutral-50 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1 min-w-0">
              {cfg.badge && (
                <Badge variant="secondary" className="text-xs font-bold bg-primary text-primary-foreground">
                  {cfg.badge}
                </Badge>
              )}
              <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight break-words">
                {section.title || bundle.appConfig.app_name}
              </h2>
              {cfg.subtitle && (
                <p className="text-xs sm:text-sm text-neutral-200 line-clamp-2">
                  {cfg.subtitle}
                </p>
              )}
            </div>
            {cfg.ctaLabel && (
              <Button
                type="button"
                variant="secondary"
                onClick={onTriggerDefault}
                className="h-11 min-h-11 px-5 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold gap-2 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>{cfg.ctaLabel}</span>
                <ArrowRight className="size-4" weight="bold" />
              </Button>
            )}
          </div>
        </section>
      );
    }

    return (
      <section
        aria-label={section.title || "Campanha"}
        className={cn("bg-primary text-primary-foreground p-5 sm:p-7 space-y-4", radiusCls)}
      >
        <div className="space-y-2">
          {cfg.badge && (
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-background/15 text-xs font-bold">
              {cfg.badge}
            </span>
          )}
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight break-words">
            {section.title || bundle.appConfig.app_name}
          </h2>
          {cfg.subtitle && (
            <p className="text-xs sm:text-sm opacity-90 leading-relaxed break-words">
              {cfg.subtitle}
            </p>
          )}
        </div>
        {cfg.ctaLabel && (
          <Button
            type="button"
            variant="secondary"
            onClick={onTriggerDefault}
            className="h-11 min-h-11 px-5 rounded-xl text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>{cfg.ctaLabel}</span>
            <ArrowRight className="size-4" weight="bold" />
          </Button>
        )}
      </section>
    );
  }

  // 5. TOURISM QUOTE HERO (hero real de agência com busca rápida de destino + chips clicáveis)
  if (type === "tourism_quote_hero") {
    return (
      <TourismQuoteHeroView
        section={section}
        bundle={bundle}
        mediaUrl={mediaUrl}
        cards={cards}
        radiusCls={radiusCls}
        onOpenQuote={onOpenQuote}
        onTriggerDefault={onTriggerDefault}
      />
    );
  }

  // 6. TRAVEL PACKAGE HERO (vitrine editorial de pacote destaque com diárias e preço)
  if (type === "travel_package_hero") {
    const heroImg = mediaUrl || cards[0]?.imageUrl || "";
    const priceLabel = cfg.priceLabel || cards[0]?.priceLabel || "";
    const durationMeta = cfg.durationLabel || cards[0]?.meta || "";
    return (
      <section
        aria-label={section.title || "Pacote em Destaque"}
        data-app-surface="card"
        className={cn("overflow-hidden border border-border bg-card", radiusCls)}
      >
        {heroImg && (
          <div className={cn("relative w-full bg-muted overflow-hidden", aspectCls)}>
            {renderHeroMedia(heroImg, section.title || "Pacote")}
            <div className="absolute top-3 left-3 flex items-center gap-2 flex-wrap">
              <Badge variant="secondary" className="text-xs font-bold gap-1 bg-primary text-primary-foreground">
                <AirplaneTilt className="size-3.5" weight="bold" />
                <span>{cfg.badge || "Roteiro em Destaque"}</span>
              </Badge>
              {durationMeta && (
                <Badge variant="secondary" className="text-xs font-semibold">
                  {durationMeta}
                </Badge>
              )}
            </div>
          </div>
        )}
        <div className="p-5 space-y-4">
          <div className="space-y-2">
            {!heroImg && (
              <Badge variant="secondary" className="text-xs font-bold gap-1">
                <AirplaneTilt className="size-3.5 text-primary" weight="bold" />
                <span>{cfg.badge || "Pacote Exclusivo"}</span>
              </Badge>
            )}
            <h2 className="text-xl font-extrabold text-foreground tracking-tight break-words">
              {section.title || "Pacote Especial"}
            </h2>
            {cfg.subtitle && (
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed break-words">
                {cfg.subtitle}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/60">
            {priceLabel ? (
              <div>
                <span className="text-2xs uppercase tracking-wider text-muted-foreground block">
                  A partir de
                </span>
                <span className="text-lg font-extrabold text-primary font-mono">
                  {priceLabel}
                </span>
              </div>
            ) : (
              <span className="text-xs font-semibold text-muted-foreground inline-flex items-center gap-1">
                <MapPin className="size-4 text-primary" weight="bold" />
                <span>Roteiro sob medida</span>
              </span>
            )}
            <Button
              type="button"
              variant="secondary"
              onClick={() => onOpenQuote?.(section.title || bundle.store.name)}
              className="h-11 min-h-11 px-5 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>{cfg.ctaLabel || "Solicitar Cotação"}</span>
              <ArrowRight className="size-4" weight="bold" />
            </Button>
          </div>
        </div>
      </section>
    );
  }

  // 7. CHEF SPECIAL BANNER (destaque gastronômico editorial)
  if (type === "chef_special_banner") {
    const heroImg = mediaUrl || cards[0]?.imageUrl || "";
    const priceLabel = cfg.priceLabel || cards[0]?.priceLabel || "";
    return (
      <section
        aria-label={section.title || "Sugestão do Chef"}
        data-app-surface="card"
        className={cn(
          "overflow-hidden border border-border bg-card grid grid-cols-1 sm:grid-cols-12",
          radiusCls,
        )}
      >
        {heroImg && (
          <div className="sm:col-span-5 aspect-4/3 sm:aspect-auto bg-muted overflow-hidden">
            {renderHeroMedia(heroImg, section.title || "Prato do Chef")}
          </div>
        )}
        <div className={cn("p-5 flex flex-col justify-between gap-4", heroImg ? "sm:col-span-7" : "sm:col-span-12")}>
          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant="secondary" className="text-xs font-bold gap-1 bg-primary text-primary-foreground">
                <CookingPot className="size-3.5" weight="bold" />
                <span>{cfg.badge || "Sugestão do Chef"}</span>
              </Badge>
              {priceLabel && (
                <Badge variant="outline" className="text-xs font-mono font-bold">
                  {priceLabel}
                </Badge>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-foreground tracking-tight break-words">
              {section.title || "Destaque da Cozinha"}
            </h2>
            {cfg.subtitle && (
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed break-words">
                {cfg.subtitle}
              </p>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                const catalogTab = bundle.appConfig.navigation_tabs.find((t) => t.kind === "catalog");
                if (catalogTab && onNavigateTab) {
                  onNavigateTab(catalogTab.id);
                } else {
                  onTriggerDefault();
                }
              }}
              className="h-11 min-h-11 px-5 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>{cfg.ctaLabel || "Ver Cardápio"}</span>
              <ArrowRight className="size-4" weight="bold" />
            </Button>
          </div>
        </div>
      </section>
    );
  }

  return null;
}

function InteractiveHeroCarousel({
  section,
  bundle,
  cards,
  mediaUrl,
  aspectCls,
  radiusCls,
  surfaceBox,
  onTriggerDefault,
}: {
  section: BrandedAppSectionDTO;
  bundle: BrandedAppRuntimeBundleDTO;
  cards: BrandedAppCustomCard[];
  mediaUrl: string;
  aspectCls: string;
  radiusCls: string;
  surfaceBox: string;
  onTriggerDefault: () => void;
}) {
  const cfg = section.config || {};
  const slides: BrandedAppCustomCard[] =
    cards.length > 0
      ? cards
      : [
          {
            id: `${section.id}-slide-0`,
            title: section.title || bundle.appConfig.app_name || bundle.store.name,
            subtitle: cfg.subtitle || bundle.store.description || "",
            tag: cfg.badge || "Destaque",
            imageUrl: mediaUrl || null,
          },
        ];

  const [activeIdx, setActiveIdx] = useState(0);
  const safeIdx = activeIdx % slides.length;
  const active = slides[safeIdx] || slides[0];
  const slideMedia = active.imageUrl || (safeIdx === 0 ? mediaUrl : "");

  const goPrev = () => setActiveIdx((prev) => (prev - 1 + slides.length) % slides.length);
  const goNext = () => setActiveIdx((prev) => (prev + 1) % slides.length);

  return (
    <section
      aria-label={section.title || "Carrossel de Destaques"}
      data-native-widget="hero_carousel"
      className="space-y-2"
    >
      <div
        data-app-surface="card"
        className={cn(
          "relative overflow-hidden border border-border",
          radiusCls,
          slideMedia ? "bg-muted" : surfaceBox,
        )}
      >
        {slideMedia ? (
          <div className={cn("relative w-full overflow-hidden", aspectCls)}>
            {renderHeroMedia(slideMedia, active.title || section.title || "Slide")}
            <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6 waesy-app-hero-scrim text-neutral-50 space-y-2">
              {active.tag && (
                <Badge variant="secondary" className="text-xs font-bold bg-primary text-primary-foreground">
                  {active.tag}
                </Badge>
              )}
              <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight break-words">
                {active.title || section.title}
              </h2>
              {active.subtitle && (
                <p className="text-xs sm:text-sm text-neutral-200 line-clamp-2">
                  {active.subtitle}
                </p>
              )}
              {cfg.ctaLabel && (
                <div className="pt-1">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={onTriggerDefault}
                    className="h-11 min-h-11 px-4 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>{cfg.ctaLabel}</span>
                    <ArrowRight className="size-4" weight="bold" />
                  </Button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="p-2 sm:p-3 space-y-3">
            {active.tag && (
              <Badge variant="secondary" className="text-xs font-bold">
                {active.tag}
              </Badge>
            )}
            <h2 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight break-words">
              {active.title || section.title}
            </h2>
            {active.subtitle && (
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed whitespace-pre-line break-words">
                {active.subtitle}
              </p>
            )}
            {cfg.ctaLabel && (
              <Button
                type="button"
                variant="secondary"
                onClick={onTriggerDefault}
                className="h-11 min-h-11 px-5 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>{cfg.ctaLabel}</span>
                <ArrowRight className="size-4" weight="bold" />
              </Button>
            )}
          </div>
        )}

        {slides.length > 1 && (
          <div className="absolute top-3 right-3 flex items-center gap-1">
            <Button
              type="button"
              variant="secondary"
              onClick={goPrev}
              aria-label="Slide anterior"
              className="size-11 min-h-11 min-w-11 p-0 rounded-full waesy-app-glass-pill border border-border/60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <CaretLeft className="size-4" weight="bold" />
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={goNext}
              aria-label="Próximo slide"
              className="size-11 min-h-11 min-w-11 p-0 rounded-full waesy-app-glass-pill border border-border/60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <CaretRight className="size-4" weight="bold" />
            </Button>
          </div>
        )}
      </div>

      {slides.length > 1 && (
        <div className="flex items-center justify-center gap-1 pt-1" role="tablist" aria-label="Slides">
          {slides.map((s, idx) => (
            <button
              key={s.id || idx}
              type="button"
              role="tab"
              aria-selected={idx === safeIdx}
              aria-label={`Ir para slide ${idx + 1}`}
              onClick={() => setActiveIdx(idx)}
              className="h-11 min-h-11 px-2 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-full"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "h-2 rounded-full transition-colors block",
                  idx === safeIdx ? "w-6 bg-primary" : "w-2 bg-muted-foreground/30",
                )}
              />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function LiveCountdownHero({
  section,
  bundle,
  mediaUrl,
  radiusCls,
  onTriggerDefault,
}: {
  section: BrandedAppSectionDTO;
  bundle: BrandedAppRuntimeBundleDTO;
  mediaUrl: string;
  radiusCls: string;
  onTriggerDefault: () => void;
}) {
  const cfg = section.config || {};
  const endRaw = cfg.endsAt || section.config?.visibility?.ends_at;
  const targetMs = endRaw ? Date.parse(String(endRaw)) : Number.NaN;
  const hasValidFutureDeadline = !Number.isNaN(targetMs) && targetMs > Date.now();

  const computeRemaining = () => {
    if (!hasValidFutureDeadline) {
      return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
    }
    const diffSec = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
    return {
      days: Math.floor(diffSec / 86400),
      hours: Math.floor((diffSec % 86400) / 3600),
      minutes: Math.floor((diffSec % 3600) / 60),
      seconds: diffSec % 60,
      expired: diffSec <= 0,
    };
  };

  const [remaining, setRemaining] = useState(computeRemaining);

  useEffect(() => {
    if (!hasValidFutureDeadline) return;
    const id = setInterval(() => {
      setRemaining(computeRemaining());
    }, 1000);
    return () => clearInterval(id);
  }, [cfg.endsAt, section.config?.visibility?.ends_at, hasValidFutureDeadline]);

  // Anti-Fake (B.33): nunca fabrica contagem regressiva artificial quando endsAt está ausente ou expirado
  if (!hasValidFutureDeadline || remaining.expired) {
    return null;
  }

  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <section
      aria-label={section.title || "Oferta Relâmpago"}
      data-native-widget="countdown_timer"
      className={cn(
        "overflow-hidden border border-primary/30 bg-primary text-primary-foreground p-5 sm:p-6 space-y-4",
        radiusCls,
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2 min-w-0">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-background/15 text-xs font-bold">
            {section.section_type === "flash_sale_hero" ? (
              <Fire className="size-4" weight="fill" />
            ) : (
              <Clock className="size-4" weight="bold" />
            )}
            <span>{cfg.badge || "Tempo Limitado"}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight break-words">
            {section.title || "Oferta Relâmpago"}
          </h2>
          {cfg.subtitle && (
            <p className="text-xs sm:text-sm opacity-90 leading-relaxed break-words">
              {cfg.subtitle}
            </p>
          )}
        </div>

        <div
          aria-label="Contagem regressiva"
          className="flex items-center gap-2 shrink-0 text-center"
        >
          {[
            { label: "Dias", val: pad(remaining.days) },
            { label: "Hrs", val: pad(remaining.hours) },
            { label: "Min", val: pad(remaining.minutes) },
            { label: "Seg", val: pad(remaining.seconds) },
          ].map((slot) => (
            <div
              key={slot.label}
              className="rounded-xl bg-background/15 px-3 py-2 min-w-14"
            >
              <span className="block text-base sm:text-lg font-extrabold font-mono tabular-nums leading-none">
                {slot.val}
              </span>
              <span className="block text-2xs uppercase tracking-wider opacity-80 mt-1">
                {slot.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {mediaUrl && (
        <div className="aspect-16/9 w-full rounded-xl overflow-hidden bg-background/10">
          {renderHeroMedia(mediaUrl, section.title || bundle.store.name)}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
        <span className="inline-flex items-center gap-2 text-xs font-semibold opacity-90">
          <Tag className="size-4" weight="bold" />
          <span>Condições válidas pelo aplicativo</span>
        </span>
        <Button
          type="button"
          variant="secondary"
          onClick={onTriggerDefault}
          className="h-11 min-h-11 px-5 rounded-xl text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>{cfg.ctaLabel || "Aproveitar Oferta"}</span>
          <ArrowRight className="size-4" weight="bold" />
        </Button>
      </div>
    </section>
  );
}

function TourismQuoteHeroView({
  section,
  bundle,
  mediaUrl,
  cards,
  radiusCls,
  onOpenQuote,
  onTriggerDefault,
}: {
  section: BrandedAppSectionDTO;
  bundle: BrandedAppRuntimeBundleDTO;
  mediaUrl: string;
  cards: BrandedAppCustomCard[];
  radiusCls: string;
  onOpenQuote?: (destination?: string, prefill?: any) => void;
  onTriggerDefault: () => void;
}) {
  const cfg = section.config || {};
  const [destinationInput, setDestinationInput] = useState("");
  const quickDestinations =
    cards.length > 0
      ? cards.map((c) => c.title).filter(Boolean).slice(0, 6)
      : Array.from(
          new Set(
            [
              ...(bundle.tourismItems || []).map((t: any) => t?.destination || t?.city || t?.location),
              ...(bundle.classifieds || []).map((c: any) => c?.city),
            ]
              .map((v) => (typeof v === "string" ? v.trim() : ""))
              .filter(Boolean),
          ),
        ).slice(0, 6);

  const submitQuote = (dest?: string) => {
    const clean = (dest ?? destinationInput).trim();
    if (onOpenQuote) {
      onOpenQuote(clean || section.title || bundle.store.name);
      return;
    }
    onTriggerDefault();
  };

  return (
    <section
      aria-label={section.title || "Cotação de Viagens"}
      data-native-widget="tourism_quote_hero"
      data-app-surface="card"
      className={cn("overflow-hidden border border-border bg-card", radiusCls)}
    >
      {mediaUrl && (
        <div className="relative aspect-16/9 sm:aspect-21/9 w-full bg-muted overflow-hidden">
          {renderHeroMedia(mediaUrl, section.title || bundle.store.name)}
          <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6 waesy-app-hero-scrim text-neutral-50 space-y-1">
            <Badge variant="secondary" className="text-xs font-bold gap-1 bg-primary text-primary-foreground">
              <AirplaneTilt className="size-3.5" weight="bold" />
              <span>{cfg.badge || "Agência Oficial"}</span>
            </Badge>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight break-words">
              {section.title || "Para onde você quer viajar?"}
            </h2>
          </div>
        </div>
      )}

      <div className="p-5 sm:p-6 space-y-4">
        {!mediaUrl && (
          <div className="space-y-2">
            <Badge variant="secondary" className="text-xs font-bold gap-1">
              <AirplaneTilt className="size-3.5 text-primary" weight="bold" />
              <span>{cfg.badge || "Atendimento Consultivo"}</span>
            </Badge>
            <h2 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight break-words">
              {section.title || "Para onde você quer viajar?"}
            </h2>
          </div>
        )}

        {cfg.subtitle && (
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed break-words">
            {cfg.subtitle}
          </p>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitQuote();
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <div className="relative flex-1 min-w-0">
            <MagnifyingGlass className="size-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={destinationInput}
              onChange={(e) => setDestinationInput(e.target.value)}
              placeholder="Digite o destino (ex: Maceió, Bariloche, Cruzeiro...)"
              aria-label="Destino desejado"
              className="h-11 min-h-11 pl-10 rounded-xl text-xs bg-background"
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            className="h-11 min-h-11 px-5 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold gap-2 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>{cfg.ctaLabel || "Solicitar Cotação"}</span>
            <ArrowRight className="size-4" weight="bold" />
          </Button>
        </form>

        <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar pb-1">
          {quickDestinations.map((dest) => (
            <button
              key={dest}
              type="button"
              onClick={() => {
                setDestinationInput(dest);
                submitQuote(dest);
              }}
              className="h-11 min-h-11 px-4 rounded-full border border-border bg-muted/50 hover:border-primary/50 hover:bg-primary/10 text-xs font-semibold text-foreground shrink-0 inline-flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <MapPin className="size-3.5 text-primary shrink-0" weight="bold" />
              <span>{dest}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
