import * as React from "react";
import { useState } from "react";
import {
  CheckCircle2,
  Copy,
  Check,
  ExternalLink,
  QrCode,
  Instagram,
  MessageSquare,
  Globe,
  ShoppingBag,
  Youtube,
  Music2,
  Phone,
  MapPin,
  Calendar,
  SlidersHorizontal,
  Link2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { sanitizeBrandedAppHref } from "@/lib/branded-app-links";
import { useBrandedAppScope } from "@/lib/branded-app-scope-context";
import {
  resolveAvatarShapeClass,
  resolveMediaFitClass,
  resolveMediaVisualProps,
  type AvatarShapeOption,
  type MediaObjectFitOption,
} from "@/lib/builder/media-styling-utils";
import type { OmniBlockStyling } from "@/types/omni-builder";

export interface BiolinkSocialLinks {
  instagram?: string;
  whatsapp?: string;
  tiktok?: string;
  youtube?: string;
  website?: string;
}

export interface BiolinkProfileProps {
  avatarUrl?: string;
  avatarShape?: AvatarShapeOption;
  avatarObjectFit?: MediaObjectFitOption;
  coverUrl?: string;
  name?: string;
  displayName?: string;
  handle?: string;
  bio?: string;
  isVerified?: boolean;
  verified?: boolean;
  socialLinks?: BiolinkSocialLinks;
  design_tokens?: Partial<OmniBlockStyling>;
}

function normalizeSocialHref(key: keyof BiolinkSocialLinks, raw?: string): string | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (key === "whatsapp") {
    const digits = trimmed.replace(/\D/g, "");
    if (!digits) return null;
    const intl = digits.length <= 11 ? `55${digits}` : digits;
    return `https://wa.me/${intl}`;
  }
  if (key === "instagram") {
    return `https://instagram.com/${trimmed.replace(/^@/, "")}`;
  }
  if (key === "tiktok") {
    return `https://tiktok.com/@${trimmed.replace(/^@/, "")}`;
  }
  if (key === "youtube") {
    return trimmed.startsWith("@") ? `https://youtube.com/${trimmed}` : `https://youtube.com/@${trimmed}`;
  }
  return `https://${trimmed}`;
}

export function BiolinkProfileSection({
  avatarUrl = "",
  avatarShape,
  avatarObjectFit,
  coverUrl = "",
  name,
  displayName,
  handle = "@studiomaria",
  bio = "Arquitetura de interiores, consultoria e projetos autorais. Transformando espaços em refúgios.",
  isVerified,
  verified,
  socialLinks,
  design_tokens,
}: BiolinkProfileProps) {
  const resolvedName = name || displayName || "Studio Maria & Co.";
  const resolvedVerified = isVerified ?? verified ?? true;
  const cleanAvatar = typeof avatarUrl === "string" ? avatarUrl.trim() : "";
  const cleanCover = typeof coverUrl === "string" ? coverUrl.trim() : "";
  const initial = resolvedName.trim().charAt(0).toUpperCase() || "W";
  const resolvedShapeClass = resolveAvatarShapeClass(
    avatarShape || (design_tokens?.mediaShape as AvatarShapeOption | undefined) || "circle",
  );
  const resolvedAvatarFitClass = resolveMediaFitClass(
    avatarObjectFit || design_tokens?.mediaObjectFit,
    "cover",
  );
  const mediaVisuals = resolveMediaVisualProps(design_tokens, {
    defaultShape: "circle",
    defaultFit: "cover",
    defaultItemBorder: true,
    defaultItemBackgroundMode: "filled",
  });

  const activeSocials = (
    [
      {
        key: "instagram" as const,
        label: "Instagram",
        href: normalizeSocialHref("instagram", socialLinks?.instagram),
        icon: Instagram,
      },
      {
        key: "whatsapp" as const,
        label: "WhatsApp",
        href: normalizeSocialHref("whatsapp", socialLinks?.whatsapp),
        icon: MessageSquare,
      },
      {
        key: "tiktok" as const,
        label: "TikTok",
        href: normalizeSocialHref("tiktok", socialLinks?.tiktok),
        icon: Music2,
      },
      {
        key: "youtube" as const,
        label: "YouTube",
        href: normalizeSocialHref("youtube", socialLinks?.youtube),
        icon: Youtube,
      },
      {
        key: "website" as const,
        label: "Site oficial",
        href: normalizeSocialHref("website", socialLinks?.website),
        icon: Globe,
      },
    ] as const
  ).filter((item): item is typeof item & { href: string } => Boolean(item.href));

  return (
    <section className="py-6 flex flex-col items-center text-center max-w-md mx-auto px-4 space-y-4 select-none">
      {cleanCover && (
        <div className="w-full h-28 rounded-xl overflow-hidden border border-border/60 bg-muted">
          <img
            src={cleanCover}
            alt={`Capa de ${resolvedName}`}
            style={mediaVisuals.imgStyle}
            className={cn("size-full object-cover", mediaVisuals.effectClass)}
          />
        </div>
      )}

      <div className={cn("relative", cleanCover && "-mt-12")}>
        <div
          data-avatar-shape={avatarShape || design_tokens?.mediaShape || "circle"}
          style={mediaVisuals.hasItemBorder ? mediaVisuals.itemSurfaceStyle : undefined}
          className={cn(
            "size-24 overflow-hidden flex items-center justify-center text-xl font-bold text-primary",
            resolvedShapeClass,
            mediaVisuals.hasItemBorder
              ? "border-2 border-background ring-2 ring-primary/25"
              : "border-0",
            mediaVisuals.isTransparentItem ? "bg-transparent" : "bg-muted",
          )}
        >
          {cleanAvatar ? (
            <img
              src={cleanAvatar}
              alt={resolvedName}
              style={mediaVisuals.imgStyle}
              className={cn("size-full", resolvedAvatarFitClass, mediaVisuals.effectClass)}
            />
          ) : (
            <span>{initial}</span>
          )}
        </div>
        {resolvedVerified && (
          <div
            title="Perfil verificado"
            className="absolute bottom-0 right-0 bg-primary text-primary-foreground p-1 rounded-full"
          >
            <CheckCircle2 className="size-4 fill-current" />
          </div>
        )}
      </div>

      <div className="space-y-1">
        <h1 className="text-lg font-bold text-foreground flex items-center justify-center gap-2">
          <span>{resolvedName}</span>
        </h1>
        {handle && <span className="text-xs font-mono text-muted-foreground block">{handle}</span>}
        {bio && (
          <p className="text-xs text-muted-foreground leading-relaxed pt-1 max-w-xs mx-auto whitespace-pre-line break-words">
            {bio}
          </p>
        )}
      </div>

      {activeSocials.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {activeSocials.map((social) => {
            const Icon = social.icon;
            return (
              <a
                key={social.key}
                href={social.href}
                target="_blank"
                rel="noreferrer"
                aria-label={social.label}
                title={social.label}
                className="size-11 min-h-11 min-w-11 rounded-full border border-border bg-card hover:bg-muted text-foreground flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon className="size-4" />
              </a>
            );
          })}
        </div>
      )}
    </section>
  );
}

export interface BiolinkLinkItem {
  id: string;
  title?: string;
  label?: string;
  subtitle?: string;
  sublabel?: string;
  url?: string;
  href?: string;
  actionType?: "url" | "whatsapp" | "pix" | "catalog";
  icon?: string;
  badge?: string;
  isHighlight?: boolean;
  backgroundImageUrl?: string;
  buttonStyle?: "solid" | "outline" | "glass" | "gradient" | "image";
  fontFamily?: string;
  textColor?: string;
  borderColor?: string;
  borderWidth?: "0" | "1" | "2" | "4";
  borderRadius?: "pill" | "squircle" | "square";
}

export interface BiolinkActionButtonsProps {
  links?: BiolinkLinkItem[];
  storeData?: any;
  design_tokens?: Partial<OmniBlockStyling>;
}

function renderBiolinkIcon(iconName?: string) {
  switch (iconName) {
    case "whatsapp":
      return <MessageSquare className="size-4 shrink-0" />;
    case "instagram":
      return <Instagram className="size-4 shrink-0" />;
    case "catalog":
    case "shopping":
      return <ShoppingBag className="size-4 shrink-0" />;
    case "pix":
    case "qr":
      return <QrCode className="size-4 shrink-0" />;
    case "phone":
      return <Phone className="size-4 shrink-0" />;
    case "location":
    case "map":
      return <MapPin className="size-4 shrink-0" />;
    case "calendar":
      return <Calendar className="size-4 shrink-0" />;
    case "sparkles":
      return <SlidersHorizontal className="size-4 shrink-0" />;
    case "globe":
      return <Globe className="size-4 shrink-0" />;
    case "link":
      return <Link2 className="size-4 shrink-0" />;
    default:
      return null;
  }
}

export function BiolinkActionButtonsSection({
  links,
  storeData,
  design_tokens,
}: BiolinkActionButtonsProps) {
  const brandScope = useBrandedAppScope();
  const cleanStorePhone = (storeData?.phone || "").replace(/\D/g, "");
  const intlStorePhone =
    cleanStorePhone.length <= 11 && cleanStorePhone.length > 0
      ? `55${cleanStorePhone}`
      : cleanStorePhone;

  const resolvedLinks = React.useMemo(() => {
    const defaultList: BiolinkLinkItem[] = [
      {
        id: "l1",
        title: "Conheça Nosso Catálogo",
        url: "/catalogo",
        actionType: "catalog",
        icon: "catalog",
        badge: "Destaque",
        isHighlight: true,
      },
      { id: "l2", title: "Sobre Nossa Empresa", url: "/sobre", actionType: "url", icon: "globe" },
      ...(intlStorePhone
        ? [
            {
              id: "l3",
              title: "Fale Diretamente no WhatsApp",
              url: `https://wa.me/${intlStorePhone}`,
              actionType: "whatsapp" as const,
              icon: "whatsapp",
            },
          ]
        : []),
    ];

    const targetList = links && links.length > 0 ? links : defaultList;

    return targetList.map((raw, idx) => {
      const displayTitle = (raw.title || raw.label || "").trim() || `Link ${idx + 1}`;
      const displaySubtitle = (raw.subtitle || raw.sublabel || "").trim();
      let resolvedUrl = (raw.url || raw.href || "").trim();
      if (resolvedUrl.includes("5549999999999")) {
        resolvedUrl = intlStorePhone ? `https://wa.me/${intlStorePhone}` : "#";
      } else if (raw.actionType === "whatsapp" && resolvedUrl && !/^https?:\/\//i.test(resolvedUrl)) {
        const digits = resolvedUrl.replace(/\D/g, "");
        resolvedUrl = digits ? `https://wa.me/${digits.length <= 11 ? `55${digits}` : digits}` : "#";
      } else if (raw.actionType === "catalog" && !resolvedUrl) {
        resolvedUrl = "/catalogo";
      } else if (raw.actionType === "pix" && !resolvedUrl) {
        resolvedUrl = "#pix";
      } else if (!resolvedUrl) {
        resolvedUrl = "#";
      }

      return {
        ...raw,
        id: raw.id || `btn_${idx}`,
        title: displayTitle,
        subtitle: displaySubtitle,
        url: resolvedUrl,
      };
    });
  }, [links, intlStorePhone]);

  return (
    <section className="py-2 max-w-md mx-auto px-4 w-full space-y-3">
      {resolvedLinks.map((link) => {
        const radiusClass =
          link.borderRadius === "pill"
            ? "rounded-full"
            : link.borderRadius === "square"
              ? "rounded-none"
              : "rounded-xl";

        const styleMode =
          link.buttonStyle ||
          (link.backgroundImageUrl ? "image" : link.isHighlight ? "solid" : "outline");

        const variantClass =
          styleMode === "solid"
            ? "bg-primary text-primary-foreground border-primary hover:opacity-95"
            : styleMode === "glass"
              ? "bg-card/70 backdrop-blur-md text-foreground border-border/70 hover:bg-card/90"
              : styleMode === "gradient"
                ? "bg-primary text-primary-foreground border-primary/40 hover:opacity-95"
                : styleMode === "image"
                  ? "bg-foreground text-background border-border/60 overflow-hidden"
                  : "bg-card text-foreground border-border/80 hover:bg-muted/60 hover:border-primary/40";

        const inlineStyle: React.CSSProperties = {
          fontFamily:
            link.fontFamily && link.fontFamily !== "inherit" ? link.fontFamily : undefined,
          color: link.textColor || undefined,
          borderColor: link.borderColor || undefined,
          borderWidth:
            link.borderWidth && link.borderWidth !== "0" ? `${link.borderWidth}px` : undefined,
          ...(styleMode === "gradient"
            ? {
                backgroundImage:
                  "linear-gradient(135deg, var(--primary) 0%, color-mix(in srgb, var(--primary) 65%, var(--foreground)) 100%)",
              }
            : {}),
          ...(link.backgroundImageUrl
            ? {
                backgroundImage: `url("${link.backgroundImageUrl}")`,
                backgroundSize: design_tokens?.mediaObjectFit || "cover",
                backgroundPosition: "center",
                backgroundRepeat: "no-repeat",
              }
            : {}),
        };

        const safeBrandedHref = brandScope.isBrandedApp
          ? sanitizeBrandedAppHref(link.url, { storeSlug: brandScope.storeSlug })
          : link.url;
        const isExternal = Boolean(safeBrandedHref && /^https?:\/\//i.test(safeBrandedHref));
        const iconNode = renderBiolinkIcon(
          link.icon || (link.actionType && link.actionType !== "url" ? link.actionType : undefined),
        );
        const btnClass = cn(
          "relative w-full min-h-12 px-5 py-3 flex items-center justify-between gap-3 text-xs font-bold transition-colors duration-200 motion-reduce:transition-none shadow-2xs group cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          radiusClass,
          variantClass,
        );
        const btnContent = (
          <>
            {link.backgroundImageUrl && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-foreground/45"
              />
            )}
            <div className="relative z-10 flex items-center gap-3 min-w-0 text-left">
              {iconNode}
              <div className="min-w-0">
                <span className="block truncate">{link.title}</span>
                {link.subtitle && (
                  <span className="block text-2xs font-normal opacity-80 truncate">
                    {link.subtitle}
                  </span>
                )}
              </div>
            </div>
            <div className="relative z-10 flex items-center gap-2 shrink-0">
              {link.badge && (
                <Badge
                  variant="secondary"
                  className={cn(
                    "text-2xs px-2 py-0",
                    (styleMode === "solid" || styleMode === "gradient" || link.backgroundImageUrl) &&
                      "bg-background/20 text-current border-0",
                  )}
                >
                  {link.badge}
                </Badge>
              )}
              <ExternalLink className="size-3.5 opacity-70 group-hover:opacity-100 transition-opacity" />
            </div>
          </>
        );

        if (brandScope.isBrandedApp && !safeBrandedHref) {
          return (
            <button
              key={link.id}
              type="button"
              onClick={() => {
                if (link.url === "/sobre") {
                  brandScope.onNavigateTab?.("empresa");
                } else {
                  brandScope.onOpenCatalog?.();
                }
              }}
              style={inlineStyle}
              className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", btnClass)}
            >
              {btnContent}
            </button>
          );
        }

        return (
          <a
            key={link.id}
            href={safeBrandedHref || "#"}
            target={isExternal ? "_blank" : undefined}
            rel={isExternal ? "noreferrer" : undefined}
            style={inlineStyle}
            className={btnClass}
          >
            {btnContent}
          </a>
        );
      })}
    </section>
  );
}

export interface BiolinkPixCardProps {
 pixKey?: string;
 pixKeyType?: string; // CPF, CNPJ, E-mail, Telefone, Aleatória
 beneficiaryName?: string;
 bankName?: string;
}

export function BiolinkPixCardSection({
 pixKey = "contato@studiomaria.com.br",
 pixKeyType = "Chave E-mail",
 beneficiaryName = "Studio Maria Arquitetura LTDA",
 bankName = "Banco Inter / Waesy Pay",
}: BiolinkPixCardProps) {
 const [copied, setCopied] = useState(false);

 const handleCopy = () => {
 navigator.clipboard.writeText(pixKey);
 setCopied(true);
 setTimeout(() => setCopied(false), 2000);
 };

 return (
 <section className="py-4 max-w-md mx-auto px-4 w-full">
 <div className="p-5 rounded-lg border border-border/80 bg-card space-y-4 shadow-2xs text-center">
 <div className="flex items-center justify-center gap-2 text-xs font-semibold text-muted-foreground uppercase">
 <QrCode className="size-4 text-primary" />
 <span>Pagamento Instantâneo Pix</span>
 </div>

 <div className="space-y-1">
 <p className="text-sm font-bold text-foreground">{beneficiaryName}</p>
 <span className="text-2xs text-muted-foreground">{bankName}</span>
 </div>

 <div className="p-3 rounded-lg bg-muted/50 border border-border/60 flex items-center justify-between gap-2">
 <div className="text-left min-w-0 flex-1">
 <span className="text-2xs text-muted-foreground block font-mono">{pixKeyType}</span>
 <span className="text-xs font-mono font-bold text-foreground truncate block">{pixKey}</span>
 </div>

 <Button
 type="button"
 size="sm"
 onClick={handleCopy}
 className="h-8 rounded-lg font-bold text-2xs gap-2 bg-primary text-primary-foreground cursor-pointer shrink-0 min-h-11 sm:min-h-0"
 >
 {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
 <span>{copied ? "Copiado!" : "Copiar"}</span>
 </Button>
 </div>
 </div>
 </section>
 );
}
