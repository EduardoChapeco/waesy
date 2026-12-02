import React from "react";
import { Link } from "@tanstack/react-router";
import { CaretRight, Sparkle, CookingPot, Car, Hamburger, Tag, Ticket, Storefront } from "@phosphor-icons/react";
import { useBrandedAppScope } from "@/lib/branded-app-scope-context";
import { sanitizeBrandedAppHref } from "@/lib/branded-app-links";
import { cn } from "@/lib/utils";

export interface FeatureMiniBannerItem {
  id: string;
  title: string;
  subtitle?: string | null;
  imageUrl?: string | null;
  targetUrl: string;
  badgeText?: string | null;
  actionText?: string | null;
  bgColor?: string | null;
  textColor?: string | null;
  iconName?: string | null;
  iconUrl?: string | null;
  showText?: boolean;
}

export interface IFoodFeatureMiniBannersRailProps {
  title?: string | null;
  subtitle?: string | null;
  items?: FeatureMiniBannerItem[];
  allowDemoFallback?: boolean;
  className?: string;
}

const DEFAULT_MINI_BANNERS: FeatureMiniBannerItem[] = [
  {
    id: "fmb-clube",
    title: "Confira ofertas do clube para você",
    subtitle: "Economize em cada pedido",
    targetUrl: "/conta/creditos",
    badgeText: "CLUBE",
    actionText: "Clube >",
  },
  {
    id: "fmb-gourmet",
    title: "Experiência diferenciada",
    subtitle: "Alta gastronomia e chefs",
    targetUrl: "/gastronomia",
    badgeText: "GOURMET",
    actionText: "Gourmet >",
  },
  {
    id: "fmb-corridas",
    title: "Peça corridas e entregas rápidas",
    subtitle: "Mobilidade urbana taxa fixa",
    targetUrl: "/mobilidade",
    badgeText: "WAESY GO",
    actionText: "Corridas >",
  },
  {
    id: "fmb-turbo",
    title: "Burguer com entrega grátis",
    subtitle: "Hamburguerias da sua região",
    targetUrl: "/gastronomia",
    badgeText: "TURBO",
    actionText: "Pedir agora",
  },
];

const DEFAULT_COLORS = [
  "bg-primary",
  "bg-warning-strong",
  "bg-destructive",
  "bg-success",
  "bg-foreground",
];

function resolveMiniBannerIcon(iconName?: string | null, fallbackId?: string) {
  const map: Record<string, any> = {
    Ticket,
    Sparkle,
    CookingPot,
    Car,
    Hamburger,
    Tag,
    Storefront,
  };
  if (iconName && map[iconName]) return map[iconName];
  if (fallbackId?.includes("clube")) return Ticket;
  if (fallbackId?.includes("gourmet")) return CookingPot;
  if (fallbackId?.includes("corrida") || fallbackId?.includes("go")) return Car;
  if (fallbackId?.includes("turbo") || fallbackId?.includes("burg")) return Hamburger;
  return Sparkle;
}

export type FeatureMiniBannersRailProps = IFoodFeatureMiniBannersRailProps;

export function IFoodFeatureMiniBannersRail({
  title = "No Waesy também tem",
  subtitle,
  items,
  allowDemoFallback = false,
  className,
}: IFoodFeatureMiniBannersRailProps) {
  const brandScope = useBrandedAppScope();
  const resolvedItems =
    items && items.length > 0 ? items : allowDemoFallback ? DEFAULT_MINI_BANNERS : [];
  if (resolvedItems.length === 0) return null;

  return (
    <section
      aria-label={title || "Destaques Especiais"}
      className={cn("w-full space-y-2 py-1", className)}
      data-testid="ifood-feature-mini-banners-rail"
    >
      {title && (
        <div className="px-3 sm:px-4 flex items-center justify-between">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-foreground tracking-tight leading-tight">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-muted-foreground line-clamp-1">{subtitle}</p>
            )}
          </div>
        </div>
      )}

      {/* Trilho Snap-Scroll de Mini Banners Verticais */}
      <div className="flex items-center gap-3 overflow-x-auto scroll-area-carousel no-scrollbar px-3 sm:px-4 snap-x snap-mandatory">
        {resolvedItems.map((item, index) => {
          const fallbackColor = DEFAULT_COLORS[index % DEFAULT_COLORS.length];
          const hasCustomBg = Boolean(item.bgColor && item.bgColor.trim());
          const IconComponent = resolveMiniBannerIcon(item.iconName, item.id);
          const cleanAction = (item.actionText || item.title || "Conferir").replace(/\s*>\s*$/, "");
          const safeBrandedHref = brandScope.isBrandedApp
            ? sanitizeBrandedAppHref(item.targetUrl, { storeSlug: brandScope.storeSlug })
            : null;
          const cardClass = cn(
            "w-36 sm:w-40 h-48 sm:h-52 rounded-2xl p-3 flex flex-col justify-between shrink-0 snap-start overflow-hidden relative group transition-transform duration-200 active:scale-95 cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring text-left",
            !hasCustomBg && fallbackColor,
          );
          const cardStyle = hasCustomBg ? { backgroundColor: item.bgColor! } : undefined;
          const innerCard = (
            <>
              {/* Topo do Card: Badge + Título */}
              <div className="z-10 space-y-1">
                {item.badgeText && (
                  <span className="inline-block px-2 py-1 rounded-full bg-neutral-950/85 border border-neutral-800 text-neutral-50 text-2xs font-extrabold uppercase tracking-wider">
                    {item.badgeText}
                  </span>
                )}
                {item.showText !== false && (
                  <>
                    <h3 className="text-sm font-extrabold text-primary-foreground leading-snug line-clamp-2">
                      {item.title}
                    </h3>
                    {item.subtitle && (
                      <p className="text-xs text-primary-foreground/90 line-clamp-1">{item.subtitle}</p>
                    )}
                  </>
                )}
              </div>

              {/* Imagem Central/Inferior com Aspecto Recortado */}
              {item.imageUrl && (
                <div className="absolute inset-0 flex items-end justify-center pointer-events-none overflow-hidden">
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    loading="lazy"
                    className="w-full h-32 object-contain object-bottom transform group-hover:scale-105 transition-transform duration-300"
                    onError={(e) => {
                      (e.currentTarget as HTMLElement).style.display = "none";
                    }}
                  />
                </div>
              )}

              {/* Minifaixa Inferior Canônica */}
              <div className="z-10 mt-auto pt-2 flex items-center">
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-neutral-950/90 border border-neutral-800 text-neutral-50 text-xs font-bold leading-none group-hover:bg-neutral-950 transition-colors max-w-full">
                  {item.iconUrl ? (
                    <img
                      src={item.iconUrl}
                      alt=""
                      className="size-4 object-contain rounded-xs shrink-0"
                      onError={(e) => {
                        (e.currentTarget as HTMLElement).style.display = "none";
                      }}
                    />
                  ) : (
                    <IconComponent size={14} weight="fill" className="shrink-0 text-neutral-100" />
                  )}
                  <span className="truncate">{cleanAction}</span>
                  <CaretRight size={12} weight="bold" className="shrink-0 text-neutral-300" />
                </span>
              </div>
            </>
          );

          if (brandScope.isBrandedApp) {
            if (safeBrandedHref) {
              return (
                <a key={item.id} href={safeBrandedHref} className={cardClass} style={cardStyle}>
                  {innerCard}
                </a>
              );
            }
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => brandScope.onOpenCatalog?.()}
                className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", cardClass)}
                style={cardStyle}
              >
                {innerCard}
              </button>
            );
          }

          return (
            <Link
              key={item.id}
              to={item.targetUrl as any}
              className={cardClass}
              style={cardStyle}
            >
              {innerCard}
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export const FeatureMiniBannersRail = IFoodFeatureMiniBannersRail;
