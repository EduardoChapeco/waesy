import * as React from "react";
import {
  ShieldCheck,
  Truck,
  Lock,
  RotateCcw,
  CreditCard,
  Award,
  SlidersHorizontal,
  CheckCircle2,
  Clock,
  HeartHandshake,
  ExternalLink,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import {
  resolveDesktopGridColumnsClass,
  resolveMediaVisualProps,
  resolveVerifiedStoreSeals,
} from "@/lib/builder/media-styling-utils";
import { isSafeBuilderHref } from "@/lib/builder/safe-href";
import type { OmniBlockStyling } from "@/types/omni-builder";

export interface TrustBadgeItem {
  id?: string;
  icon?: string;
  imageUrl?: string;
  logoUrl?: string;
  alt?: string;
  href?: string;
  linkUrl?: string;
  source_url?: string;
  title?: string;
  label?: string;
  description?: string;
  subtitle?: string;
  desc?: string;
  isAuditedDbSeal?: boolean;
}

interface TrustBadgesProps {
  title?: string;
  subtitle?: string;
  layout?: "grid" | "carousel" | "marquee" | "mosaic" | "list";
  desktopColumns?: number;
  showVerifiedCnpj?: boolean;
  showVerifiedWaesy?: boolean;
  badges?: TrustBadgeItem[];
  cards?: TrustBadgeItem[];
  storeData?: Record<string, any> | null;
  content?: {
    title?: string;
    subtitle?: string;
    layout?: "grid" | "carousel" | "marquee" | "mosaic" | "list";
    desktopColumns?: number;
    showVerifiedCnpj?: boolean;
    showVerifiedWaesy?: boolean;
    badges?: TrustBadgeItem[];
    cards?: TrustBadgeItem[];
    items?: TrustBadgeItem[];
  };
  design_tokens?: Partial<OmniBlockStyling> & { className?: string };
}

const DEFAULT_FALLBACK_BADGES: TrustBadgeItem[] = [
  { id: "tb-def-1", icon: "shield", title: "Atendimento Local", description: "Comércio e serviços da sua cidade" },
  { id: "tb-def-2", icon: "truck", title: "Frete Expresso", description: "Entrega rápida e rastreada" },
  { id: "tb-def-3", icon: "return", title: "Troca Fácil", description: "Garantia transparente sem burocracia" },
  { id: "tb-def-4", icon: "award", title: "Qualidade Verificada", description: "Identidade comercial confirmada" },
];

export function TrustBadges({
  title,
  subtitle,
  layout,
  desktopColumns,
  showVerifiedCnpj,
  showVerifiedWaesy,
  badges: directBadges,
  cards: directCards,
  storeData,
  content,
  design_tokens,
}: TrustBadgesProps) {
  const sectionTitle = title ?? content?.title;
  const sectionSubtitle = subtitle ?? content?.subtitle;

  const explicitList =
    content?.badges ??
    directBadges ??
    content?.cards ??
    directCards ??
    content?.items;

  const rawList = Array.isArray(explicitList) ? explicitList : DEFAULT_FALLBACK_BADGES;

  const userBadges = rawList
    .map((item, idx) => {
      const legacyUrlIcon =
        typeof item.icon === "string" && (item.icon.startsWith("http") || item.icon.startsWith("/"))
          ? item.icon.trim()
          : "";
      const resolvedImageUrl = String(item.imageUrl || item.logoUrl || legacyUrlIcon || "").trim();
      const resolvedHref = String(item.href || item.linkUrl || item.source_url || "").trim();
      const resolvedTitle = String(item.title || item.label || "").trim();
      const resolvedDescription = String(item.description || item.subtitle || item.desc || "").trim();
      const resolvedAlt = String(item.alt || resolvedTitle || `Selo ${idx + 1}`).trim();
      return {
        id: item.id || `tb_${idx}`,
        icon: item.icon || "shield",
        imageUrl: resolvedImageUrl,
        alt: resolvedAlt,
        href: resolvedHref && isSafeBuilderHref(resolvedHref) ? resolvedHref : "",
        title: resolvedTitle,
        description: resolvedDescription,
        isAuditedDbSeal: Boolean(item.isAuditedDbSeal),
      };
    })
    .filter((item) => item.imageUrl.length > 0 || item.title.length > 0 || item.description.length > 0);

  const verifiedDbSeals = resolveVerifiedStoreSeals(storeData, {
    showVerifiedCnpj: Boolean(showVerifiedCnpj ?? content?.showVerifiedCnpj),
    showVerifiedWaesy: Boolean(showVerifiedWaesy ?? content?.showVerifiedWaesy),
  }).map((seal) => ({
    id: seal.id,
    icon: seal.icon,
    imageUrl: "",
    alt: seal.title,
    href: "",
    title: seal.title,
    description: seal.description,
    isAuditedDbSeal: true,
  }));

  const badges = [...verifiedDbSeals, ...userBadges];

  const activeLayout =
    design_tokens?.layoutVariant || layout || content?.layout || "grid";
  const resolvedColumns =
    design_tokens?.gridColumns ?? desktopColumns ?? content?.desktopColumns ?? 4;

  const visuals = resolveMediaVisualProps(design_tokens, {
    defaultShape: "original",
    defaultFit: "contain",
    defaultSize: "md",
    defaultItemBorder: true,
    defaultItemBackgroundMode: "filled",
  });

  const getIcon = (iconName: string) => {
    switch ((iconName || "").toLowerCase()) {
      case "shield":
      case "shieldcheck":
        return <ShieldCheck className="size-8 text-primary" />;
      case "truck":
        return <Truck className="size-8 text-primary" />;
      case "lock":
        return <Lock className="size-8 text-primary" />;
      case "return":
      case "rotate":
      case "rotate-ccw":
        return <RotateCcw className="size-8 text-primary" />;
      case "card":
      case "creditcard":
        return <CreditCard className="size-8 text-primary" />;
      case "award":
        return <Award className="size-8 text-primary" />;
      case "sparkles":
        return <SlidersHorizontal className="size-8 text-primary" />;
      case "clock":
        return <Clock className="size-8 text-primary" />;
      case "check":
        return <CheckCircle2 className="size-8 text-primary" />;
      case "support":
        return <HeartHandshake className="size-8 text-primary" />;
      default:
        return <ShieldCheck className="size-8 text-primary" />;
    }
  };

  const renderBadgeCard = (badge: (typeof badges)[number], isRow = false) => {
    const isExternal = Boolean(badge.href && /^https?:\/\//i.test(badge.href));
    const cardBody = (
      <div
        style={visuals.itemSurfaceStyle}
        className={cn(
          "group flex gap-4 p-4 rounded-xl transition-colors duration-200 motion-reduce:transition-none h-full",
          visuals.itemSurfaceClass,
          visuals.hasItemBorder && "hover:border-primary/40",
          isRow ? "flex-row items-center text-left" : "flex-col items-center justify-center text-center",
        )}
      >
        {badge.imageUrl ? (
          <div
            className={cn(
              "overflow-hidden flex items-center justify-center shrink-0",
              visuals.sizeClass,
              visuals.shapeClass,
              !visuals.isTransparentItem && "bg-muted/30 p-2",
            )}
          >
            <img
              src={badge.imageUrl}
              alt={badge.alt}
              style={visuals.imgStyle}
              loading="lazy"
              className={cn("size-full", visuals.fitClass, visuals.effectClass)}
            />
          </div>
        ) : (
          <div
            className={cn(
              "p-3 shrink-0 flex items-center justify-center",
              visuals.shapeClass,
              visuals.isTransparentItem ? "bg-transparent" : "bg-muted/60",
              visuals.effectClass,
            )}
            style={visuals.imgStyle}
          >
            {getIcon(badge.icon)}
          </div>
        )}
        {(badge.title || badge.description) && (
          <div className="min-w-0">
            {badge.title && (
              <h4 className="font-bold text-sm sm:text-base tracking-tight text-foreground inline-flex items-center gap-1">
                <span>{badge.title}</span>
                {badge.href && (
                  <ExternalLink className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />
                )}
              </h4>
            )}
            {badge.description && (
              <p className="text-xs leading-relaxed text-muted-foreground mt-1">
                {badge.description}
              </p>
            )}
          </div>
        )}
      </div>
    );

    if (badge.href) {
      return (
        <a
          key={badge.id}
          href={badge.href}
          target={isExternal ? "_blank" : undefined}
          rel={isExternal ? "noopener noreferrer" : undefined}
          aria-label={badge.title || badge.alt}
          className="block h-full min-h-11 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {cardBody}
        </a>
      );
    }

    return (
      <div key={badge.id} className="h-full">
        {cardBody}
      </div>
    );
  };

  return (
    <div
      className={cn("w-full py-10 px-4", design_tokens?.className)}
      style={{
        backgroundColor: design_tokens?.backgroundColor,
        color: design_tokens?.textColor,
      }}
    >
      <div className="max-w-6xl mx-auto space-y-6">
        {(sectionTitle || sectionSubtitle) && (
          <div className="text-center max-w-2xl mx-auto space-y-2">
            {sectionTitle && (
              <h3 className="text-2xl font-bold tracking-tight text-foreground">{sectionTitle}</h3>
            )}
            {sectionSubtitle && (
              <p className="text-sm text-muted-foreground">{sectionSubtitle}</p>
            )}
          </div>
        )}

        {badges.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/70 p-6 text-center text-sm text-muted-foreground">
            Nenhum selo ou logo configurado. Adicione logotipos, certificações ou parceiros na aba Conteúdo.
          </div>
        ) : activeLayout === "list" ? (
          <div className={cn("max-w-3xl mx-auto flex flex-col", visuals.gapClass)}>
            {badges.map((badge) => renderBadgeCard(badge, true))}
          </div>
        ) : activeLayout === "marquee" ? (
          <div className="waesy-marquee-container relative w-full overflow-hidden py-2">
            <div className={cn("waesy-marquee-track flex w-max items-stretch", visuals.gapClass)}>
              {[...badges, ...badges].map((badge, idx) => (
                <div key={`${badge.id}-mq-${idx}`} className="w-56 shrink-0">
                  {renderBadgeCard(badge)}
                </div>
              ))}
            </div>
          </div>
        ) : activeLayout === "carousel" ? (
          <Carousel opts={{ align: "start", loop: badges.length > 2 }} className="w-full relative">
            <CarouselContent className="-ml-4">
              {badges.map((badge) => (
                <CarouselItem key={badge.id} className="pl-4 sm:basis-1/2 lg:basis-1/4">
                  {renderBadgeCard(badge)}
                </CarouselItem>
              ))}
            </CarouselContent>
            <div className="hidden md:block">
              <CarouselPrevious className="-left-4 bg-background border-border" />
              <CarouselNext className="-right-4 bg-background border-border" />
            </div>
          </Carousel>
        ) : activeLayout === "mosaic" ? (
          <div className={cn("grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3", visuals.gapClass)}>
            {badges.map((badge, idx) => (
              <div key={badge.id} className={idx === 0 && badges.length >= 2 ? "sm:col-span-2" : ""}>
                {renderBadgeCard(badge, idx === 0 && badges.length >= 2)}
              </div>
            ))}
          </div>
        ) : (
          <div className={cn("grid", visuals.gapClass, resolveDesktopGridColumnsClass(resolvedColumns, 4))}>
            {badges.map((badge) => renderBadgeCard(badge))}
          </div>
        )}
      </div>
    </div>
  );
}
