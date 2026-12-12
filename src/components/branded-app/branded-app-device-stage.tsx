import { useEffect, useMemo, useRef, useState } from "react";
import {
  DeviceMobile as Smartphone,
  Monitor,
  QrCode,
  Copy,
  Check,
  ArrowSquareOut,
  MapPin,
  ArrowsOutSimple,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { PwaSplashPreview } from "@/components/pwa/PwaSplashPreview";
import { generateQrCodeDataUri } from "@/lib/qr-code";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { cn } from "@/lib/utils";
import type {
  BrandedAppRuntimeBundleDTO,
  BrandedAppSelectedTarget,
} from "@/types/branded-app";

const PREVIEW_READY = "WAESY_APP_PREVIEW_READY";
const PREVIEW_STATE = "WAESY_APP_PREVIEW_STATE";
export const WAESY_APP_PREVIEW_SELECT_SECTION = "WAESY_APP_PREVIEW_SELECT_SECTION";
export const WAESY_APP_PREVIEW_SELECT_TARGET = "WAESY_APP_PREVIEW_SELECT_TARGET";
export const WAESY_APP_PREVIEW_SECTION_ACTION = "WAESY_APP_PREVIEW_SECTION_ACTION";

export type StageSectionQuickAction =
  | "move_up"
  | "move_down"
  | "duplicate"
  | "toggle_active"
  | "delete";

const MOBILE_VIEWPORT_WIDTH = 390;
const MOBILE_VIEWPORT_HEIGHT = 760;
const DESKTOP_VIEWPORT_WIDTH = 1280;
const DESKTOP_VIEWPORT_HEIGHT = 800;

export interface BrandedAppDeviceStageProps {
  slug: string;
  cacheVersion?: number;
  liveBundle: BrandedAppRuntimeBundleDTO | null;
  previewMode: "app" | "splash";
  onPreviewModeChange: (mode: "app" | "splash") => void;
  previewDevice: "mobile" | "desktop";
  onPreviewDeviceChange: (device: "mobile" | "desktop") => void;
  activeTabId?: string;
  selectedSectionId?: string | null;
  selectedTarget?: BrandedAppSelectedTarget;
  appUrl: string;
  customDomainStatus?: string | null;
  cityTargetingEnabled?: boolean;
  onSelectSection?: (sectionId: string) => void;
  onSelectTarget?: (target: BrandedAppSelectedTarget) => void;
  onSectionQuickAction?: (sectionId: string, action: StageSectionQuickAction) => void;
}

export function BrandedAppDeviceStage({
  slug,
  cacheVersion = 1,
  liveBundle,
  previewMode,
  onPreviewModeChange,
  previewDevice,
  onPreviewDeviceChange,
  activeTabId,
  selectedSectionId,
  selectedTarget,
  appUrl,
  customDomainStatus,
  cityTargetingEnabled,
  onSelectSection,
  onSelectTarget,
  onSectionQuickAction,
}: BrandedAppDeviceStageProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const modalIframeRef = useRef<HTMLIFrameElement | null>(null);
  const stageWellRef = useRef<HTMLDivElement | null>(null);
  const modalWellRef = useRef<HTMLDivElement | null>(null);
  const [iframeReady, setIframeReady] = useState(false);
  const [interactionMode, setInteractionMode] = useState<"builder" | "preview">("builder");
  const [previewCity, setPreviewCity] = useState("");
  const [qrOpen, setQrOpen] = useState(false);
  const [desktopModalOpen, setDesktopModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [zoomMode, setZoomMode] = useState<"fit" | "100">("fit");
  const [stageBounds, setStageBounds] = useState({ width: MOBILE_VIEWPORT_WIDTH + 48, height: MOBILE_VIEWPORT_HEIGHT + 48 });
  const [modalStageWidth, setModalStageWidth] = useState(960);

  const previewUrl = useMemo(() => {
    const clean = encodeURIComponent(String(slug || "app").trim() || "app");
    return `/app/preview/${clean}`;
  }, [slug]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const el = stageWellRef.current;
    if (!el) return;
    const updateBounds = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0) {
        setStageBounds({
          width: Math.max(260, w - 32),
          height: h > 0 ? Math.max(360, h - 32) : MOBILE_VIEWPORT_HEIGHT,
        });
      }
    };
    updateBounds();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(updateBounds);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", updateBounds);
    return () => window.removeEventListener("resize", updateBounds);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !desktopModalOpen) return;
    const el = modalWellRef.current;
    if (!el) return;
    const updateModalWidth = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setModalStageWidth(Math.max(480, w - 24));
      }
    };
    updateModalWidth();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(updateModalWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", updateModalWidth);
    return () => window.removeEventListener("resize", updateModalWidth);
  }, [desktopModalOpen]);

  const sendStateToIframe = () => {
    if (typeof window === "undefined" || !liveBundle) return;
    const payloadMsg = {
      type: PREVIEW_STATE,
      payload: {
        bundle: liveBundle,
        activeTabId: activeTabId || undefined,
        activeCity: previewCity.trim() || null,
        selectedSectionId: selectedSectionId ?? null,
        selectedTarget: selectedTarget ?? (selectedSectionId ? { kind: "section", id: selectedSectionId } : null),
        interactionMode,
      },
    };
    for (const targetWindow of [
      iframeRef.current?.contentWindow,
      modalIframeRef.current?.contentWindow,
    ]) {
      if (!targetWindow) continue;
      try {
        targetWindow.postMessage(payloadMsg, window.location.origin);
      } catch {
        // Ignora erro antes da hidratação do iframe
      }
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === PREVIEW_READY) {
        setIframeReady(true);
        sendStateToIframe();
      } else if (
        event.data?.type === WAESY_APP_PREVIEW_SELECT_TARGET &&
        event.data?.target
      ) {
        onSelectTarget?.(event.data.target as BrandedAppSelectedTarget);
      } else if (
        event.data?.type === WAESY_APP_PREVIEW_SELECT_SECTION &&
        typeof event.data?.sectionId === "string"
      ) {
        onSelectSection?.(event.data.sectionId);
      } else if (
        event.data?.type === WAESY_APP_PREVIEW_SECTION_ACTION &&
        typeof event.data?.sectionId === "string" &&
        typeof event.data?.action === "string"
      ) {
        onSectionQuickAction?.(
          event.data.sectionId,
          event.data.action as StageSectionQuickAction,
        );
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [
    liveBundle,
    activeTabId,
    previewCity,
    selectedSectionId,
    selectedTarget,
    interactionMode,
    onSelectSection,
    onSelectTarget,
    onSectionQuickAction,
  ]);

  useEffect(() => {
    if (!iframeReady) return;
    sendStateToIframe();
  }, [iframeReady, liveBundle, activeTabId, previewCity, selectedSectionId, selectedTarget, interactionMode]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      toast.success("Link oficial do app copiado!");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Não foi possível copiar o link.");
    }
  };

  const effectiveDevice = previewMode === "splash" ? "mobile" : previewDevice;
  const targetViewportWidth =
    effectiveDevice === "desktop" ? DESKTOP_VIEWPORT_WIDTH : MOBILE_VIEWPORT_WIDTH;
  const targetViewportHeight =
    effectiveDevice === "desktop" ? DESKTOP_VIEWPORT_HEIGHT : MOBILE_VIEWPORT_HEIGHT;
  const stageScale = useMemo(() => {
    if (zoomMode === "100") {
      const maxWidthScale = stageBounds.width / targetViewportWidth;
      return Math.max(0.32, Math.min(1, Number(maxWidthScale.toFixed(4))));
    }
    const widthScale = stageBounds.width / targetViewportWidth;
    const heightScale = stageBounds.height / targetViewportHeight;
    const raw = Math.min(widthScale, heightScale);
    return Math.max(0.32, Math.min(1, Number(raw.toFixed(4))));
  }, [stageBounds.height, stageBounds.width, targetViewportHeight, targetViewportWidth, zoomMode]);
  const scaledStageHeight = Math.round(targetViewportHeight * stageScale);
  const zoomPercent = Math.round(stageScale * 100);

  const modalDesktopScale = useMemo(() => {
    const raw = modalStageWidth / DESKTOP_VIEWPORT_WIDTH;
    return Math.max(0.4, Math.min(1, Number(raw.toFixed(4))));
  }, [modalStageWidth]);
  const scaledModalHeight = Math.round(DESKTOP_VIEWPORT_HEIGHT * modalDesktopScale);

  return (
    <div className="flex-1 min-w-0 w-full h-full flex flex-col overflow-hidden bg-muted/25">
      {/* Barra de Controles de Viewport estilo OmniBuilder (BuilderViewportFrame) */}
      <div className="min-h-14 py-2 px-3 sm:px-4 border-b border-border/70 bg-card/90 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="flex items-center gap-1 rounded-xl bg-muted/50 p-1">
            <Button
              type="button"
              variant={previewMode === "app" ? "secondary" : "ghost"}
              onClick={() => onPreviewModeChange("app")}
              className={cn(
                "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                previewMode === "app"
                  ? "bg-background text-foreground hover:bg-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              App Ao Vivo
            </Button>
            <Button
              type="button"
              variant={previewMode === "splash" ? "secondary" : "ghost"}
              onClick={() => onPreviewModeChange("splash")}
              className={cn(
                "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                previewMode === "splash"
                  ? "bg-background text-foreground hover:bg-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Abertura
            </Button>
          </div>

          {previewMode === "app" && (
            <div className="flex items-center gap-1 rounded-xl bg-muted/50 p-1" role="group" aria-label="Modo do palco">
              <Button
                type="button"
                variant={interactionMode === "builder" ? "secondary" : "ghost"}
                onClick={() => setInteractionMode("builder")}
                className={cn(
                  "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  interactionMode === "builder"
                    ? "bg-background text-foreground hover:bg-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Construtor
              </Button>
              <Button
                type="button"
                variant={interactionMode === "preview" ? "secondary" : "ghost"}
                onClick={() => setInteractionMode("preview")}
                className={cn(
                  "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  interactionMode === "preview"
                    ? "bg-background text-foreground hover:bg-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Testar App
              </Button>
            </div>
          )}

          {previewMode === "app" && (
            <div className="flex items-center gap-1 rounded-xl bg-muted/50 p-1">
              <Button
                type="button"
                variant={previewDevice === "mobile" ? "secondary" : "ghost"}
                onClick={() => onPreviewDeviceChange("mobile")}
                aria-label="Visualizar como celular (390px)"
                className={cn(
                  "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  previewDevice === "mobile"
                    ? "bg-background text-foreground hover:bg-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Smartphone className="size-4" weight="bold" />
                <span className="hidden xl:inline">Celular</span>
              </Button>
              <Button
                type="button"
                variant={previewDevice === "desktop" ? "secondary" : "ghost"}
                onClick={() => onPreviewDeviceChange("desktop")}
                aria-label="Visualizar em tela larga (1280px)"
                className={cn(
                  "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  previewDevice === "desktop"
                    ? "bg-background text-foreground hover:bg-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Monitor className="size-4" weight="bold" />
                <span className="hidden xl:inline">Desktop</span>
              </Button>
              {previewDevice === "desktop" && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setDesktopModalOpen(true)}
                  aria-label="Expandir palco desktop"
                  className="size-11 min-h-11 min-w-11 p-0 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ArrowsOutSimple className="size-4" weight="bold" />
                </Button>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="hidden sm:flex items-center gap-1 rounded-xl bg-muted/50 p-1">
            <Button
              type="button"
              variant={zoomMode === "fit" ? "secondary" : "ghost"}
              onClick={() => setZoomMode("fit")}
              className={cn(
                "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                zoomMode === "fit"
                  ? "bg-background text-foreground hover:bg-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Ajustar ({zoomPercent}%)
            </Button>
            <Button
              type="button"
              variant={zoomMode === "100" ? "secondary" : "ghost"}
              onClick={() => setZoomMode("100")}
              className={cn(
                "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                zoomMode === "100"
                  ? "bg-background text-foreground hover:bg-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              100%
            </Button>
          </div>

          {customDomainStatus === "active" && (
            <Badge variant="secondary" className="text-xs">
              Domínio Próprio
            </Badge>
          )}
          <Badge variant="outline" className="font-mono text-xs">
            {effectiveDevice === "desktop" ? "1280px" : "390px"} · v{cacheVersion}
          </Badge>
        </div>
      </div>

      {cityTargetingEnabled && previewMode === "app" && (
        <div className="border-b border-border/60 bg-background px-4 py-2 flex items-center gap-2 shrink-0">
          <MapPin className="size-4 text-primary shrink-0" weight="bold" />
          <Input
            value={previewCity}
            onChange={(e) => setPreviewCity(e.target.value)}
            placeholder="Simular cidade (ex: Chapecó)"
            className="h-11 min-h-11 border-0 bg-transparent px-0 text-xs focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      )}

      {/* Área Central do Canvas (Full-Bleed com dispositivo perfeitamente centralizado) */}
      <div
        ref={stageWellRef}
        className="flex-1 min-h-0 w-full overflow-y-auto p-4 sm:p-6 flex flex-col items-center justify-start"
      >
        {previewMode === "splash" ? (
          <div
            style={{ height: `${scaledStageHeight}px` }}
            className="w-full flex justify-center overflow-hidden shrink-0"
          >
            <div
              style={{
                width: `${MOBILE_VIEWPORT_WIDTH}px`,
                height: `${MOBILE_VIEWPORT_HEIGHT}px`,
                transform: stageScale < 1 ? `scale(${stageScale})` : undefined,
                transformOrigin: "top center",
              }}
              className="rounded-3xl border border-border overflow-hidden bg-background shrink-0"
            >
              <PwaSplashPreview
                appName={liveBundle?.appConfig?.app_name || "Meu App"}
                shortName={liveBundle?.appConfig?.short_name || "App"}
                themeColor={liveBundle?.appConfig?.theme_color || TOKEN_HEX.neutral900}
                backgroundColor={liveBundle?.appConfig?.background_color || TOKEN_HEX.white}
                iconUrl={liveBundle?.appConfig?.logo_square_url || liveBundle?.store?.logo_url || null}
                splashImageUrl={liveBundle?.appConfig?.splash_image_url || liveBundle?.appConfig?.logo_square_url || null}
                animationType={
                  liveBundle?.appConfig?.entry_animation === "slide_up" ||
                  liveBundle?.appConfig?.entry_animation === "none"
                    ? "fade"
                    : liveBundle?.appConfig?.entry_animation || "pulse"
                }
              />
            </div>
          </div>
        ) : (
          <div className="w-full flex flex-col items-center gap-3 shrink-0">
            <div
              style={{ height: `${scaledStageHeight}px` }}
              className="w-full flex justify-center overflow-hidden"
            >
              <div
                style={{
                  width: `${targetViewportWidth}px`,
                  height: `${targetViewportHeight}px`,
                  transform: stageScale < 1 ? `scale(${stageScale})` : undefined,
                  transformOrigin: "top center",
                }}
                className={cn(
                  "border border-border overflow-hidden bg-background shrink-0 transition-transform",
                  previewDevice === "mobile" ? "rounded-3xl" : "rounded-2xl",
                )}
              >
                <iframe
                  ref={iframeRef}
                  src={previewUrl}
                  title={`Prévia isolada do app ${liveBundle?.appConfig?.app_name || slug}`}
                  onLoad={() => sendStateToIframe()}
                  className="size-full border-0 bg-background block"
                />
              </div>
            </div>
            {previewDevice === "desktop" && (
              <div className="flex justify-center pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDesktopModalOpen(true)}
                  className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ArrowsOutSimple className="size-4" weight="bold" />
                  <span>Expandir Palco Desktop (1280x800)</span>
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Rodapé Compacto de Compartilhamento & QR Code */}
      <div className="border-t border-border/70 bg-card/90 px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <span className="text-xs font-mono text-muted-foreground truncate min-w-0 max-w-full sm:max-w-md">
          {appUrl}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={handleCopyUrl}
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {copied ? <Check className="size-4" weight="bold" /> : <Copy className="size-4" weight="bold" />}
            <span>{copied ? "Copiado" : "Copiar"}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setQrOpen(true)}
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <QrCode className="size-4" weight="bold" />
            <span>QR Code</span>
          </Button>
          <Button
            asChild
            variant="outline"
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <a href={appUrl} target="_blank" rel="noopener noreferrer">
              <ArrowSquareOut className="size-4" weight="bold" />
              <span>Abrir</span>
            </a>
          </Button>
        </div>
      </div>

      <Dialog open={desktopModalOpen} onOpenChange={setDesktopModalOpen}>
        <DialogContent className="max-w-6xl rounded-2xl p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              Visualização Desktop (1280x800)
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {appUrl}
            </DialogDescription>
          </DialogHeader>
          <div
            ref={modalWellRef}
            className="rounded-2xl bg-muted/30 p-3 flex justify-center overflow-hidden"
          >
            <div
              style={{ height: `${scaledModalHeight}px` }}
              className="w-full flex justify-center overflow-hidden"
            >
              <div
                style={{
                  width: `${DESKTOP_VIEWPORT_WIDTH}px`,
                  height: `${DESKTOP_VIEWPORT_HEIGHT}px`,
                  transform: modalDesktopScale < 1 ? `scale(${modalDesktopScale})` : undefined,
                  transformOrigin: "top center",
                }}
                className="rounded-2xl border border-border overflow-hidden bg-background shrink-0"
              >
                <iframe
                  ref={modalIframeRef}
                  src={previewUrl}
                  title={`Prévia widescreen do app ${liveBundle?.appConfig?.app_name || slug}`}
                  onLoad={() => sendStateToIframe()}
                  className="size-full border-0 bg-background block"
                />
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={qrOpen} onOpenChange={setQrOpen}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              QR Code do Aplicativo
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Escaneie para abrir ou instalar o aplicativo.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center gap-3 py-2">
            <div className="p-3 rounded-2xl border border-border bg-background">
              <img
                src={generateQrCodeDataUri(appUrl)}
                alt={`QR Code para instalar ${appUrl}`}
                className="size-48"
              />
            </div>
            <p className="text-xs font-mono text-muted-foreground text-center break-all">
              {appUrl}
            </p>
            <Button
              type="button"
              variant="default"
              onClick={handleCopyUrl}
              className="w-full h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Copy className="size-4" weight="bold" />
              <span>Copiar Link Oficial</span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
