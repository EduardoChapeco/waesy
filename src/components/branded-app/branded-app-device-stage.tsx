import { useEffect, useMemo, useRef, useState } from "react";
import {
  DeviceMobile as Smartphone,
  Monitor,
  MapPin,
  ArrowsOutSimple,
  SlidersHorizontal,
} from "@phosphor-icons/react";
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
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { PwaSplashPreview } from "@/components/pwa/PwaSplashPreview";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { cn } from "@/lib/utils";
import {
  BRIDGE_PROTOCOL_CHANNEL,
  BRIDGE_PROTOCOL_VERSION,
  createBridgeSessionNonce,
} from "@/features/branded-app/bridge/protocol";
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
  | "delete"
  | "insert_after"
  | "apply_recommended_template"
  | "open_section_picker";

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
  const bridgeNonceRef = useRef<string>(createBridgeSessionNonce());
  const latestPropsRef = useRef({
    liveBundle,
    activeTabId,
    previewCity: "",
    selectedSectionId,
    selectedTarget,
    interactionMode: "builder" as "builder" | "preview",
    onSelectSection,
    onSelectTarget,
    onSectionQuickAction,
  });
  const [iframeReady, setIframeReady] = useState(false);
  const [interactionMode, setInteractionMode] = useState<"builder" | "preview">("builder");
  const [previewCity, setPreviewCity] = useState("");
  const [desktopModalOpen, setDesktopModalOpen] = useState(false);
  const [zoomMode, setZoomMode] = useState<"fit" | "100">("fit");
  const [stageBounds, setStageBounds] = useState({
    width: MOBILE_VIEWPORT_WIDTH + 48,
    height: MOBILE_VIEWPORT_HEIGHT + 48,
  });
  const [modalStageWidth, setModalStageWidth] = useState(960);

  latestPropsRef.current = {
    liveBundle,
    activeTabId,
    previewCity,
    selectedSectionId,
    selectedTarget,
    interactionMode,
    onSelectSection,
    onSelectTarget,
    onSectionQuickAction,
  };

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
    if (typeof window === "undefined") return;
    const cur = latestPropsRef.current;
    if (!cur.liveBundle) return;
    const payloadMsg = {
      channel: BRIDGE_PROTOCOL_CHANNEL,
      version: BRIDGE_PROTOCOL_VERSION,
      nonce: bridgeNonceRef.current,
      type: PREVIEW_STATE,
      payload: {
        bundle: cur.liveBundle,
        activeTabId: cur.activeTabId || undefined,
        activeCity: cur.previewCity.trim() || null,
        selectedSectionId: cur.selectedSectionId ?? null,
        selectedTarget:
          cur.selectedTarget ??
          (cur.selectedSectionId ? { kind: "section", id: cur.selectedSectionId } : null),
        interactionMode: cur.interactionMode,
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

  // Listener registrado UMA única vez (sem churn a cada tecla) com verificação estrita de origin + source
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const validSource =
        event.source === iframeRef.current?.contentWindow ||
        event.source === modalIframeRef.current?.contentWindow;
      if (!validSource) return;

      const cur = latestPropsRef.current;
      if (event.data?.type === PREVIEW_READY) {
        setIframeReady(true);
        sendStateToIframe();
      } else if (
        event.data?.type === WAESY_APP_PREVIEW_SELECT_TARGET &&
        event.data?.target
      ) {
        cur.onSelectTarget?.(event.data.target as BrandedAppSelectedTarget);
      } else if (
        event.data?.type === WAESY_APP_PREVIEW_SELECT_SECTION &&
        typeof event.data?.sectionId === "string"
      ) {
        cur.onSelectSection?.(event.data.sectionId);
      } else if (
        event.data?.type === WAESY_APP_PREVIEW_SECTION_ACTION &&
        typeof event.data?.sectionId === "string" &&
        typeof event.data?.action === "string"
      ) {
        cur.onSectionQuickAction?.(
          event.data.sectionId,
          event.data.action as StageSectionQuickAction,
        );
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // Sincronia coalescida (evita flood de serialização em bursts rápidos de digitação)
  useEffect(() => {
    if (!iframeReady) return;
    const timer = window.setTimeout(() => {
      sendStateToIframe();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [
    iframeReady,
    liveBundle,
    activeTabId,
    previewCity,
    selectedSectionId,
    selectedTarget,
    interactionMode,
  ]);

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

  const hasActiveSimulation = previewMode === "splash" || Boolean(previewCity.trim());

  return (
    <div
      data-testid="branded-app-device-stage"
      className="flex-1 min-w-0 w-full h-full flex flex-col overflow-hidden bg-muted/25"
    >
      {/* Barra Única e Enxuta de Controles do Palco (Zero Barras Empilhadas / Zero Rodapé Duplicado) */}
      <div className="min-h-14 py-2 px-3 sm:px-4 border-b border-border/60 bg-card/85 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {/* Modo Construtor vs Testar */}
          <div className="flex items-center gap-1 rounded-xl bg-muted/60 p-1" role="group" aria-label="Modo do palco">
            <Button
              type="button"
              variant={interactionMode === "builder" ? "secondary" : "ghost"}
              onClick={() => {
                setInteractionMode("builder");
                onPreviewModeChange("app");
              }}
              className={cn(
                "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                interactionMode === "builder" && previewMode === "app"
                  ? "bg-background text-foreground hover:bg-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Construtor
            </Button>
            <Button
              type="button"
              variant={interactionMode === "preview" && previewMode === "app" ? "secondary" : "ghost"}
              onClick={() => {
                setInteractionMode("preview");
                onPreviewModeChange("app");
              }}
              className={cn(
                "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                interactionMode === "preview" && previewMode === "app"
                  ? "bg-background text-foreground hover:bg-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Testar
            </Button>
          </div>

          {/* Dispositivo */}
          <div className="flex items-center gap-1 rounded-xl bg-muted/60 p-1" role="group" aria-label="Dispositivo">
            <Button
              type="button"
              variant={effectiveDevice === "mobile" ? "secondary" : "ghost"}
              onClick={() => {
                onPreviewModeChange("app");
                onPreviewDeviceChange("mobile");
              }}
              aria-label="Visualizar como celular (390px)"
              className={cn(
                "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                effectiveDevice === "mobile"
                  ? "bg-background text-foreground hover:bg-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Smartphone className="size-4" weight="bold" />
              <span className="hidden xl:inline">Celular</span>
            </Button>
            <Button
              type="button"
              variant={effectiveDevice === "desktop" ? "secondary" : "ghost"}
              onClick={() => {
                onPreviewModeChange("app");
                onPreviewDeviceChange("desktop");
              }}
              aria-label="Visualizar em tela larga (1280px)"
              className={cn(
                "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                effectiveDevice === "desktop"
                  ? "bg-background text-foreground hover:bg-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Monitor className="size-4" weight="bold" />
              <span className="hidden xl:inline">Desktop</span>
            </Button>
            {effectiveDevice === "desktop" && (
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
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Zoom compacto */}
          <Button
            type="button"
            variant="ghost"
            onClick={() => setZoomMode((prev) => (prev === "fit" ? "100" : "fit"))}
            aria-label="Alternar escala de visualização"
            className="hidden sm:inline-flex h-11 min-h-11 px-3 rounded-lg text-xs font-mono font-semibold text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {zoomMode === "fit" ? `${zoomPercent}%` : "100%"}
          </Button>

          {/* Popover de Simulação (Splash + Cidade + Versão) — elimina barras extras */}
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant={hasActiveSimulation ? "secondary" : "outline"}
                aria-label="Opções de simulação do palco"
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <SlidersHorizontal className="size-4" weight="bold" />
                <span className="hidden sm:inline">Simular</span>
                {hasActiveSimulation && (
                  <span className="size-2 rounded-full bg-primary" aria-hidden="true" />
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 rounded-2xl p-4 space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-bold text-foreground">Visualização</p>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted/60 p-1">
                  <button
                    type="button"
                    onClick={() => onPreviewModeChange("app")}
                    className={cn(
                      "h-11 min-h-11 rounded-lg text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      previewMode === "app"
                        ? "bg-background text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    App Ao Vivo
                  </button>
                  <button
                    type="button"
                    onClick={() => onPreviewModeChange("splash")}
                    className={cn(
                      "h-11 min-h-11 rounded-lg text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      previewMode === "splash"
                        ? "bg-background text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Abertura (Splash)
                  </button>
                </div>
              </div>

              {cityTargetingEnabled && (
                <div className="space-y-2 pt-2 border-t border-border/60">
                  <p className="text-xs font-bold text-foreground flex items-center gap-2">
                    <MapPin className="size-3.5 text-primary" weight="bold" />
                    <span>Simular Cidade</span>
                  </p>
                  <Input
                    value={previewCity}
                    onChange={(e) => setPreviewCity(e.target.value)}
                    placeholder="Ex: Chapecó"
                    aria-label="Simular cidade no app"
                    className="h-11 min-h-11 rounded-xl text-xs bg-background"
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60 text-xs text-muted-foreground">
                <span>
                  {effectiveDevice === "desktop" ? "1280×800" : "390×760"} · v{cacheVersion}
                </span>
                {customDomainStatus === "active" && (
                  <Badge variant="secondary" className="text-2xs">
                    Domínio Ativo
                  </Badge>
                )}
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {/* Área Central do Canvas (Full-Bleed com respiro total para o dispositivo) */}
      <div
        ref={stageWellRef}
        className="flex-1 min-h-0 w-full overflow-y-auto p-4 sm:p-6 flex flex-col items-center justify-start"
      >
        {/* Iframe montado UMA ÚNICA VEZ por slug; modo Splash sobrepõe sem desmontar nem perder scroll/seleção */}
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
                "relative border border-border overflow-hidden bg-background shrink-0 transition-transform",
                effectiveDevice === "mobile" ? "rounded-3xl" : "rounded-2xl",
              )}
            >
              <iframe
                ref={iframeRef}
                src={previewUrl}
                title={`Prévia isolada do app ${liveBundle?.appConfig?.app_name || slug}`}
                onLoad={() => sendStateToIframe()}
                className="size-full border-0 bg-background block"
              />
              {previewMode === "splash" && (
                <div className="absolute inset-0 z-20 bg-background">
                  <PwaSplashPreview
                    appName={liveBundle?.appConfig?.app_name || "Meu App"}
                    shortName={liveBundle?.appConfig?.short_name || "App"}
                    themeColor={liveBundle?.appConfig?.theme_color || TOKEN_HEX.neutral900}
                    backgroundColor={liveBundle?.appConfig?.background_color || TOKEN_HEX.white}
                    iconUrl={liveBundle?.appConfig?.logo_square_url || liveBundle?.store?.logo_url || null}
                    splashImageUrl={
                      liveBundle?.appConfig?.splash_image_url ||
                      liveBundle?.appConfig?.logo_square_url ||
                      null
                    }
                    animationType={
                      liveBundle?.appConfig?.entry_animation === "slide_up" ||
                      liveBundle?.appConfig?.entry_animation === "none"
                        ? "fade"
                        : liveBundle?.appConfig?.entry_animation || "pulse"
                    }
                  />
                </div>
              )}
            </div>
          </div>
          {previewDevice === "desktop" && previewMode === "app" && (
            <div className="flex justify-center pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDesktopModalOpen(true)}
                className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowsOutSimple className="size-4" weight="bold" />
                <span>Expandir Palco Desktop (1280×800)</span>
              </Button>
            </div>
          )}
        </div>
      </div>

      <Dialog open={desktopModalOpen} onOpenChange={setDesktopModalOpen}>
        <DialogContent className="max-w-6xl rounded-2xl p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              Visualização Desktop (1280×800)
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
    </div>
  );
}
