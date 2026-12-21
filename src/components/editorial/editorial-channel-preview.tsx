import { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, Eye, EyeOff, FileText, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  EDITORIAL_DESTINATION_MAP,
  formatDimensionsLabel,
  getEditorialFormatSpec,
  getFormatsForCategory,
  PRINT_SUBSTRATES,
  resolveDefaultFormatForChannels,
  type EditorialDestinationChannel,
  type EditorialFormatCategory,
  type EditorialFormatId,
  type EditorialMediaItem,
  type EditorialPostType,
  type PrintCutShape,
  type PrintSubstrateId,
} from "@/lib/editorial/editorial-domain";
import { downloadCanvasAsPng, renderElementToCanvasSafe } from "@/lib/canvas/html2canvas-safe";
import { exportElementAsPdf } from "@/lib/pdf-export";
import { EditorialMockupStage, type MockupZoomMode } from "./editorial-mockup-stage";
import { cn } from "@/lib/utils";

export type PreviewChannelTab = EditorialFormatCategory;

interface EditorialChannelPreviewProps {
  storeName: string;
  storeLogoUrl?: string | null;
  title: string;
  caption: string;
  firstComment?: string;
  hashtags?: string[];
  channels: EditorialDestinationChannel[];
  postType?: EditorialPostType;
  mediaItems: EditorialMediaItem[];
  utmUrl?: string;
  scheduledLabel?: string;
  activeFormatId?: EditorialFormatId;
  onFormatChange?: (formatId: EditorialFormatId) => void;
}

const PREVIEW_TABS: Array<{ id: PreviewChannelTab; label: string }> = [
  { id: "instagram", label: "Instagram" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "app", label: "App" },
  { id: "google", label: "Google" },
  { id: "email", label: "E-mail" },
  { id: "print", label: "Impressão" },
];

const ZOOM_OPTIONS: Array<{ id: MockupZoomMode; label: string }> = [
  { id: "fit", label: "Ajustar" },
  { id: 0.5, label: "50%" },
  { id: 0.75, label: "75%" },
  { id: 1, label: "100%" },
];

const CUT_SHAPE_OPTIONS: Array<{ id: PrintCutShape; label: string }> = [
  { id: "rect", label: "Reto" },
  { id: "rounded", label: "Arredondado" },
  { id: "circle", label: "Circular" },
];

export function EditorialChannelPreview({
  storeName,
  storeLogoUrl,
  title,
  caption,
  firstComment,
  hashtags = [],
  channels,
  postType,
  mediaItems,
  utmUrl,
  scheduledLabel,
  activeFormatId: controlledFormatId,
  onFormatChange,
}: EditorialChannelPreviewProps) {
  const exportRef = useRef<HTMLDivElement | null>(null);
  const exportElementId = "editorial-mockup-export-surface";
  const [internalFormatId, setInternalFormatId] = useState<EditorialFormatId>(() =>
    resolveDefaultFormatForChannels(channels, postType),
  );
  const [activeCategory, setActiveCategory] = useState<PreviewChannelTab>(
    () => getEditorialFormatSpec(controlledFormatId ?? internalFormatId).category,
  );
  const [slideIdx, setSlideIdx] = useState(0);
  const [zoomMode, setZoomMode] = useState<MockupZoomMode>("fit");
  const [showGuides, setShowGuides] = useState(true);
  const [substrateId, setSubstrateId] = useState<PrintSubstrateId>("couche_matte");
  const [cutShape, setCutShape] = useState<PrintCutShape | undefined>(undefined);
  const [isExporting, setIsExporting] = useState<"png" | "pdf" | null>(null);
  const [copiedCaption, setCopiedCaption] = useState(false);

  const activeFormatId = controlledFormatId ?? internalFormatId;
  const activeSpec = getEditorialFormatSpec(activeFormatId);
  const categoryFormats = getFormatsForCategory(activeCategory);
  const activeMedia = mediaItems[slideIdx] || null;
  const isVideoActive = activeMedia?.kind === "video";

  const setFormat = (nextId: EditorialFormatId) => {
    setInternalFormatId(nextId);
    onFormatChange?.(nextId);
    const nextSpec = getEditorialFormatSpec(nextId);
    setActiveCategory(nextSpec.category);
    if (nextSpec.category === "print") {
      setCutShape(nextSpec.defaultCutShape ?? "rect");
    }
  };

  useEffect(() => {
    setSlideIdx((prev) => (mediaItems.length === 0 ? 0 : Math.min(prev, mediaItems.length - 1)));
  }, [mediaItems.length]);

  useEffect(() => {
    if (controlledFormatId) {
      setActiveCategory(getEditorialFormatSpec(controlledFormatId).category);
      return;
    }
    const nextDefault = resolveDefaultFormatForChannels(channels, postType);
    const nextSpec = getEditorialFormatSpec(nextDefault);
    setInternalFormatId(nextDefault);
    setActiveCategory(nextSpec.category);
  }, [channels.join(","), postType, controlledFormatId]);

  const handleCategorySelect = (cat: PreviewChannelTab) => {
    setActiveCategory(cat);
    const formats = getFormatsForCategory(cat);
    if (formats.length > 0 && activeSpec.category !== cat) {
      const next = formats[0];
      setFormat(next.id);
    }
  };

  const handleCopyCaption = async () => {
    const hashLine =
      hashtags.length > 0 ? hashtags.map((h) => `#${h.replace(/^#/, "")}`).join(" ") : "";
    const parts = [caption || title, hashLine, utmUrl || ""].filter(Boolean);
    if (parts.length === 0) {
      toast.error("Nenhuma legenda para copiar.");
      return;
    }
    try {
      await navigator.clipboard.writeText(parts.join("\n\n"));
      setCopiedCaption(true);
      toast.success("Legenda copiada.");
      setTimeout(() => setCopiedCaption(false), 2000);
    } catch {
      toast.error("Não foi possível copiar a legenda.");
    }
  };

  const handleExportPng = async () => {
    if (isVideoActive) {
      toast.error("Exportação PNG não está disponível para vídeo.");
      return;
    }
    const node = exportRef.current;
    if (!node) {
      toast.error("Nenhuma arte pronta para exportação.");
      return;
    }
    setIsExporting("png");
    try {
      const canvas = await renderElementToCanvasSafe(node, {
        width: activeSpec.widthPx,
        height: activeSpec.heightPx,
        scale: 2,
      });
      const safeName = (title || activeSpec.id)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      downloadCanvasAsPng(canvas, `${safeName || "publicacao"}-${activeSpec.ratioLabel}.png`);
      toast.success("PNG exportado na proporção real.");
    } catch (err) {
      console.error("[EditorialChannelPreview] Export PNG failed:", err);
      toast.error("Falha ao exportar PNG.");
    } finally {
      setIsExporting(null);
    }
  };

  const handleExportPdf = async () => {
    if (isVideoActive) {
      toast.error("Exportação PDF não está disponível para vídeo.");
      return;
    }
    const node = exportRef.current;
    if (!node) {
      toast.error("Nenhuma arte pronta para exportação.");
      return;
    }
    setIsExporting("pdf");
    try {
      const safeName = (title || activeSpec.id)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      await exportElementAsPdf(
        exportElementId,
        `${safeName || "arte-editorial"}-${activeSpec.id}.pdf`,
        activeSpec.widthPx > activeSpec.heightPx ? "l" : "p",
      );
      toast.success("PDF gerado com sucesso.");
    } catch (err) {
      console.error("[EditorialChannelPreview] Export PDF failed:", err);
      toast.error("Falha ao exportar PDF.");
    } finally {
      setIsExporting(null);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 gap-3">
      {/* Cabeçalho do palco */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-foreground">Palco & Preview Real</span>
            {scheduledLabel && (
              <span className="text-2xs text-muted-foreground tabular-nums">{scheduledLabel}</span>
            )}
          </div>
          <p className="text-2xs font-mono text-muted-foreground truncate">
            {formatDimensionsLabel(activeSpec)}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant={showGuides ? "secondary" : "outline"}
            size="sm"
            onClick={() => setShowGuides((v) => !v)}
            className="h-11 sm:h-9 px-3 rounded-lg text-xs gap-1.5"
            aria-label={showGuides ? "Ocultar guias" : "Mostrar guias"}
          >
            {showGuides ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
            <span>{activeCategory === "print" ? "Sangria" : "Guias"}</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopyCaption}
            className="h-11 sm:h-9 px-3 rounded-lg text-xs gap-1.5"
            aria-label="Copiar legenda"
          >
            {copiedCaption ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
            <span>Copiar</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportPng}
            disabled={isExporting !== null || isVideoActive}
            title={isVideoActive ? "Exportação PNG indisponível para vídeo" : "Exportar PNG em proporção real"}
            className="h-11 sm:h-9 px-3 rounded-lg text-xs gap-1.5"
            aria-label="Exportar PNG"
          >
            {isExporting === "png" ? (
              <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
            ) : (
              <Download className="size-3.5" />
            )}
            <span>PNG</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportPdf}
            disabled={isExporting !== null || isVideoActive}
            title={isVideoActive ? "Exportação PDF indisponível para vídeo" : "Exportar PDF"}
            className="h-11 sm:h-9 px-3 rounded-lg text-xs gap-1.5"
            aria-label="Exportar PDF"
          >
            {isExporting === "pdf" ? (
              <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
            ) : (
              <FileText className="size-3.5" />
            )}
            <span>PDF</span>
          </Button>
        </div>
      </div>

      {/* Seletor de canal + modo Impressão */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted/40 p-1 shrink-0">
        {PREVIEW_TABS.map((tab) => {
          const isSelected = activeCategory === tab.id;
          const isTarget =
            tab.id !== "print" &&
            channels.some((c) => EDITORIAL_DESTINATION_MAP[c]?.previewTab === tab.id);
          return (
            <Button
              key={tab.id}
              type="button"
              variant={isSelected ? "secondary" : "ghost"}
              size="sm"
              onClick={() => handleCategorySelect(tab.id)}
              className={cn(
                "h-11 sm:h-9 px-3 rounded-lg text-xs font-medium gap-1.5",
                isSelected && "text-foreground font-semibold",
              )}
            >
              {tab.id === "print" && <Printer className="size-3.5" />}
              <span>{tab.label}</span>
              {isTarget && <span className="size-1.5 rounded-full bg-primary" />}
            </Button>
          );
        })}
      </div>

      {/* Seletor de formato real e zoom */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1">
          {categoryFormats.map((fmt) => {
            const selected = fmt.id === activeFormatId;
            return (
              <Button
                key={fmt.id}
                type="button"
                variant={selected ? "default" : "outline"}
                size="sm"
                onClick={() => setFormat(fmt.id)}
                className="h-11 sm:h-8 px-2.5 rounded-md text-2xs font-semibold"
              >
                {fmt.shortLabel}
              </Button>
            );
          })}
        </div>

        <div className="flex items-center gap-1">
          {ZOOM_OPTIONS.map((opt) => (
            <Button
              key={String(opt.id)}
              type="button"
              variant={zoomMode === opt.id ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setZoomMode(opt.id)}
              className="h-11 sm:h-8 px-2 rounded-md text-2xs font-mono"
            >
              {opt.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Controles físicos de substrato e faca de corte (apenas em Impressão) */}
      {activeCategory === "print" && (
        <div className="rounded-lg border border-border/70 bg-card p-2.5 space-y-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {PRINT_SUBSTRATES.map((sub) => (
              <Button
                key={sub.id}
                type="button"
                variant={substrateId === sub.id ? "secondary" : "outline"}
                size="sm"
                onClick={() => setSubstrateId(sub.id)}
                className="h-11 sm:h-8 px-2.5 rounded-md text-2xs"
              >
                {sub.label}
              </Button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-2xs text-muted-foreground mr-1">Corte:</span>
            {CUT_SHAPE_OPTIONS.map((shape) => {
              const activeShape = cutShape ?? activeSpec.defaultCutShape ?? "rect";
              return (
                <Button
                  key={shape.id}
                  type="button"
                  variant={activeShape === shape.id ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setCutShape(shape.id)}
                  className="h-11 sm:h-8 px-2.5 rounded-md text-2xs"
                >
                  {shape.label}
                </Button>
              );
            })}
          </div>
        </div>
      )}

      {/* Palco proporcional em tamanho lógico exato */}
      <EditorialMockupStage
        spec={activeSpec}
        zoomMode={zoomMode}
        showGuides={showGuides}
        storeName={storeName}
        storeLogoUrl={storeLogoUrl}
        title={title}
        caption={caption}
        firstComment={firstComment}
        hashtags={hashtags}
        mediaItems={mediaItems}
        slideIdx={slideIdx}
        onSlideChange={setSlideIdx}
        utmUrl={utmUrl}
        scheduledLabel={scheduledLabel}
        substrateId={substrateId}
        cutShape={cutShape}
        exportRef={exportRef}
        exportId={exportElementId}
      />
    </div>
  );
}
