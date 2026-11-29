import { cn } from "@/lib/utils";
import { Store } from "lucide-react";
import { resolveMediaVisualProps } from "@/lib/builder/media-styling-utils";
import type { OmniBlockStyling } from "@/types/omni-builder";

interface StoreHeroData {
  name?: string;
  slug?: string;
  description?: string;
  logo_url?: string;
  cover_url?: string;
}

interface StoreProfileHeroProps {
  show_description?: boolean;
  show_logo?: boolean;
  show_cover?: boolean;
  layout?: "centered" | "left" | "instagram";
  design_tokens?: Partial<OmniBlockStyling> & { className?: string };
  storeData?: StoreHeroData;
  transient_data?: {
    store_hero?: StoreHeroData;
  };
}

export function StoreProfileHero({
  show_description,
  show_logo,
  show_cover,
  layout,
  design_tokens,
  storeData,
  transient_data,
}: StoreProfileHeroProps) {
  const store = storeData ?? transient_data?.store_hero;
  const resolvedLayout = layout ?? "centered";
  const showLogo = show_logo !== false;
  const showCover = show_cover !== false;
  const showDescription = show_description !== false;
  const visuals = resolveMediaVisualProps(design_tokens, {
    defaultShape: "squircle",
    defaultFit: "contain",
    defaultSize: "lg",
    defaultItemBorder: true,
    defaultItemBackgroundMode: "filled",
  });

  if (!store) {
    return (
      <div className="w-full h-48 flex items-center justify-center bg-muted/50 text-muted-foreground text-sm">
        <Store className="mr-2 size-5" />
        Perfil não configurado
      </div>
    );
  }

  return (
    <div
      className={cn("w-full overflow-hidden", design_tokens?.className)}
      style={{
        backgroundColor: design_tokens?.backgroundColor,
        color: design_tokens?.textColor,
      }}
    >
      {showCover && (
        <div className="relative h-40 @md:h-56 w-full bg-muted">
          {store.cover_url ? (
            <img
              src={store.cover_url}
              alt={`Capa de ${store.name}`}
              style={visuals.imgStyle}
              className={cn("h-full w-full object-cover", visuals.effectClass)}
            />
          ) : (
            <div className="h-full w-full bg-primary/10" />
          )}
        </div>
      )}

      <div
        className={cn(
          "mx-auto max-w-2xl px-4 @md:px-6 pb-8",
          showCover ? "-mt-12 relative z-10" : "pt-10",
          resolvedLayout === "centered" && "flex flex-col items-center text-center",
          resolvedLayout === "left" && "flex flex-col items-start",
          resolvedLayout === "instagram" && "flex flex-col items-center text-center",
        )}
      >
        {showLogo && (
          <div
            className={cn(
              "mb-4",
              resolvedLayout === "centered" || resolvedLayout === "instagram" ? "mx-auto" : "",
            )}
          >
            {store.logo_url ? (
              <div
                style={visuals.itemSurfaceStyle}
                className={cn(
                  "overflow-hidden p-1 flex items-center justify-center",
                  visuals.sizeClass,
                  visuals.shapeClass,
                  visuals.itemSurfaceClass,
                )}
              >
                <img
                  src={store.logo_url}
                  alt={store.name}
                  style={visuals.imgStyle}
                  className={cn("size-full", visuals.fitClass, visuals.effectClass)}
                />
              </div>
            ) : (
              <div
                className={cn(
                  "size-24 bg-background border border-border flex items-center justify-center text-primary",
                  visuals.shapeClass,
                )}
              >
                <Store className="size-10" />
              </div>
            )}
          </div>
        )}

        <div>
          <h1 className="text-2xl font-bold leading-tight">{store.name}</h1>
          {store.slug && <p className="text-sm text-muted-foreground mt-1">@{store.slug}</p>}
          {showDescription && store.description && (
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground max-w-sm whitespace-pre-line break-words">
              {store.description}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
