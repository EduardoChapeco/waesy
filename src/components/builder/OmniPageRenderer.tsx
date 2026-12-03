/**
 * OmniPageRenderer.tsx — Renderizador Público Ultraleve & SSR-Ready
 * Isolação estrita: Não carrega nenhuma dependência ou código do Editor.
 * Lê o JSONB canônico e renderiza o HTML/CSS exato.
 */

import React from "react";
import { OmniPageDocument } from "./types";
import { getSiteBlockByIdStrict, resolveCanonicalBlockId } from "./registry";
import { BuilderAssetCredits } from "./BuilderAssetCredits";
import { BlockErrorBoundary } from "./BlockErrorBoundary";
import { submitOmniPageLeadFn } from "@/services/builder.functions";
import { collectClientAttribution } from "@/lib/attribution-collector";
import { isBrandedAppSafeOmniBlock } from "@/lib/branded-app-links";
import { BrandedAppScopeProvider, useBrandedAppScope } from "@/lib/branded-app-scope-context";
import { PrometheePortalProvider } from "@/components/news/promethee-portal-store";
import {
  getBlockDeviceVisibilityClass,
  getDocumentThemeContainerProps,
  isBlockVisibleForCity,
  isBlockWithinSchedule,
  resolveBlockBoundData,
} from "@/lib/builder/block-data-resolver";
import { getBlockMediaScopeProps } from "@/lib/builder/media-styling-utils";

export interface OmniPageRendererProps {
  document: OmniPageDocument;
  className?: string;
  products?: any[];
  categories?: any[];
  collections?: any[];
  storeData?: any;
  classifieds?: any[];
  posts?: any[];
  flyers?: any[];
  events?: any[];
  jobs?: any[];
  stores?: any[];
  banners?: any[];
  hotpages?: any[];
  newsArticles?: any[];
  sponsors?: any[];
  reviews?: any[];
  navigationMenus?: any[];
  cmsCollections?: any[];
  cmsItems?: any[];
  activeCity?: string | null;
  onAddToCart?: (productId: string) => void;
  isBrandedApp?: boolean;
  embedded?: boolean;
}

export const OmniPageRenderer: React.FC<OmniPageRendererProps> = ({
  document,
  className = "",
  products = [],
  categories = [],
  collections = [],
  storeData = null,
  classifieds = [],
  posts = [],
  flyers = [],
  events = [],
  jobs = [],
  stores = [],
  banners = [],
  hotpages = [],
  newsArticles = [],
  sponsors = [],
  reviews = [],
  navigationMenus = [],
  cmsCollections = [],
  cmsItems = [],
  activeCity = null,
  onAddToCart,
  isBrandedApp = false,
  embedded = false,
}) => {
  const brandScope = useBrandedAppScope();
  const effectiveBrandedApp = Boolean(isBrandedApp || brandScope.isBrandedApp);

  if (!document || !document.blocks || !Array.isArray(document.blocks) || document.blocks.length === 0) {
    return null;
  }

  const { style: baseThemeStyle, isolationScheme } = getDocumentThemeContainerProps(document.theme, {
    settings: document.settings,
  });
  const globalBgMode = document.theme?.backgroundMode;
  const globalBgGradient =
    globalBgMode !== "solid" && globalBgMode !== "image" && globalBgMode !== "media" && document.theme?.backgroundGradient
      ? document.theme.backgroundGradient
      : undefined;
  const globalBgImage =
    globalBgMode !== "solid" && globalBgMode !== "gradient" && document.theme?.backgroundImageUrl
      ? document.theme.backgroundImageUrl
      : undefined;
  const globalBgVideo =
    globalBgMode !== "solid" && globalBgMode !== "gradient" && document.theme?.backgroundVideoUrl?.trim()
      ? document.theme.backgroundVideoUrl.trim()
      : undefined;
  const globalOverlayOpacity =
    typeof document.theme?.backgroundOverlayOpacity === "number" &&
    document.theme.backgroundOverlayOpacity > 0 &&
    Boolean(globalBgImage || globalBgVideo || globalBgGradient)
      ? Math.min(100, Math.max(0, document.theme.backgroundOverlayOpacity)) / 100
      : 0;
  const globalOverlayTone = document.theme?.backgroundOverlayTone || "dark";
  const globalBlurClass =
    document.theme?.backgroundBlur === "lg"
      ? "backdrop-blur-lg"
      : document.theme?.backgroundBlur === "md"
        ? "backdrop-blur-md"
        : document.theme?.backgroundBlur === "sm"
          ? "backdrop-blur-sm"
          : "";
  const pageThemeStyle: React.CSSProperties = {
    ...baseThemeStyle,
    ...(globalBgImage
      ? {
          backgroundImage: `url("${globalBgImage}")`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundAttachment: document.theme?.backgroundFixed ? "fixed" : undefined,
        }
      : globalBgGradient
        ? { backgroundImage: globalBgGradient }
        : {}),
  };

  const getAnimationClass = (anim?: string) => {
    switch (anim) {
      case "fade":
        return "motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300";
      case "slide-up":
        return "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-8 motion-safe:duration-300";
      case "zoom-in":
        return "motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-300";
      case "stagger":
        return "motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300";
      default:
        return "";
    }
  };

  const hasModularPrometheeBlocks = document.blocks.some(
    (b) => !b.isHidden && b.type.startsWith("news_promethee_") && b.type !== "news_promethee_portal",
  );

  const renderedContent = (
    <div
      data-builder-canvas-isolated={isolationScheme}
      data-omni-embedded={embedded ? "true" : undefined}
      style={pageThemeStyle}
      className={`relative ${embedded ? "" : "min-h-dvh"} w-full flex flex-col overflow-x-hidden bg-background text-foreground ${className}`.trim()}
    >
      {globalBgVideo && (
        <video
          src={globalBgVideo}
          autoPlay
          muted
          loop
          playsInline
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 size-full object-cover z-0"
        />
      )}
      {(globalOverlayOpacity > 0 || globalBlurClass) &&
        Boolean(globalBgImage || globalBgVideo || globalBgGradient) && (
          <div
            aria-hidden="true"
            data-global-bg-overlay="true"
            className={`pointer-events-none fixed inset-0 z-0 ${
              globalOverlayTone === "light" ? "bg-background" : "bg-foreground"
            } ${globalBlurClass}`.trim()}
            style={{ opacity: globalOverlayOpacity > 0 ? globalOverlayOpacity : undefined }}
          />
        )}
      <div className="relative z-10 flex flex-col w-full flex-1">
      {document.blocks.map((block) => {
        if (block.isHidden || block.is_visible === false) return null;
        if (!isBlockWithinSchedule(block)) return null;
        if (!isBlockVisibleForCity(block, activeCity)) return null;
        if (
          effectiveBrandedApp &&
          !isBrandedAppSafeOmniBlock(resolveCanonicalBlockId(block.type), block.config)
        ) {
          return null;
        }

        const visibilityClass = getBlockDeviceVisibilityClass(block);
        if (visibilityClass === "hidden") return null;

        const def = getSiteBlockByIdStrict(block.type);
        if (!def) {
          if (import.meta.env?.DEV) {
            console.warn(`[OmniPageRenderer] Bloco não registrado ignorado: ${block.type}`);
          }
          return null;
        }
        const Component = def.component as any;
        const animClass = getAnimationClass(block.styling?.scrollAnimation);
        const wrapperClasses = ["w-full", visibilityClass, animClass].filter(Boolean).join(" ");
        const wrapperStyle: React.CSSProperties | undefined =
          typeof block.styling?.animationDelayMs === "number" && block.styling.animationDelayMs > 0
            ? { animationDelay: `${block.styling.animationDelayMs}ms` }
            : undefined;

        const boundDatasets = resolveBlockBoundData(
          block,
          {
            products,
            categories,
            collections,
            classifieds,
            posts,
            flyers,
            events,
            jobs,
            stores,
            banners,
            hotpages,
            newsArticles,
            sponsors,
            reviews,
            cmsCollections,
            cmsItems,
            navigationMenus,
          },
          {
            activeCity,
            storeId: storeData?.id || document.store_id || null,
          },
        );

        const handleBlockLeadSubmit = async (payload: {
          name: string;
          phone?: string;
          email?: string;
          message?: string;
          destination?: string;
          metadata?: Record<string, any>;
        }) => {
          const clientAttribution = collectClientAttribution();
          return submitOmniPageLeadFn({
            data: {
              storeId: storeData?.id || document.store_id || null,
              storeSlug: storeData?.slug || null,
              pageSlug: document.slug || null,
              blockId: block.id,
              blockType: block.type,
              name: payload.name,
              phone: payload.phone || null,
              email: payload.email || null,
              message: payload.message || null,
              destination: payload.destination || null,
              metadata: {
                ...clientAttribution,
                ...(payload.metadata || {}),
              },
            },
          });
        };

        const isClassicWrapped = Boolean(
          (Component as any)?.displayName?.startsWith("OmniBlock_"),
        );
        const canonicalBgVideo = !isClassicWrapped
          ? block.styling?.backgroundVideoUrl?.trim()
          : undefined;
        const canonicalOverlayOpacity =
          !isClassicWrapped &&
          typeof block.styling?.backgroundOverlayOpacity === "number" &&
          block.styling.backgroundOverlayOpacity > 0 &&
          (block.styling.backgroundImageUrl ||
            canonicalBgVideo ||
            block.styling.backgroundGradient)
            ? Math.min(100, Math.max(0, block.styling.backgroundOverlayOpacity)) / 100
            : 0;
        const canonicalOverlayTone = block.styling?.backgroundOverlayTone || "dark";
        const canonicalBlurClass =
          !isClassicWrapped && block.styling?.backgroundBlur === "lg"
            ? "backdrop-blur-lg"
            : !isClassicWrapped && block.styling?.backgroundBlur === "md"
              ? "backdrop-blur-md"
              : !isClassicWrapped && block.styling?.backgroundBlur === "sm"
                ? "backdrop-blur-sm"
                : "";

        const mediaScope = !isClassicWrapped ? getBlockMediaScopeProps(block.styling) : null;
        const shouldPassReviews =
          block.dataBinding?.entity === "reviews" ||
          block.config?.dataSource === "store_reviews" ||
          block.config?.dataSource === "dynamic_reviews";

        return (
          <div
            key={block.id}
            id={block.sectionAnchorId}
            {...(mediaScope?.dataAttrs || {})}
            style={{ ...(wrapperStyle || {}), ...(mediaScope?.style || {}) }}
            className={`relative ${canonicalBgVideo || canonicalOverlayOpacity > 0 ? "overflow-hidden" : ""} ${mediaScope?.className || ""} ${wrapperClasses}`.trim()}
          >
            {canonicalBgVideo && (
              <video
                src={canonicalBgVideo}
                autoPlay
                muted
                loop
                playsInline
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 size-full object-cover z-0"
              />
            )}
            {(canonicalOverlayOpacity > 0 || canonicalBlurClass) && (
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 z-0 ${
                  canonicalOverlayTone === "light" ? "bg-background" : "bg-foreground"
                } ${canonicalBlurClass}`.trim()}
                style={{
                  opacity: canonicalOverlayOpacity > 0 ? canonicalOverlayOpacity : undefined,
                }}
              />
            )}
            <div className={canonicalBgVideo || canonicalOverlayOpacity > 0 ? "relative z-10" : undefined}>
              <BlockErrorBoundary
                blockId={block.id}
                blockType={block.type}
              >
                <Component
                  id={block.id}
                  data={{ ...(def.defaultProps || {}), ...(block.config || {}) }}
                  styling={block.styling}
                  products={boundDatasets.products}
                  categories={boundDatasets.categories}
                  collections={boundDatasets.collections}
                  storeData={storeData}
                  classifieds={boundDatasets.classifieds}
                  posts={boundDatasets.posts}
                  flyers={boundDatasets.flyers}
                  events={boundDatasets.events}
                  jobs={boundDatasets.jobs}
                  stores={boundDatasets.stores}
                  banners={boundDatasets.banners}
                  hotpages={boundDatasets.hotpages}
                  newsArticles={boundDatasets.newsArticles}
                  sponsors={boundDatasets.sponsors}
                  resolvedReviews={shouldPassReviews ? boundDatasets.reviews : undefined}
                  navigationMenus={navigationMenus}
                  cmsCollections={boundDatasets.cmsCollections}
                  cmsItems={boundDatasets.cmsItems}
                  activeCmsCollection={boundDatasets.activeCmsCollection}
                  onAddToCart={onAddToCart}
                  pageSlug={document.slug}
                  onLeadSubmit={handleBlockLeadSubmit}
                  activeSubstate={block.activeSubstate}
                  isEditing={false}
                />
              </BlockErrorBoundary>
              <BuilderAssetCredits assets={block.assetRefs} />
            </div>
          </div>
        );
      })}
      </div>
    </div>
  );

  const wrappedWithPortal = hasModularPrometheeBlocks ? (
    <PrometheePortalProvider initialCity="Todas as Cidades">
      {renderedContent}
    </PrometheePortalProvider>
  ) : (
    renderedContent
  );

  if (effectiveBrandedApp && !brandScope.isBrandedApp) {
    return (
      <BrandedAppScopeProvider
        value={{
          isBrandedApp: true,
          storeId: storeData?.id || document.store_id || null,
          storeSlug: storeData?.slug || null,
        }}
      >
        {wrappedWithPortal}
      </BrandedAppScopeProvider>
    );
  }

  return wrappedWithPortal;
};
