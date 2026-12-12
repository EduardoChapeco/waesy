import { createContext, useContext, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface PlatformBrandData {
  platform_name?: string | null;
  logo_url?: string | null;
  favicon_url?: string | null;
  show_name?: boolean | null;
  show_logo?: boolean | null;
}

const PlatformBrandContext = createContext<PlatformBrandData | null>(null);

export function PlatformBrandProvider({
  value,
  children,
}: {
  value: PlatformBrandData | null | undefined;
  children: ReactNode;
}) {
  return (
    <PlatformBrandContext.Provider value={value || null}>
      {children}
    </PlatformBrandContext.Provider>
  );
}

export function usePlatformBrandSettings(override?: PlatformBrandData | null): PlatformBrandData {
  const rootBrand = useContext(PlatformBrandContext);

  if (!override) {
    return rootBrand || { platform_name: "Waesy", logo_url: null, show_name: true, show_logo: true };
  }
  return {
    platform_name: override.platform_name || rootBrand?.platform_name || "Waesy",
    logo_url: override.logo_url !== undefined ? override.logo_url : rootBrand?.logo_url || null,
    favicon_url: override.favicon_url !== undefined ? override.favicon_url : rootBrand?.favicon_url || null,
    show_name: override.show_name !== undefined ? override.show_name : rootBrand?.show_name !== false,
    show_logo: override.show_logo !== undefined ? override.show_logo : rootBrand?.show_logo !== false,
  };
}

export interface PlatformBrandMarkProps {
  brand?: PlatformBrandData | null;
  subtitle?: string | null;
  size?: "sm" | "md";
  hideNameOnMobile?: boolean;
  className?: string;
}

/**
 * Componente Canônico de Identidade da Plataforma.
 * Alimentado 100% pelo Admin Master (/admin-master/marca -> platform_brand_settings via __root__).
 * Respeita logo_url, show_logo, show_name e platform_name em todas as telas da plataforma.
 */
export function PlatformBrandMark({
  brand: brandOverride,
  subtitle,
  size = "md",
  hideNameOnMobile = false,
  className,
}: PlatformBrandMarkProps) {
  const brand = usePlatformBrandSettings(brandOverride);
  const [imgError, setImgError] = useState(false);

  const platformName = (brand.platform_name || "Waesy").trim();
  const logoUrl = typeof brand.logo_url === "string" ? brand.logo_url.trim() : "";
  const canRenderLogoImg = brand.show_logo !== false && Boolean(logoUrl) && !imgError;
  const shouldRenderName = brand.show_name !== false || !canRenderLogoImg;

  return (
    <div className={cn("inline-flex items-center gap-3 min-w-0", className)}>
      {canRenderLogoImg ? (
        <img
          src={logoUrl}
          alt={platformName}
          onError={() => setImgError(true)}
          className={cn(
            "w-auto object-contain shrink-0 select-none",
            size === "sm" ? "h-7 max-w-28" : "h-8 max-w-36",
          )}
        />
      ) : brand.show_logo !== false ? (
        <span
          aria-hidden="true"
          className={cn(
            "rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-bold tracking-tight shrink-0 select-none",
            size === "sm" ? "size-8 text-xs" : "size-9 text-sm",
          )}
        >
          {platformName.slice(0, 1).toUpperCase()}
        </span>
      ) : null}

      {shouldRenderName && (
        <div className={cn("flex flex-col min-w-0", hideNameOnMobile && "hidden sm:flex")}>
          <span
            className={cn(
              "font-semibold tracking-tight text-foreground leading-none truncate",
              size === "sm" ? "text-sm" : "text-base",
            )}
          >
            {platformName}
          </span>
          {subtitle && (
            <span className="text-xs text-muted-foreground font-medium leading-tight truncate mt-1">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
