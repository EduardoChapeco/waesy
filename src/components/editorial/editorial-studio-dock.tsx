import React, { useMemo, useRef, useState } from "react";
import {
  Film,
  ImagePlus,
  Layers,
  LayoutTemplate,
  Loader2,
  Palette,
  QrCode,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { SOCIAL_TEMPLATES_REGISTRY } from "@/components/social-templates/registry";
import type {
  SocialAspectRatio,
  SocialNiche,
  SocialTemplateDefinition,
} from "@/components/social-templates/types";
import {
  CREATIVE_THEMES,
  CreativeArtboardRenderer,
  type CreativeArchetype,
  type CreativeThemeId,
} from "@/components/studio/creative-artboard-renderer";
import { renderElementToCanvasSafe } from "@/lib/canvas/html2canvas-safe";
import { uploadClassifiedMedia } from "@/lib/classifieds/upload-classified-media";
import { generateQrCodeDataUri } from "@/lib/qr-code";
import type { EditorialFormatSpec } from "@/lib/editorial/editorial-domain";
import { cn } from "@/lib/utils";

interface EditorialTemplatesPanelProps {
  storeName: string;
  storeNiche: string;
  title: string;
  caption: string;
  imageUrl?: string | null;
  formatSpec: EditorialFormatSpec;
  onAttachRenderedImage: (url: string, source: "studio" | "flyer") => void;
  onOpenFlyerPro: () => void;
  onOpenLayersCanvas: () => void;
  onOpenCarouselStudio: () => void;
  onOpenVideoStudio: () => void;
}

const NICHE_FILTER_OPTIONS: Array<{ id: SocialNiche | "all"; label: string }> = [
  { id: "all", label: "Todos" },
  { id: "turismo", label: "Turismo" },
  { id: "imoveis", label: "Imóveis" },
  { id: "varejo", label: "Varejo" },
  { id: "gastronomia", label: "Gastronomia" },
];

const ARCHETYPE_OPTIONS: Array<{ id: CreativeArchetype; label: string }> = [
  { id: "product", label: "Oferta" },
  { id: "travel", label: "Destino" },
  { id: "quote", label: "Editorial" },
  { id: "presentation", label: "Slide" },
  { id: "carousel", label: "Carrossel" },
];

function resolveInitialNiche(raw: string): SocialNiche | "all" {
  const n = (raw || "").toLowerCase();
  if (n.includes("tur") || n.includes("viag")) return "turismo";
  if (n.includes("imov") || n.includes("corret")) return "imoveis";
  if (n.includes("gastr") || n.includes("rest") || n.includes("food")) return "gastronomia";
  if (n.includes("varej") || n.includes("loja") || n.includes("merc")) return "varejo";
  return "all";
}

function resolveTemplateAspect(spec: EditorialFormatSpec): SocialAspectRatio {
  if (spec.studioRatio === "9:16") return "9:16";
  if (spec.studioRatio === "1:1") return "1:1";
  return "4:5";
}

export function EditorialTemplatesPanel({
  storeName,
  storeNiche,
  title,
  caption,
  imageUrl,
  formatSpec,
  onAttachRenderedImage,
  onOpenFlyerPro,
  onOpenLayersCanvas,
  onOpenCarouselStudio,
  onOpenVideoStudio,
}: EditorialTemplatesPanelProps) {
  const [nicheFilter, setNicheFilter] = useState<SocialNiche | "all">(() =>
    resolveInitialNiche(storeNiche),
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [promoBadge, setPromoBadge] = useState("");
  const [ctaLabel, setCtaLabel] = useState("Saiba mais");
  const [isApplying, setIsApplying] = useState(false);
  const hiddenRenderRef = useRef<HTMLDivElement | null>(null);

  const templates = useMemo(() => {
    return nicheFilter === "all"
      ? SOCIAL_TEMPLATES_REGISTRY
      : SOCIAL_TEMPLATES_REGISTRY.filter((t) => t.niche === nicheFilter);
  }, [nicheFilter]);

  const selectedTemplate: SocialTemplateDefinition | null = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) ?? templates[0] ?? null,
    [templates, selectedTemplateId],
  );

  const templateAspect = resolveTemplateAspect(formatSpec);
  const renderWidth = formatSpec.widthPx;
  const renderHeight = formatSpec.heightPx;
  const previewMaxW = 240;
  const previewScale = Math.min(previewMaxW / renderWidth, 320 / renderHeight);
  const previewW = Math.round(renderWidth * previewScale);
  const previewH = Math.round(renderHeight * previewScale);

  const templateData = useMemo(
    () => ({
      title: title || "Destaque da semana",
      destinationOrLocation: storeName,
      datesOrAvailability: null,
      highlights: caption
        ? caption
            .split(/\n+/)
            .map((l) => l.trim())
            .filter(Boolean)
            .slice(0, 3)
        : [],
      promoBadge: promoBadge.trim() || null,
      backgroundImageUrl: imageUrl || "",
      storeName,
      aspectRatio: templateAspect,
      niche: selectedTemplate?.niche,
      ctaLabel: ctaLabel.trim() || "Saiba mais",
    }),
    [title, storeName, caption, promoBadge, imageUrl, templateAspect, selectedTemplate?.niche, ctaLabel],
  );

  const handleApplyTemplate = async () => {
    if (!selectedTemplate || !hiddenRenderRef.current) return;
    setIsApplying(true);
    try {
      const canvas = await renderElementToCanvasSafe(hiddenRenderRef.current, {
        width: renderWidth,
        height: renderHeight,
        scale: 1,
      });
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png"),
      );
      if (!blob) throw new Error("Falha ao gerar imagem do template.");
      const file = new File([blob], `template-${selectedTemplate.id}-${Date.now()}.png`, {
        type: "image/png",
      });
      const uploadedUrl = await uploadClassifiedMedia(file);
      onAttachRenderedImage(uploadedUrl, "flyer");
      toast.success(`Template "${selectedTemplate.name}" anexado (${renderWidth}×${renderHeight}).`);
    } catch (err) {
      console.error("[EditorialTemplatesPanel] Failed to render template:", err);
      toast.error("Não foi possível renderizar este template.");
    } finally {
      setIsApplying(false);
    }
  };

  const TemplateComponent = selectedTemplate?.component;

  return (
    <div className="space-y-4">
      {/* Atalhos diretos para as engines nativas completas */}
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={onOpenLayersCanvas}
          className="h-11 justify-start gap-2 rounded-lg text-xs font-semibold"
        >
          <Layers className="size-4 text-primary shrink-0" />
          <span className="truncate">Camadas & Elementos</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={onOpenCarouselStudio}
          className="h-11 justify-start gap-2 rounded-lg text-xs font-semibold"
        >
          <LayoutTemplate className="size-4 text-primary shrink-0" />
          <span className="truncate">Estúdio Carrossel</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={onOpenVideoStudio}
          className="h-11 justify-start gap-2 rounded-lg text-xs font-semibold"
        >
          <Film className="size-4 text-primary shrink-0" />
          <span className="truncate">Estúdio Vídeo / Reels</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={onOpenFlyerPro}
          className="h-11 justify-start gap-2 rounded-lg text-xs font-semibold"
        >
          <Sparkles className="size-4 text-primary shrink-0" />
          <span className="truncate">Flyer Pro / Oferta</span>
        </Button>
      </div>

      {/* Filtro de nicho */}
      <div className="flex flex-wrap items-center gap-2">
        {NICHE_FILTER_OPTIONS.map((opt) => (
          <Button
            key={opt.id}
            type="button"
            variant={nicheFilter === opt.id ? "secondary" : "outline"}
            size="sm"
            onClick={() => setNicheFilter(opt.id)}
            className="h-11 sm:h-9 px-3 rounded-lg text-xs"
          >
            {opt.label}
          </Button>
        ))}
      </div>

      {/* Preview vivo proporcional do template selecionado */}
      {TemplateComponent && (
        <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground truncate">
              {selectedTemplate.name}
            </span>
            <Badge variant="outline" className="text-2xs font-mono shrink-0">
              {renderWidth}×{renderHeight}
            </Badge>
          </div>

          <div className="flex justify-center">
            <div
              className="rounded-lg border border-border/70 overflow-hidden bg-background"
              style={{ width: previewW, height: previewH }} /* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */
            >
              <div
                style={{
                  width: renderWidth,
                  height: renderHeight,
                  transform: `scale(${previewScale})`,
                  transformOrigin: "top left",
                }}
              >
                <TemplateComponent data={templateData} />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Input
              value={promoBadge}
              onChange={(e) => setPromoBadge(e.target.value)}
              placeholder="Selo opcional (Ex: Novo)"
              className="h-11 rounded-lg text-xs"
            />
            <Input
              value={ctaLabel}
              onChange={(e) => setCtaLabel(e.target.value)}
              placeholder="Texto do CTA"
              className="h-11 rounded-lg text-xs"
            />
          </div>

          <Button
            type="button"
            onClick={handleApplyTemplate}
            disabled={isApplying}
            className="w-full h-11 rounded-lg text-xs font-semibold gap-2"
          >
            {isApplying ? (
              <>
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                <span>Renderizando arte...</span>
              </>
            ) : (
              <>
                <ImagePlus className="size-4" />
                <span>Aplicar template como mídia ({formatSpec.ratioLabel})</span>
              </>
            )}
          </Button>
        </div>
      )}

      {/* Lista de templates reais do SOCIAL_TEMPLATES_REGISTRY */}
      <div className="space-y-2">
        {templates.map((tpl) => {
          const isSelected = selectedTemplate?.id === tpl.id;
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => setSelectedTemplateId(tpl.id)}
              className={cn(
                "w-full text-left rounded-xl border p-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11",
                isSelected
                  ? "border-primary bg-primary/5"
                  : "border-border bg-card hover:bg-muted/40",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground truncate">{tpl.name}</p>
                  <p className="text-2xs text-muted-foreground mt-1 line-clamp-2">
                    {tpl.description}
                  </p>
                </div>
                <Badge variant="outline" className="text-2xs shrink-0">
                  {tpl.niche}
                </Badge>
              </div>
              <div className="flex items-center gap-2 mt-2">
                {tpl.supportedRatios.map((r) => (
                  <span
                    key={r}
                    className="text-2xs font-mono px-2 py-1 rounded bg-muted text-muted-foreground"
                  >
                    {r}
                  </span>
                ))}
              </div>
            </button>
          );
        })}
      </div>

      {/* Surface oculta de renderização real na dimensão exata do formato selecionado */}
      {TemplateComponent && (
        <div
          aria-hidden="true"
          className="fixed -left-full -top-full pointer-events-none opacity-0"
        >
          <div ref={hiddenRenderRef} style={{ width: renderWidth, height: renderHeight }}> {/* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */}
            <TemplateComponent data={templateData} />
          </div>
        </div>
      )}
    </div>
  );
}

interface EditorialArtPanelProps {
  storeName: string;
  title: string;
  caption: string;
  utmUrl?: string;
  imageUrl?: string | null;
  formatSpec: EditorialFormatSpec;
  onAttachRenderedImage: (url: string, source: "studio") => void;
}

export function EditorialArtPanel({
  storeName,
  title,
  caption,
  utmUrl,
  imageUrl,
  formatSpec,
  onAttachRenderedImage,
}: EditorialArtPanelProps) {
  const artRef = useRef<HTMLDivElement | null>(null);
  const [themeId, setThemeId] = useState<CreativeThemeId>("obsidian");
  const [archetype, setArchetype] = useState<CreativeArchetype>("product");
  const [headline, setHeadline] = useState(title || "");
  const [subheadline, setSubheadline] = useState(caption || "");
  const [badgeText, setBadgeText] = useState("");
  const [ctaText, setCtaText] = useState("Saiba mais");
  const [overlayPct, setOverlayPct] = useState(55);
  const [includeQr, setIncludeQr] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const qrDataUri = useMemo(() => {
    if (!includeQr || !utmUrl) return undefined;
    return generateQrCodeDataUri(utmUrl) || undefined;
  }, [includeQr, utmUrl]);

  const handleSyncFromPost = () => {
    setHeadline(title || "");
    setSubheadline(caption || "");
    toast.success("Textos sincronizados com a publicação.");
  };

  const handleAttachArt = async () => {
    if (!artRef.current) return;
    setIsExporting(true);
    try {
      const canvas = await renderElementToCanvasSafe(artRef.current, {
        width: formatSpec.widthPx,
        height: formatSpec.heightPx,
        scale: 1,
      });
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png"),
      );
      if (!blob) throw new Error("Falha ao renderizar arte.");
      const file = new File([blob], `arte-${themeId}-${Date.now()}.png`, {
        type: "image/png",
      });
      const uploadedUrl = await uploadClassifiedMedia(file);
      onAttachRenderedImage(uploadedUrl, "studio");
      toast.success(`Arte anexada (${formatSpec.widthPx}×${formatSpec.heightPx}).`);
    } catch (err) {
      console.error("[EditorialArtPanel] Export failed:", err);
      toast.error("Não foi possível exportar a arte.");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs font-semibold flex items-center gap-2">
          <Palette className="size-3.5 text-primary" />
          <span>Tema Editorial</span>
        </Label>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleSyncFromPost}
          className="h-11 sm:h-9 px-3 rounded-lg text-2xs gap-2"
        >
          <RefreshCw className="size-3.5" />
          <span>Sincronizar texto</span>
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {Object.values(CREATIVE_THEMES).map((theme) => (
          <Button
            key={theme.id}
            type="button"
            variant={themeId === theme.id ? "secondary" : "outline"}
            size="sm"
            onClick={() => setThemeId(theme.id)}
            className="h-11 sm:h-9 px-3 rounded-lg text-xs"
          >
            {theme.label}
          </Button>
        ))}
      </div>

      <div className="space-y-2">
        <Label className="text-xs font-semibold">Arquétipo</Label>
        <div className="flex flex-wrap gap-2">
          {ARCHETYPE_OPTIONS.map((opt) => (
            <Button
              key={opt.id}
              type="button"
              variant={archetype === opt.id ? "secondary" : "outline"}
              size="sm"
              onClick={() => setArchetype(opt.id)}
              className="h-11 sm:h-9 px-3 rounded-lg text-xs"
            >
              {opt.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="editorial-art-badge" className="text-xs">
          Selo / Badge
        </Label>
        <Input
          id="editorial-art-badge"
          value={badgeText}
          onChange={(e) => setBadgeText(e.target.value)}
          placeholder="Ex: Novo, Exclusivo, Promoção"
          className="h-11 rounded-lg text-xs"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="editorial-art-headline" className="text-xs">
          Título da Arte
        </Label>
        <Input
          id="editorial-art-headline"
          value={headline}
          onChange={(e) => setHeadline(e.target.value)}
          placeholder={title || "Manchete principal"}
          className="h-11 rounded-lg text-xs"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="editorial-art-sub" className="text-xs">
          Subtítulo
        </Label>
        <Input
          id="editorial-art-sub"
          value={subheadline}
          onChange={(e) => setSubheadline(e.target.value)}
          placeholder="Complemento curto"
          className="h-11 rounded-lg text-xs"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="space-y-2">
          <Label htmlFor="editorial-art-cta" className="text-xs">
            Botão / Chamada
          </Label>
          <Input
            id="editorial-art-cta"
            value={ctaText}
            onChange={(e) => setCtaText(e.target.value)}
            className="h-11 rounded-lg text-xs"
          />
        </div>
        <div className="space-y-2">
          <Label className="text-xs">QR Code do Link UTM</Label>
          <Button
            type="button"
            variant={includeQr ? "secondary" : "outline"}
            onClick={() => {
              if (!utmUrl) {
                toast.error("Defina uma URL de destino na aba Campanha para gerar QR Code.");
                return;
              }
              setIncludeQr((v) => !v);
            }}
            className="w-full h-11 rounded-lg text-xs gap-2"
          >
            <QrCode className="size-4" />
            <span>{includeQr ? "QR Ativo" : "Incluir QR"}</span>
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <Label htmlFor="editorial-art-overlay">Opacidade do fundo</Label>
          <span className="font-mono text-2xs text-muted-foreground tabular-nums">
            {overlayPct}%
          </span>
        </div>
        <input
          id="editorial-art-overlay"
          type="range"
          min={0}
          max={90}
          value={overlayPct}
          onChange={(e) => setOverlayPct(Number(e.target.value))}
          className="w-full h-11 accent-primary cursor-pointer"
        />
      </div>

      {/* Preview vivo do artboard reutilizando CreativeArtboardRenderer */}
      <div className="rounded-xl border border-border overflow-hidden bg-muted/20 p-2 flex justify-center">
        <div className="w-full max-w-xs">
          <CreativeArtboardRenderer
            archetype={archetype}
            themeId={themeId}
            aspectRatio={formatSpec.studioRatio}
            badge={badgeText || undefined}
            headline={headline || title || "Título da Arte"}
            subheadline={subheadline || undefined}
            ctaText={ctaText || undefined}
            brandName={storeName}
            imageUrl={imageUrl || undefined}
            imageOverlayPercent={overlayPct}
            qrDataUri={qrDataUri}
          />
        </div>
      </div>

      <Button
        type="button"
        onClick={handleAttachArt}
        disabled={isExporting}
        className="w-full h-11 rounded-lg text-xs font-semibold gap-2"
      >
        {isExporting ? (
          <>
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            <span>Gerando arte...</span>
          </>
        ) : (
          <>
            <ImagePlus className="size-4" />
            <span>Anexar arte na publicação ({formatSpec.ratioLabel})</span>
          </>
        )}
      </Button>

      {/* Surface de captura limpa */}
      <div
        aria-hidden="true"
        className="fixed -left-full -top-full pointer-events-none opacity-0"
      >
        <div
          ref={artRef}
          style={{ width: formatSpec.widthPx, height: formatSpec.heightPx }} /* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */
        >
          <CreativeArtboardRenderer
            archetype={archetype}
            themeId={themeId}
            aspectRatio={formatSpec.studioRatio}
            badge={badgeText || undefined}
            headline={headline || title || "Título da Arte"}
            subheadline={subheadline || undefined}
            ctaText={ctaText || undefined}
            brandName={storeName}
            imageUrl={imageUrl || undefined}
            imageOverlayPercent={overlayPct}
            qrDataUri={qrDataUri}
          />
        </div>
      </div>
    </div>
  );
}
