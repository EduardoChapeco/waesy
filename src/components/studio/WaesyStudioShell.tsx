import React, { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, CheckCircle2, Loader2, Save, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/design-system/components/segmented-control";
import { cn } from "@/lib/utils";

export type StudioDocumentKind =
  | "proposta"
  | "orcamento"
  | "fatura"
  | "contrato"
  | "documento"
  | "apresentacao";

export type StudioCanvasFormat = "a4" | "slides_16_9" | "web";
export type StudioZoomLevel = 75 | 90 | 100 | 110 | 125;

const STUDIO_ZOOM_STEPS: readonly StudioZoomLevel[] = [75, 90, 100, 110, 125];

const STUDIO_ZOOM_SCALE_CLASS: Record<StudioZoomLevel, string> = {
  75: "scale-75 origin-top",
  90: "scale-90 origin-top",
  100: "scale-100 origin-top",
  110: "scale-110 origin-top",
  125: "scale-125 origin-top",
};

const STUDIO_FORMAT_CONTAINER_CLASS: Record<StudioCanvasFormat, string> = {
  a4: "max-w-4xl mx-auto",
  slides_16_9: "max-w-6xl mx-auto aspect-video",
  web: "max-w-none w-full",
};

const KIND_LABELS: Record<StudioDocumentKind, string> = {
  proposta: "Proposta",
  orcamento: "Orçamento",
  fatura: "Fatura",
  contrato: "Contrato",
  documento: "Documento",
  apresentacao: "Apresentação",
};

export interface WaesyStudioShellProps {
  kind: StudioDocumentKind;
  title: string;
  onTitleChange?: (nextTitle: string) => void;
  statusLabel?: string;
  statusVariant?: "default" | "secondary" | "outline" | "destructive";
  backTo?: string;
  onBack?: () => void;
  onSave?: () => void;
  saveLabel?: string;
  isSaving?: boolean;
  hasUnsavedChanges?: boolean;
  showCanvasControls?: boolean;
  canvasFormat?: StudioCanvasFormat;
  onCanvasFormatChange?: (format: StudioCanvasFormat) => void;
  zoom?: StudioZoomLevel;
  onZoomChange?: (zoom: StudioZoomLevel) => void;
  extraActions?: React.ReactNode;
  leftPanel?: React.ReactNode;
  rightPanel?: React.ReactNode;
  fullBleedCanvas?: boolean;
  children: React.ReactNode;
  className?: string;
}

export function WaesyStudioShell({
  kind,
  title,
  onTitleChange,
  statusLabel,
  statusVariant = "secondary",
  backTo,
  onBack,
  onSave,
  saveLabel = "Salvar",
  isSaving = false,
  hasUnsavedChanges = false,
  showCanvasControls = true,
  canvasFormat: controlledFormat,
  onCanvasFormatChange,
  zoom: controlledZoom,
  onZoomChange,
  extraActions,
  leftPanel,
  rightPanel,
  fullBleedCanvas = false,
  children,
  className,
}: WaesyStudioShellProps) {
  const [internalFormat, setInternalFormat] = useState<StudioCanvasFormat>(
    kind === "apresentacao" ? "slides_16_9" : "a4",
  );
  const [internalZoom, setInternalZoom] = useState<StudioZoomLevel>(100);

  const activeFormat = controlledFormat ?? internalFormat;
  const activeZoom = controlledZoom ?? internalZoom;

  const handleFormatChange = (next: string) => {
    const resolved = (next === "slides_16_9" || next === "web" ? next : "a4") as StudioCanvasFormat;
    setInternalFormat(resolved);
    onCanvasFormatChange?.(resolved);
  };

  const handleZoomStep = (delta: -1 | 1) => {
    const idx = STUDIO_ZOOM_STEPS.indexOf(activeZoom);
    const nextIdx = Math.max(0, Math.min(STUDIO_ZOOM_STEPS.length - 1, idx + delta));
    const nextZoom = STUDIO_ZOOM_STEPS[nextIdx] ?? 100;
    setInternalZoom(nextZoom);
    onZoomChange?.(nextZoom);
  };

  const handleZoomReset = () => {
    setInternalZoom(100);
    onZoomChange?.(100);
  };

  return (
    <div
      className={cn(
        "w-full flex flex-col bg-background text-foreground",
        fullBleedCanvas ? "h-dvh overflow-hidden" : "min-h-dvh",
        className,
      )}
    >
      {/* Barra Superior Sticky Full-Page Studio */}
      <header className="sticky top-0 z-30 min-h-16 px-4 py-2 border-b border-border bg-background/95 backdrop-blur flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {backTo ? (
            <Button
              asChild
              variant="ghost"
              size="icon"
              className="size-11 min-h-11 min-w-11 rounded-lg shrink-0"
              aria-label="Voltar"
            >
              <Link to={backTo as any}>
                <ArrowLeft className="size-4" />
              </Link>
            </Button>
          ) : onBack ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onBack}
              className="size-11 min-h-11 min-w-11 rounded-lg shrink-0"
              aria-label="Voltar"
            >
              <ArrowLeft className="size-4" />
            </Button>
          ) : null}

          <Badge variant="outline" className="text-xs font-semibold shrink-0">
            {KIND_LABELS[kind]}
          </Badge>

          {onTitleChange ? (
            <Input
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              aria-label="Título do documento"
              placeholder="Título do documento..."
              className="h-11 min-h-11 max-w-md text-sm font-semibold rounded-lg bg-background"
            />
          ) : (
            <h1 className="text-sm sm:text-base font-semibold text-foreground truncate">
              {title}
            </h1>
          )}

          {statusLabel && (
            <Badge variant={statusVariant} className="text-xs shrink-0 hidden sm:inline-flex">
              {statusLabel}
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {showCanvasControls && (
            <div className="hidden lg:flex items-center gap-2">
              <SegmentedControl
                size="sm"
                value={activeFormat}
                onChange={handleFormatChange}
                options={[
                  { id: "a4", label: "A4" },
                  { id: "slides_16_9", label: "16:9" },
                  { id: "web", label: "Web" },
                ]}
              />
              <div className="inline-flex items-center gap-1 rounded-lg border border-border/70 bg-muted/40 p-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="iconSm"
                  onClick={() => handleZoomStep(-1)}
                  disabled={activeZoom <= STUDIO_ZOOM_STEPS[0]}
                  aria-label="Diminuir zoom"
                  title="Diminuir zoom"
                >
                  <ZoomOut className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleZoomReset}
                  aria-label="Restaurar zoom 100%"
                  title="Restaurar zoom 100%"
                  className="px-2 font-mono text-xs tabular-nums"
                >
                  {activeZoom}%
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="iconSm"
                  onClick={() => handleZoomStep(1)}
                  disabled={activeZoom >= STUDIO_ZOOM_STEPS[STUDIO_ZOOM_STEPS.length - 1]}
                  aria-label="Aumentar zoom"
                  title="Aumentar zoom"
                >
                  <ZoomIn className="size-3.5" />
                </Button>
              </div>
            </div>
          )}

          {hasUnsavedChanges ? (
            <span className="text-xs text-muted-foreground hidden xl:inline">
              Alterações não salvas
            </span>
          ) : (
            <span className="text-xs text-muted-foreground hidden xl:inline-flex items-center gap-1">
              <CheckCircle2 className="size-3.5 text-emerald-600" />
              Sincronizado
            </span>
          )}

          {extraActions}

          {onSave && (
            <Button
              type="button"
              onClick={onSave}
              disabled={isSaving}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2"
            >
              {isSaving ? (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              ) : (
                <Save className="size-4" />
              )}
              <span>{isSaving ? "Salvando..." : saveLabel}</span>
            </Button>
          )}
        </div>
      </header>

      {/* Corpo 3-Pane Responsivo */}
      <div className="flex-1 flex min-h-0">
        {leftPanel && (
          <aside className="hidden xl:flex w-72 shrink-0 flex-col border-r border-border bg-card overflow-y-auto p-4 space-y-4">
            {leftPanel}
          </aside>
        )}

        <main
          className={cn(
            "flex-1 min-w-0 min-h-0",
            fullBleedCanvas
              ? "flex flex-col overflow-hidden bg-muted/40"
              : "overflow-y-auto bg-muted/20 p-4 sm:p-6",
          )}
        >
          <div
            data-studio-format={activeFormat}
            data-studio-zoom={activeZoom}
            className={cn(
              "transition-transform duration-150 motion-reduce:transition-none",
              fullBleedCanvas
                ? "flex-1 min-h-0 flex flex-col w-full"
                : cn("space-y-6", STUDIO_FORMAT_CONTAINER_CLASS[activeFormat]),
              STUDIO_ZOOM_SCALE_CLASS[activeZoom],
            )}
          >
            {children}
          </div>
        </main>

        {rightPanel && (
          <aside className="hidden lg:flex w-80 shrink-0 flex-col border-l border-border bg-card overflow-y-auto p-4 space-y-4">
            {rightPanel}
          </aside>
        )}
      </div>
    </div>
  );
}
