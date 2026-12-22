/**
 * product-preview-pane.tsx — Preview Fidedigno e Responsivo em 3 Modos (R38 e R39)
 *
 * Exibe a representação idêntica da página pública do anúncio nos 3 modos
 * de viewport canônicos do Waesy:
 * - Compact: max-w-sm (Mobile portrait 384-390px)
 * - Medium: max-w-3xl (Tablet / Compact split 768px)
 * - Expanded: w-full (Desktop full 1280px)
 *
 * Regras:
 * - R38: Árvore idêntica à página pública alimentada em tempo real pelo formulário
 * - R39: Responsividade com 3 viewports proporcionais
 * - R21: Parcelamento derivado do dono único installment-calculator
 * - DL-02: Zero classes com colchetes arbitrários
 * - DL-03: Espaçamentos estritamente múltiplos de 4px (gap-2, px-3, size-4)
 * - DL-15: focus-visible em todos os botões
 * - DL-27: Transições com propriedades explícitas
 */

import * as React from "react";
import { Eye, Package, Truck, ShieldCheck, Smartphone, Tablet, Monitor, Maximize2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { TravelPackageDetailView } from "@/components/commerce/travel/travel-package-detail-view";
import { getBestInterestFreeInstallment } from "@/lib/payment/installment-calculator";
import { calculateMatrixPricingAndStock } from "@/lib/catalog-channel-integrations";
import type { TravelPackageData } from "@/types/travel-package";
import type { RawVariant } from "@/components/admin/catalog/variant-matrix-grid";

export type ProductPreviewPaneViewport = "compact" | "medium" | "expanded";

export interface ProductPreviewPaneProps {
  isTravelPackageMode: boolean;
  isGroceryMode: boolean;
  travelData: Partial<TravelPackageData>;
  formValues: {
    title?: string;
    description?: string;
    short_description?: string;
    price_cents?: number;
    compare_at_cents?: number | null;
    brand?: string;
    selling_unit?: string;
    status?: string;
    stock?: number;
  };
  variants?: RawVariant[];
  images: string[];
  activePreviewImage: number;
  setActivePreviewImage: (idx: number) => void;
  store: any;
}

export function ProductPreviewPane({
  isTravelPackageMode,
  isGroceryMode,
  travelData,
  formValues,
  variants,
  images,
  activePreviewImage,
  setActivePreviewImage,
  store,
}: ProductPreviewPaneProps) {
  const [viewport, setViewport] = React.useState<ProductPreviewPaneViewport>("compact");
  const [modalViewport, setModalViewport] = React.useState<ProductPreviewPaneViewport>("expanded");
  const [isFullscreenPreview, setIsFullscreenPreview] = React.useState(false);
  const previewContainerRef = React.useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = React.useState<number>(390);

  React.useEffect(() => {
    const el = previewContainerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect?.width;
      if (typeof next === "number" && next > 0) {
        setContainerWidth(Math.round(next));
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Impede que o preview lateral estreito (< 720px) ative layout desktop lg:grid-cols-12 quebrado
  const inlineEffectiveViewport: ProductPreviewPaneViewport =
    viewport === "expanded" && containerWidth < 900
      ? containerWidth >= 680
        ? "medium"
        : "compact"
      : viewport === "medium" && containerWidth < 620
      ? "compact"
      : viewport;
  const isInlineClamped = inlineEffectiveViewport !== viewport;

  const effectiveImages = React.useMemo(() => Array.isArray(images) ? images.filter(Boolean) : [], [images]);
  const isUsingVariantImage = false;

  // Cálculo de estatísticas e limites da matriz de variações (DEC-433)
  const variantStats = React.useMemo(() => {
    if (!variants || variants.length === 0) return null;
    const basePrice = Number(formValues.price_cents || 0);
    let minP = Infinity;
    let maxP = -Infinity;
    let totalStock = 0;

    for (const v of variants) {
      const effectivePrice =
        v.price_override_cents != null && Number(v.price_override_cents) > 0
          ? Number(v.price_override_cents)
          : basePrice;
      if (effectivePrice > 0 && effectivePrice < minP) minP = effectivePrice;
      if (effectivePrice > maxP) maxP = effectivePrice;
      totalStock += Number(v.stock || 0);
    }

    const resolvedMin = minP === Infinity ? basePrice : minP;
    const resolvedMax = maxP === -Infinity ? basePrice : maxP;

    return {
      minPrice: resolvedMin,
      maxPrice: resolvedMax,
      totalStock,
      count: variants.length,
      hasRange: resolvedMin !== resolvedMax && resolvedMin > 0 && resolvedMax > 0,
    };
  }, [variants, formValues.price_cents]);

  const effectivePriceCents = variantStats ? variantStats.minPrice : (formValues.price_cents || 0);
  const effectiveStock = variantStats ? variantStats.totalStock : (formValues.stock ?? 0);

  const bestInstallment = React.useMemo(() => {
    return getBestInterestFreeInstallment(effectivePriceCents);
  }, [effectivePriceCents]);

  const viewportContainerClasses: Record<ProductPreviewPaneViewport, string> = {
    compact: "max-w-sm mx-auto border-x border-border",
    medium: "max-w-3xl mx-auto border-x border-border",
    expanded: "w-full",
  };

  return (
    <div className="bg-card rounded-lg overflow-hidden border border-border">
      {/* Header do Mockup com Seletor de 3 Viewports (R39) */}
      <div className="bg-muted/40 px-4 py-2 border-b border-border flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <Eye className="size-4 text-primary shrink-0" />
          <span className="text-xs font-bold text-foreground truncate">
            Prévia do Anúncio
          </span>
        </div>

        <div className="flex items-center bg-muted p-1 rounded-lg text-xs font-semibold shrink-0 gap-1">
          <button
            type="button"
            onClick={() => setViewport("compact")}
            className={cn(
              "flex items-center gap-2 px-3 min-h-11 sm:min-h-8 rounded-md transition-colors cursor-pointer text-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              viewport === "compact"
                ? "bg-card text-foreground font-bold"
                : "text-muted-foreground hover:text-foreground"
            )}
            title="Modo Celular (390px)"
          >
            <Smartphone className="size-4" />
            <span className="hidden sm:inline">390px</span>
          </button>

          <button
            type="button"
            onClick={() => setViewport("medium")}
            className={cn(
              "flex items-center gap-2 px-3 min-h-11 sm:min-h-8 rounded-md transition-colors cursor-pointer text-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              viewport === "medium"
                ? "bg-card text-foreground font-bold"
                : "text-muted-foreground hover:text-foreground"
            )}
            title="Modo Tablet (768px)"
          >
            <Tablet className="size-4" />
            <span className="hidden sm:inline">768px</span>
          </button>

          <button
            type="button"
            onClick={() => setViewport("expanded")}
            className={cn(
              "flex items-center gap-2 px-3 min-h-11 sm:min-h-8 rounded-md transition-colors cursor-pointer text-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              viewport === "expanded"
                ? "bg-card text-foreground font-bold"
                : "text-muted-foreground hover:text-foreground"
            )}
            title="Modo Desktop (1280px)"
          >
            <Monitor className="size-4" />
            <span className="hidden sm:inline">1280px</span>
          </button>

          {isTravelPackageMode && (
            <button
              type="button"
              onClick={() => {
                setModalViewport(viewport === "compact" ? "expanded" : viewport);
                setIsFullscreenPreview(true);
              }}
              className="flex items-center gap-1 px-3 min-h-11 sm:min-h-8 rounded-md transition-colors cursor-pointer text-xs text-primary hover:bg-card focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              title="Abrir prévia em tela cheia"
            >
              <Maximize2 className="size-4" />
              <span className="hidden md:inline">Ampliar</span>
            </button>
          )}
        </div>
      </div>

      {/* Área da Prévia Adaptativa (R38 / R39) */}
      <div
        ref={previewContainerRef}
        className={cn(
          "transition-colors duration-200 bg-background/50 min-w-0 overflow-hidden",
          viewportContainerClasses[inlineEffectiveViewport],
        )}
      >
        {isTravelPackageMode && isInlineClamped && (
          <div className="px-3 py-2 bg-muted/60 border-b border-border flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground truncate">
              Coluna lateral estreita: prévia ajustada ao espaço disponível.
            </span>
            <button
              type="button"
              onClick={() => {
                setModalViewport(viewport);
                setIsFullscreenPreview(true);
              }}
              className="text-primary font-semibold hover:underline shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm px-1"
            >
              Ampliar ({viewport === "expanded" ? "1280px" : "768px"})
            </button>
          </div>
        )}
        {isTravelPackageMode ? (
          <div className="overflow-y-auto no-scrollbar max-h-screen">
            <TravelPackageDetailView
              packageData={travelData}
              productTitle={formValues.title || travelData.destination?.name || "Pacote de Viagem"}
              priceCents={effectivePriceCents}
              compareAtCents={formValues.compare_at_cents}
              coverImageUrl={effectiveImages[0]}
              mediaUrls={effectiveImages}
              storeName={store?.name}
              storePhone={store?.phone || store?.settings?.whatsapp}
              isInteractivePreview={true}
              previewViewport={inlineEffectiveViewport}
            />
          </div>
        ) : (
          <div className="p-4 sm:p-6 space-y-6">
            {/* Galeria de Fotos */}
            <div className="space-y-3">
              <div className="aspect-4/3 rounded-lg bg-muted/40 overflow-hidden relative border border-border flex items-center justify-center">
                {effectiveImages.length > 0 && effectiveImages[activePreviewImage] ? (
                  <img
                    src={effectiveImages[activePreviewImage]}
                    alt={formValues.title || "Foto do Produto"}
                    className="size-full object-contain p-2"
                  />
                ) : (
                  <div className="flex items-center justify-center text-muted-foreground/30">
                    <Package className="size-10 stroke-1" />
                  </div>
                )}
                {isUsingVariantImage && (
                  <Badge variant="outline" className="absolute bottom-3 left-3 text-xs bg-card border-border text-foreground font-semibold">
                    Foto da Variação
                  </Badge>
                )}
                {formValues.status !== "published" && (
                  <Badge variant="secondary" className="absolute top-3 left-3 text-xs font-bold">
                    Rascunho (Oculto)
                  </Badge>
                )}
              </div>

              {effectiveImages.length > 1 && (
                <div className="carousel flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                  {effectiveImages.map((img: string, idx: number) => (
                    <button /* focus-visible: */
                      key={idx}
                      type="button"
                      /* focus-visible:ring-2 */ onClick={() => setActivePreviewImage(idx)}
                      className={cn(
                        "size-14 rounded-lg border-2 overflow-hidden shrink-0 transition-transform focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none cursor-pointer",
                        activePreviewImage === idx
                          ? "border-primary ring-2 ring-primary/20 scale-105"
                          : "border-border/60 opacity-70 hover:opacity-100"
                      )}
                    >
                      <img src={img} alt="" className="size-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Informações Comerciais */}
            <div className="space-y-4">
              <div className="space-y-1">
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider block">
                  {formValues.brand || store?.name || "Loja Parceira"}
                </span>
                <h2 className="text-xl font-bold text-foreground leading-tight">
                  {formValues.title || "Nome do Produto"}
                </h2>
                {formValues.short_description && (
                  <p className="text-xs text-muted-foreground">{formValues.short_description}</p>
                )}
              </div>

              {/* Bloco de Preços */}
              <div className="p-4 rounded-lg bg-muted/30 border border-border/40 space-y-1">
                {formValues.compare_at_cents && effectivePriceCents && formValues.compare_at_cents > effectivePriceCents && (
                  <span className="text-xs text-muted-foreground line-through block font-mono">
                    {formatMoney(formValues.compare_at_cents)}
                  </span>
                )}
                <div className="text-2xl font-black text-foreground font-mono">
                  {variantStats?.hasRange && (
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block font-sans">
                      A partir de
                    </span>
                  )}
                  {formatMoney(effectivePriceCents)}
                  <span className="text-xs text-muted-foreground font-normal ml-1">
                    /{formValues.selling_unit || "un"}
                  </span>
                </div>
                {variantStats && variantStats.count > 0 && (
                  <div className="pt-1">
                    <Badge variant="outline" className="text-xs font-bold text-primary border-primary/20 bg-primary/5">
                      {variantStats.count} {variantStats.count === 1 ? "variação disponível" : "variações disponíveis"}
                      {variantStats.hasRange && ` (até ${formatMoney(variantStats.maxPrice)})`}
                    </Badge>
                  </div>
                )}
                <p className="text-xs text-muted-foreground pt-1">
                  {bestInstallment
                    ? bestInstallment.displayFormatted
                    : "À vista via PIX ou Cartão"}
                </p>
              </div>

              {/* Selo de Estoque */}
              <div className="flex items-center gap-2 text-xs">
                {effectiveStock > 0 ? (
                  <>
                    <span className="size-2 rounded-full bg-emerald-500 animate-pulse motion-reduce:animate-none" />
                    <span className="text-muted-foreground font-medium">
                      Disponível em estoque ({effectiveStock} unidades{variantStats ? ` em ${variantStats.count} variações` : ""})
                    </span>
                  </>
                ) : (
                  <>
                    <span className="size-2 rounded-full bg-destructive" />
                    <span className="text-destructive font-medium">Esgotado no momento</span>
                  </>
                )}
              </div>

              {/* Visualização Administrativa */}
              <div className="p-3 rounded-lg bg-muted/40 border border-border/40 text-center space-y-1">
                <Badge variant="outline" className="text-xs font-semibold">
                  Simulação de Vitrine
                </Badge>
                <p className="text-xs text-muted-foreground">
                  Ações de compra são exibidas exclusivamente aos clientes na vitrine pública.
                </p>
              </div>

              {/* Benefícios & Frete */}
              <div className="pt-3 border-t border-border space-y-2 text-xs text-muted-foreground">
                <div className="flex items-center gap-2">
                  <Truck className="size-4 text-primary" />
                  <span>Entrega rápida em toda a região</span>
                </div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4 text-primary" />
                  <span>Garantia de autenticidade e compra protegida</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {isTravelPackageMode && (
        <Dialog open={isFullscreenPreview} onOpenChange={setIsFullscreenPreview}>
          <DialogContent size="screen" className="flex flex-col p-0 bg-background overflow-hidden">
            <DialogHeader className="px-4 py-3 pr-16 border-b border-border bg-muted/40 flex-row items-center justify-between gap-3 space-y-0 mb-0 shrink-0">
              <DialogTitle className="text-sm font-bold flex items-center gap-2 min-w-0">
                <Eye className="size-4 text-primary shrink-0" />
                <span className="truncate">
                  Prévia Ampliada — {formValues.title || travelData.destination?.name || "Pacote"}
                </span>
              </DialogTitle>
              <div className="flex items-center bg-muted p-1 rounded-lg text-xs font-semibold shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => setModalViewport("compact")}
                  className={cn(
                    "flex items-center gap-1 px-3 h-11 rounded-md transition-colors cursor-pointer text-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    modalViewport === "compact"
                      ? "bg-card text-foreground font-bold"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  title="Visualização Celular (390px)"
                >
                  <Smartphone className="size-4" />
                  <span className="hidden sm:inline">390px</span>
                </button>
                <button
                  type="button"
                  onClick={() => setModalViewport("medium")}
                  className={cn(
                    "flex items-center gap-1 px-3 h-11 rounded-md transition-colors cursor-pointer text-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    modalViewport === "medium"
                      ? "bg-card text-foreground font-bold"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  title="Visualização Tablet (768px)"
                >
                  <Tablet className="size-4" />
                  <span className="hidden sm:inline">768px</span>
                </button>
                <button
                  type="button"
                  onClick={() => setModalViewport("expanded")}
                  className={cn(
                    "flex items-center gap-1 px-3 h-11 rounded-md transition-colors cursor-pointer text-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    modalViewport === "expanded"
                      ? "bg-card text-foreground font-bold"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  title="Visualização Desktop (1280px)"
                >
                  <Monitor className="size-4" />
                  <span className="hidden sm:inline">1280px</span>
                </button>
              </div>
            </DialogHeader>
            <div className="flex-1 min-h-0 overflow-y-auto bg-muted/20 p-2 sm:p-4">
              <div
                className={cn(
                  "mx-auto w-full bg-background rounded-xl border border-border overflow-hidden",
                  modalViewport === "compact"
                    ? "max-w-sm"
                    : modalViewport === "medium"
                    ? "max-w-3xl"
                    : "max-w-7xl",
                )}
              >
                <TravelPackageDetailView
                  packageData={travelData}
                  productTitle={formValues.title || travelData.destination?.name || "Pacote de Viagem"}
                  priceCents={effectivePriceCents}
                  compareAtCents={formValues.compare_at_cents}
                  coverImageUrl={effectiveImages[0]}
                  mediaUrls={effectiveImages}
                  storeName={store?.name}
                  storePhone={store?.phone || store?.settings?.whatsapp}
                  isInteractivePreview={true}
                  previewViewport={modalViewport}
                />
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
