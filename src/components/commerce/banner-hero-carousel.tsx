import { useState, useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Layers, ArrowRight, Clock } from "lucide-react";
import { sanitizeBrandedAppHref } from "@/lib/branded-app-links";
import type { BannerDTO } from "@/services/banner.functions";

export interface BannerHeroCarouselProps {
  banners: BannerDTO[];
  className?: string;
  autoPlayIntervalMs?: number;
  /** Quando null (ex: App Oficial isolado), banners sem target_url explícito não escapam para /mercado */
  fallbackHref?: string | null;
  isBrandedApp?: boolean;
  storeSlug?: string | null;
  onBannerClick?: (banner: BannerDTO) => boolean | void;
}

export function BannerHeroCarousel({
  banners,
  className = "",
  autoPlayIntervalMs = 6000,
  fallbackHref = "/mercado",
  isBrandedApp = false,
  storeSlug = null,
  onBannerClick,
}: BannerHeroCarouselProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const hasEndingBanner = (banners || []).some((b) => Boolean(b.ends_at));
    if (!hasEndingBanner) return;
    const id = setInterval(() => setNowTick(Date.now()), 60000);
    return () => clearInterval(id);
  }, [banners]);

  const formatCountdown = (endsAt?: string | null): string | null => {
    if (!endsAt) return null;
    const diffMs = new Date(endsAt).getTime() - nowTick;
    if (Number.isNaN(diffMs) || diffMs <= 0) return null;
    const totalMinutes = Math.floor(diffMs / 60000);
    const days = Math.floor(totalMinutes / (60 * 24));
    const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
    const mins = totalMinutes % 60;
    if (days > 0) return `${days}d ${hours}h`;
    return `${hours}h ${mins}m`;
  };

  const activeBanners = banners && banners.length > 0 ? banners : [];

  useEffect(() => {
    if (!isPlaying || activeBanners.length <= 1) return;

    timerRef.current = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % activeBanners.length);
    }, autoPlayIntervalMs);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isPlaying, activeBanners.length, autoPlayIntervalMs]);

  if (activeBanners.length === 0) return null;

  const currentBanner = activeBanners[currentIndex];

  const handleNext = () => {
    setCurrentIndex((prev) => (prev + 1) % activeBanners.length);
  };

  const handlePrev = () => {
    setCurrentIndex((prev) => (prev - 1 + activeBanners.length) % activeBanners.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStartX(e.touches[0].clientX);
    setIsPlaying(false);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX === null) return;
    const touchEndX = e.changedTouches[0].clientX;
    const diff = touchStartX - touchEndX;
    if (Math.abs(diff) > 40) {
      if (diff > 0) {
        handleNext();
      } else {
        handlePrev();
      }
    }
    setTouchStartX(null);
    setIsPlaying(true);
  };

  const renderMedia = (banner: BannerDTO) => {
    if (banner.media_type === "video") {
      return (
        <div className="relative size-full overflow-hidden">
          <video
            src={banner.media_url}
            autoPlay
            loop
            muted
            playsInline
            aria-hidden="true"
            className="absolute inset-0 size-full object-cover blur-2xl opacity-40 scale-110 pointer-events-none"
          />
          <video
            src={banner.media_url}
            autoPlay
            loop
            muted
            playsInline
            className="relative size-full object-contain md:object-cover"
          />
        </div>
      );
    }
    const desktopMedia = banner.media_desktop_url || banner.media_url;
    const mobileMedia = banner.media_mobile_url || banner.media_url;

    return (
      <div className="relative size-full overflow-hidden">
        {/* Camada Ambiente: Desfoque suave que preenche as laterais sem cortar as bordas do anúncio */}
        <picture className="absolute inset-0 size-full select-none pointer-events-none">
          {banner.media_mobile_url && (
            <source media="(max-width: 767px)" srcSet={banner.media_mobile_url} />
          )}
          {banner.media_desktop_url && (
            <source media="(min-width: 768px)" srcSet={banner.media_desktop_url} />
          )}
          <img
            src={desktopMedia}
            alt=""
            aria-hidden="true"
            className="size-full object-cover blur-2xl opacity-40 scale-110 pointer-events-none select-none"
          />
        </picture>
        {/* Mídia Principal: Escala Proporcional Verdadeira sem Cortes */}
        <picture className="relative size-full block">
          {banner.media_mobile_url && (
            <source media="(max-width: 767px)" srcSet={banner.media_mobile_url} />
          )}
          {banner.media_desktop_url && (
            <source media="(min-width: 768px)" srcSet={banner.media_desktop_url} />
          )}
          <img
            src={desktopMedia}
            alt={banner.title || ""}
            className="relative size-full object-cover object-center transition-transform duration-300 motion-reduce:transition-none will-change-transform select-none rounded-lg"
            loading="eager"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = "none";
            }}
          />
        </picture>
      </div>
    );
  };

  const isScopedBrandedApp = Boolean(isBrandedApp || fallbackHref === null);
  const targetLink = bannerTargetLink(currentBanner, fallbackHref, {
    isBrandedApp: isScopedBrandedApp,
    storeSlug,
  });
  const canTriggerInAppClick = Boolean(
    isScopedBrandedApp &&
      !targetLink &&
      onBannerClick &&
      (currentBanner.target_type === "product" ||
        currentBanner.target_type === "category" ||
        /^\/?(?:loja\/)?produto\/[^/?#]+/i.test(String(currentBanner.target_url || "").trim()) ||
        /^\/?mercado\?.*categoria=/i.test(String(currentBanner.target_url || "").trim())),
  );

  return (
    <div
      className={`relative w-full overflow-hidden rounded-lg bg-card group select-none ${className}`}
      onMouseEnter={() => setIsPlaying(false)}
      onMouseLeave={() => setIsPlaying(true)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* ── Proporção Fina Desktop (28:9) e Cinema Mobile (16:9) com Zero Jank ── */}
      <div className="relative w-full aspect-banner-cinema md:aspect-banner-slim md:max-h-72 lg:max-h-80 overflow-hidden rounded-lg bg-muted">
        {/* Render Actual Image / Video */}
        {renderMedia(currentBanner)}

        {/* Clickable entire card link (omitido quando fallbackHref === null / BrandedApp sem destino seguro) */}
        {targetLink ? (
          isScopedBrandedApp ? (
            <a
              href={targetLink}
              target={/^https?:\/\//i.test(targetLink) ? "_blank" : undefined}
              rel={/^https?:\/\//i.test(targetLink) ? "noopener noreferrer" : undefined}
              className="absolute inset-0 z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={currentBanner.title || "Banner em Destaque"}
            />
          ) : (
            <Link
              to={targetLink as any}
              className="absolute inset-0 z-10"
              aria-label={currentBanner.title || "Banner em Destaque"}
            />
          )
        ) : canTriggerInAppClick ? (
          <button
            type="button"
            onClick={() => onBannerClick?.(currentBanner)}
            className="absolute inset-0 z-10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={currentBanner.title || "Banner em Destaque"}
          />
        ) : null}

        {/* Gradient Overlay & Text (DESATIVADO POR PADRÃO — Apenas se explicitamente ativado no Admin) */}
        {currentBanner.show_overlay === true &&
          (currentBanner.title ||
            currentBanner.subtitle ||
            currentBanner.badge_text ||
            currentBanner.cta_label) && (
            <div className="absolute inset-0 bg-background/80 flex flex-col justify-end sm:justify-center p-4 sm:p-8 lg:p-12 text-foreground pointer-events-none z-10">
              <div className="max-w-xl space-y-2 sm:space-y-3 z-10 pointer-events-auto">
                {currentBanner.show_badge === true && currentBanner.badge_text && (
                  <div className="inline-flex items-center gap-2 px-3 py-1 sm:px-3 sm:py-1 rounded-full bg-background/80 text-xs font-bold uppercase tracking-wider text-foreground border border-border/60">
                    <Layers className="size-3 text-warning-strong" />
                    <span>{currentBanner.badge_text}</span>
                  </div>
                )}

                {formatCountdown(currentBanner.ends_at) && (
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-background/90 text-xs font-bold tabular-nums text-foreground border border-border/60">
                    <Clock className="size-3 text-primary" />
                    <span>Termina em {formatCountdown(currentBanner.ends_at)}</span>
                  </div>
                )}

                {currentBanner.show_title === true && currentBanner.title && (
                  <h2 className="text-base sm:text-2xl lg:text-4xl font-black tracking-tight leading-tight line-clamp-2 text-foreground">
                    {currentBanner.title}
                  </h2>
                )}

                {currentBanner.show_description === true && currentBanner.subtitle && (
                  <p className="text-xs sm:text-sm text-muted-foreground line-clamp-2 leading-relaxed max-w-lg">
                    {currentBanner.subtitle}
                  </p>
                )}

                {currentBanner.show_cta === true && (targetLink || canTriggerInAppClick) && (
                  <div className="pt-2 sm:pt-2">
                    {targetLink ? (
                      isScopedBrandedApp ? (
                        <a
                          href={targetLink}
                          target={/^https?:\/\//i.test(targetLink) ? "_blank" : undefined}
                          rel={/^https?:\/\//i.test(targetLink) ? "noopener noreferrer" : undefined}
                          className="inline-flex items-center gap-2 min-h-11 px-4 py-2 sm:px-5 sm:py-3 rounded-lg bg-card text-foreground font-bold text-xs sm:text-sm hover:bg-muted transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span>{currentBanner.cta_label || "Conferir"}</span>
                          <ArrowRight className="size-3.5 sm:size-4" />
                        </a>
                      ) : (
                        <Link
                          to={targetLink as any}
                          className="inline-flex items-center gap-2 px-4 py-2 sm:px-5 sm:py-3 rounded-lg bg-card text-foreground font-bold text-xs sm:text-sm hover:bg-muted hover:scale-105 active:scale-95 transition-transform"
                        >
                          <span>{currentBanner.cta_label || "Conferir"}</span>
                          <ArrowRight className="size-3.5 sm:size-4" />
                        </Link>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={() => onBannerClick?.(currentBanner)}
                        className="inline-flex items-center gap-2 min-h-11 px-4 py-2 sm:px-5 sm:py-3 rounded-lg bg-card text-foreground font-bold text-xs sm:text-sm hover:bg-muted transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span>{currentBanner.cta_label || "Conferir"}</span>
                        <ArrowRight className="size-3.5 sm:size-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

        {/* Navigation Arrows (Desktop) */}
        {activeBanners.length > 1 && (
          <>
            <button
              onClick={handlePrev}
              aria-label="Banner anterior"
              className="absolute left-3 top-1/2 -translate-y-1/2 size-11 rounded-full bg-background/80 hover:bg-background text-foreground border border-border/40 hidden sm:flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity z-20 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <ChevronLeft className="size-5" />
            </button>
            <button
              onClick={handleNext}
              aria-label="Próximo banner"
              className="absolute right-3 top-1/2 -translate-y-1/2 size-11 rounded-full bg-background/80 hover:bg-background text-foreground border border-border/40 hidden sm:flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity z-20 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <ChevronRight className="size-5" />
            </button>

            {/* Indicadores de Paginação Suaves (Dots) */}
            <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-2 z-20 pointer-events-none">
              {activeBanners.map((_, i) => (
                <span
                  key={i}
                  className={`transition-colors duration-200 duration-300 rounded-full ${
                    i === currentIndex
                      ? "w-5 h-1.5 bg-card "
                      : "w-1.5 h-1.5 bg-card/50"
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function bannerTargetLink(
  banner: BannerDTO,
  fallbackHref: string | null = "/mercado",
  scope?: { isBrandedApp?: boolean; storeSlug?: string | null },
): string | null {
  if (scope?.isBrandedApp || fallbackHref === null) {
    if (banner.target_url) {
      return sanitizeBrandedAppHref(banner.target_url, { storeSlug: scope?.storeSlug });
    }
    return null;
  }
  if (banner.target_url) return banner.target_url;
  if (fallbackHref === null) return null;
  switch (banner.target_type) {
    case "product":
      return banner.target_id ? `/loja/produto/${banner.target_id}` : fallbackHref;
    case "store":
      return banner.target_id ? `/loja/${banner.target_id}` : fallbackHref;
    case "category":
      return banner.target_id ? `/mercado?categoria=${banner.target_id}` : fallbackHref;
    case "hotpage":
    default:
      return fallbackHref;
  }
}
