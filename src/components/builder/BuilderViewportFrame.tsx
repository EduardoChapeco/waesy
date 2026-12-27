import * as React from "react";
import { Monitor, Smartphone, Tablet, Maximize2, Layers, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

export type BuilderViewportMode = "desktop" | "tablet" | "mobile" | "native_app";
export type BuilderOrientation = "portrait" | "landscape";
export type BuilderZoomMode = "fit" | 0.5 | 0.75 | 1;

export const VIEWPORT_LOGICAL_WIDTHS: Record<BuilderViewportMode, number> = {
  desktop: 1280,
  tablet: 768,
  mobile: 390,
  native_app: 390,
};

export const VIEWPORT_LANDSCAPE_WIDTHS: Record<BuilderViewportMode, number> = {
  desktop: 1280,
  tablet: 1024,
  mobile: 844,
  native_app: 844,
};

export const VIEWPORT_LABELS: Record<BuilderViewportMode, string> = {
  desktop: "Desktop",
  tablet: "Tablet",
  mobile: "Mobile Web",
  native_app: "App Nativo",
};

export interface BuilderViewportFrameProps {
  viewport: BuilderViewportMode;
  onChangeViewport?: (vp: BuilderViewportMode) => void;
  themeStyle?: React.CSSProperties;
  isolationScheme?: "light" | "dark";
  zoomMode?: BuilderZoomMode;
  onChangeZoomMode?: (zoom: BuilderZoomMode) => void;
  showControlsBar?: boolean;
  sectionToolbarSlot?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/**
 * BuilderViewportFrame — Janela de Visualização Contida com Scroll Interno
 *
 * Isola o canvas do site contra vazamentos horizontais/verticais no editor:
 * 1. Usa ResizeObserver para escalar automaticamente a largura lógica (1280/768/390px)
 *    ao espaço disponível sem comprimir layouts desktop nem escapar das bordas.
 * 2. Aplica `transform: translateZ(0)` no scrollport interno para prender qualquer
 *    elemento `position: fixed` ou `sticky` dentro da janela de visualização.
 */
export const BuilderViewportFrame: React.FC<BuilderViewportFrameProps> = ({
  viewport,
  onChangeViewport,
  themeStyle,
  isolationScheme,
  zoomMode: controlledZoomMode,
  onChangeZoomMode,
  showControlsBar = true,
  sectionToolbarSlot,
  children,
  className,
}) => {
  const hostRef = React.useRef<HTMLDivElement>(null);
  const [internalZoom, setInternalZoom] = React.useState<BuilderZoomMode>("fit");
  const [orientation, setOrientation] = React.useState<BuilderOrientation>("portrait");
  const zoomMode = controlledZoomMode ?? internalZoom;
  const setZoomMode = onChangeZoomMode ?? setInternalZoom;

  const [hostSize, setHostSize] = React.useState<{ width: number; height: number }>({
    width: 960,
    height: 700,
  });

  React.useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setHostSize({ width: rect.width, height: rect.height });
      }
    };

    measure();
    const observer = new ResizeObserver(() => measure());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const canRotate = viewport === "tablet" || viewport === "mobile" || viewport === "native_app";
  const effectiveOrientation: BuilderOrientation = canRotate ? orientation : "portrait";
  const logicalWidth =
    effectiveOrientation === "landscape"
      ? VIEWPORT_LANDSCAPE_WIDTHS[viewport]
      : VIEWPORT_LOGICAL_WIDTHS[viewport];
  const horizontalPad = viewport === "desktop" ? 24 : 32;
  const verticalPad = 24;
  const usableWidth = Math.max(280, hostSize.width - horizontalPad);
  const usableHeight = Math.max(360, hostSize.height - verticalPad);

  const scale =
    zoomMode === "fit"
      ? Math.min(1, Math.max(0.32, usableWidth / logicalWidth))
      : zoomMode;

  const isScaledDown = scale < 0.995;
  const visualWidth = Math.round(logicalWidth * scale);
  const visualHeight = Math.max(320, usableHeight);
  const innerLogicalHeight = Math.round(visualHeight / scale);

  const zoomPercent = Math.round(scale * 100);

  return (
    <div
      className={cn(
        "flex-1 min-w-0 w-full h-full flex flex-col overflow-hidden bg-muted/20",
        className,
      )}
    >
      {showControlsBar && (
        <div className="waesy-tab-strip min-h-14 py-1 px-3 sm:px-4 border-b border-border/70 bg-card/90 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0 shrink-0">
            <span className="text-2xs font-mono font-semibold px-2 py-1 rounded-md bg-muted text-foreground shrink-0">
              {VIEWPORT_LABELS[viewport]} · {logicalWidth}px
            </span>
            {onChangeViewport && (
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: "desktop", label: "PC", Icon: Monitor },
                    { id: "tablet", label: "Tablet", Icon: Tablet },
                    { id: "mobile", label: "Mobile", Icon: Smartphone },
                    { id: "native_app", label: "App Nativo", Icon: Layers },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onChangeViewport(item.id)}
                    aria-label={`Visualizar em ${item.label}`}
                    className={cn(
                      "h-11 min-h-11 px-3 rounded-lg text-2xs font-bold flex items-center gap-1 cursor-pointer transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      viewport === item.id
                        ? "bg-primary/15 text-primary"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
                    )}
                  >
                    <item.Icon className="size-3.5" />
                    <span className="hidden md:inline">{item.label}</span>
                  </button>
                ))}
                {canRotate && (
                  <button
                    type="button"
                    data-testid="builder-orientation-toggle"
                    onClick={() =>
                      setOrientation((prev) => (prev === "portrait" ? "landscape" : "portrait"))
                    }
                    aria-label={
                      effectiveOrientation === "portrait"
                        ? "Girar para paisagem"
                        : "Girar para retrato"
                    }
                    title={
                      effectiveOrientation === "portrait"
                        ? "Retrato → Paisagem"
                        : "Paisagem → Retrato"
                    }
                    className={cn(
                      "h-11 min-h-11 px-3 rounded-lg text-2xs font-bold flex items-center gap-1 cursor-pointer transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      effectiveOrientation === "landscape"
                        ? "bg-muted text-foreground border border-border"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
                    )}
                  >
                    <RotateCcw className="size-3.5" />
                    <span className="hidden lg:inline">
                      {effectiveOrientation === "portrait" ? "Retrato" : "Paisagem"}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <span className="text-2xs text-muted-foreground hidden lg:inline mr-1">
              Zoom {zoomPercent}%
            </span>
            {(
              [
                { id: "fit", label: "Ajustar" },
                { id: 0.5, label: "50%" },
                { id: 0.75, label: "75%" },
                { id: 1, label: "100%" },
              ] as const
            ).map((opt) => (
              <button
                key={String(opt.id)}
                type="button"
                onClick={() => setZoomMode(opt.id)}
                className={cn(
                  "h-11 min-h-11 px-3 rounded-lg text-2xs font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring flex items-center gap-1 shrink-0",
                  zoomMode === opt.id
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
                )}
              >
                {opt.id === "fit" && <Maximize2 className="size-3" />}
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {sectionToolbarSlot && (
        <div
          data-testid="builder-section-toolbar-slot"
          className="waesy-tab-strip px-3 sm:px-4 py-2 border-b border-border/70 bg-background flex items-center justify-between gap-2 shrink-0"
        >
          {sectionToolbarSlot}
        </div>
      )}

      {/* Área hospedeira medida pelo ResizeObserver; barra horizontal só aparece no zoom 100% se maior que a janela */}
      <div
        ref={hostRef}
        className="flex-1 min-w-0 w-full h-full overflow-auto flex items-start justify-center p-3 sm:p-4"
        data-testid="builder-viewport-host"
      >
        <div
          data-testid="builder-viewport-shell"
          data-builder-viewport={viewport}
          style={{
            width: `${visualWidth}px`,
            height: `${visualHeight}px`,
            ...(themeStyle?.backgroundColor ? { backgroundColor: themeStyle.backgroundColor } : {}),
          }}
          className={cn(
            "relative overflow-hidden shrink-0 transition-colors duration-200 bg-background text-foreground",
            viewport === "native_app"
              ? "rounded-3xl border-4 border-foreground/25"
              : viewport === "mobile"
                ? "rounded-2xl border-2 border-border"
                : viewport === "tablet"
                  ? "rounded-xl border border-border"
                  : "rounded-lg border border-border/80",
          )}
        >
          <div
            data-testid="builder-viewport-scrollport"
            data-builder-canvas-isolated={
              isolationScheme ??
              (themeStyle?.colorScheme === "dark" || themeStyle?.colorScheme === "light"
                ? themeStyle.colorScheme
                : undefined)
            }
            style={{
              ...themeStyle,
              width: `${logicalWidth}px`,
              height: `${innerLogicalHeight}px`,
              transform: isScaledDown ? `scale(${scale}) translateZ(0)` : "translateZ(0)",
              transformOrigin: "top left",
            }}
            className="@container bg-background text-foreground overflow-y-auto overflow-x-hidden flex flex-col relative overscroll-contain"
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};
