import { useEffect, useMemo, useRef, useState } from "react";
import {
  DeviceMobile as Smartphone,
  Monitor,
  MapPin,
  ArrowsOutSimple,
  SlidersHorizontal,
  ArrowClockwise,
  ArrowSquareOut,
  X,
  MagnifyingGlassPlus,
  Check,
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
const PREVIEW_PING = "WAESY_APP_PREVIEW_PING";
const PREVIEW_STATE = "WAESY_APP_PREVIEW_STATE";
export const WAESY_APP_PREVIEW_SELECT_SECTION = "WAESY_APP_PREVIEW_SELECT_SECTION";
export const WAESY_APP_PREVIEW_SELECT_TARGET = "WAESY_APP_PREVIEW_SELECT_TARGET";
export const WAESY_APP_PREVIEW_SECTION_ACTION = "WAESY_APP_PREVIEW_SECTION_ACTION";
export const WAESY_APP_PREVIEW_TAB_CHANGE = "WAESY_APP_PREVIEW_TAB_CHANGE";

type StageZoomPreset = "fit" | "50" | "75" | "100" | "125";

const STAGE_ZOOM_OPTIONS: Array<{ id: StageZoomPreset; label: string }> = [
  { id: "fit", label: "Ajustar à tela" },
  { id: "50", label: "50%" },
  { id: "75", label: "75%" },
  { id: "100", label: "100%" },
  { id: "125", label: "125%" },
];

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
  onActiveTabChange?: (tabId: string) => void;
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
  onActiveTabChange,
}: BrandedAppDeviceStageProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const modalIframeRef = useRef<HTMLIFrameElement | null>(null);
  const stageWellRef = useRef<HTMLDivElement | null>(null);
  const modalWellRef = useRef<HTMLDivElement | null>(null);
  const bridgeNonceRef = useRef<string>(createBridgeSessionNonce());
  const lastTargetSelectionRef = useRef<{ sectionId: string; ts: number }>({
    sectionId: "",
    ts: 0,
  });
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
    onActiveTabChange,
  });
  const [iframeReady, setIframeReady] = useState(false);
  const [interactionMode, setInteractionMode] = useState<"builder" | "preview">("builder");
  const [previewCity, setPreviewCity] = useState("");
  const [desktopModalOpen, setDesktopModalOpen] = useState(false);
  const [zoomPreset, setZoomPreset] = useState<StageZoomPreset>("fit");
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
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
    onActiveTabChange,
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
          width: Math.max(260, w - 48),
          height: h > 0 ? Math.max(360, h - 56) : MOBILE_VIEWPORT_HEIGHT,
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

  const sendStateToIframe = (overrides?: {
    interactionMode?: "builder" | "preview";
    previewCity?: string;
    forceSync?: boolean;
  }) => {
    if (typeof window === "undefined") return;
    const cur = latestPropsRef.current;
    if (!cur.liveBundle) return;
    const nextMode = overrides?.interactionMode ?? cur.interactionMode;
    const nextCity = (overrides?.previewCity ?? cur.previewCity).trim() || null;
    const payloadMsg = {
      channel: BRIDGE_PROTOCOL_CHANNEL,
      version: BRIDGE_PROTOCOL_VERSION,
      nonce: bridgeNonceRef.current,
      forceSync: Boolean(overrides?.forceSync),
      type: PREVIEW_STATE,
      payload: {
        bundle: cur.liveBundle,
        activeTabId: cur.activeTabId || undefined,
        activeCity: nextCity,
        selectedSectionId: nextMode === "builder" ? (cur.selectedSectionId ?? null) : null,
        selectedTarget:
          nextMode === "builder"
            ? (cur.selectedTarget ??
              (cur.selectedSectionId ? { kind: "section", id: cur.selectedSectionId } : null))
            : null,
        interactionMode: nextMode,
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

  const pingIframes = () => {
    if (typeof window === "undefined") return;
    const pingMsg = {
      channel: BRIDGE_PROTOCOL_CHANNEL,
      version: BRIDGE_PROTOCOL_VERSION,
      nonce: bridgeNonceRef.current,
      type: PREVIEW_PING,
    };
    for (const targetWindow of [
      iframeRef.current?.contentWindow,
      modalIframeRef.current?.contentWindow,
    ]) {
      if (!targetWindow) continue;
      try {
        targetWindow.postMessage(pingMsg, window.location.origin);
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
        sendStateToIframe({ forceSync: true });
      } else if (
        event.data?.type === WAESY_APP_PREVIEW_TAB_CHANGE &&
        typeof event.data?.tabId === "string"
      ) {
        cur.onActiveTabChange?.(event.data.tabId);
      } else if (
        event.data?.type === WAESY_APP_PREVIEW_SELECT_TARGET &&
        event.data?.target
      ) {
        const nextTarget = event.data.target as BrandedAppSelectedTarget;
        if (nextTarget?.kind === "section" && nextTarget.id) {
          lastTargetSelectionRef.current = { sectionId: nextTarget.id, ts: Date.now() };
        }
        cur.onSelectTarget?.(nextTarget);
      } else if (
        event.data?.type === WAESY_APP_PREVIEW_SELECT_SECTION &&
        typeof event.data?.sectionId === "string"
      ) {
        const prev = lastTargetSelectionRef.current;
        if (prev.sectionId === event.data.sectionId && Date.now() - prev.ts < 150) {
          return;
        }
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
    // Elimina corrida de hidratação caso o iframe tenha emitido READY antes do listener subir
    pingIframes();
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
    if (zoomPreset !== "fit") {
      return Number(zoomPreset) / 100;
    }
    const widthScale = stageBounds.width / targetViewportWidth;
    const heightScale = stageBounds.height / targetViewportHeight;
    const raw = Math.min(widthScale, heightScale);
    return Math.max(0.32, Math.min(1, Number(raw.toFixed(4))));
  }, [stageBounds.height, stageBounds.width, targetViewportHeight, targetViewportWidth, zoomPreset]);
  const scaledStageWidth = Math.round(targetViewportWidth * stageScale);
  const scaledStageHeight = Math.round(targetViewportHeight * stageScale);
  const zoomPercent = Math.round(stageScale * 100);

  const modalDesktopScale = useMemo(() => {
    const raw = modalStageWidth / DESKTOP_VIEWPORT_WIDTH;
    return Math.max(0.4, Math.min(1, Number(raw.toFixed(4))));
  }, [modalStageWidth]);
  const scaledModalHeight = Math.round(DESKTOP_VIEWPORT_HEIGHT * modalDesktopScale);

  const hasActiveSimulation = previewMode === "splash" || Boolean(previewCity.trim());

  const handleInteractionModeChange = (nextMode: "builder" | "preview") => {
    setInteractionMode(nextMode);
    onPreviewModeChange("app");
    sendStateToIframe({ interactionMode: nextMode, forceSync: true });
  };

  const handleReloadPreview = () => {
    setIframeReady(false);
    setReloadNonce((n) => n + 1);
  };

  return (
    <div
      data-testid="branded-app-device-stage"
      className="flex-1 min-w-0 w-full h-full flex flex-col overflow-hidden bg-muted/25"
    >
      {/* Barra Única e Enxuta de Controles do Palco */}
      <div className="min-h-14 py-2 px-3 sm:px-4 border-b border-border/60 bg-card/85 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {/* Modo Construtor vs Testar */}
          <div className="flex items-center gap-1 rounded-xl bg-muted/60 p-1" role="group" aria-label="Modo do palco">
            <Button
              type="button"
              variant={interactionMode === "builder" && previewMode === "app" ? "secondary" : "ghost"}
              aria-pressed={interactionMode === "builder" && previewMode === "app"}
              onClick={() => handleInteractionModeChange("builder")}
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
              aria-pressed={interactionMode === "preview" && previewMode === "app"}
              onClick={() => handleInteractionModeChange("preview")}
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
              aria-pressed={effectiveDevice === "mobile"}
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
              aria-pressed={effectiveDevice === "desktop"}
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
                title="Expandir (1280×800)"
                className="size-11 min-h-11 min-w-11 p-0 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowsOutSimple className="size-4" weight="bold" />
              </Button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Popover de Zoom Real (Ajustar / 50% / 75% / 100% / 125%) */}
          <Popover open={zoomMenuOpen} onOpenChange={setZoomMenuOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant={zoomPreset !== "fit" ? "secondary" : "ghost"}
                aria-label="Ajustar escala de visualização"
                className="hidden sm:inline-flex h-11 min-h-11 px-3 rounded-lg text-xs font-mono font-semibold text-muted-foreground hover:text-foreground gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MagnifyingGlassPlus className="size-3.5" weight="bold" />
                <span>{zoomPercent}%</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-48 rounded-2xl p-2 space-y-1">
              {STAGE_ZOOM_OPTIONS.length === 0 ? null : STAGE_ZOOM_OPTIONS.map((opt) => {
                const isActive = zoomPreset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setZoomPreset(opt.id);
                      setZoomMenuOpen(false);
                    }}
                    className={cn(
                      "w-full h-11 min-h-11 px-3 rounded-xl text-xs font-semibold flex items-center justify-between cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isActive
                        ? "bg-muted text-foreground"
                        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                    )}
                  >
                    <span>{opt.label}</span>
                    {isActive && <Check className="size-3.5 text-primary" weight="bold" />}
                  </button>
                );
              })}
            </PopoverContent>
          </Popover>

          {/* Popover de Simulação (Splash + Cidade + Ações) */}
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
                    aria-pressed={previewMode === "app"}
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
                    aria-pressed={previewMode === "splash"}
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

              <div className="space-y-2 pt-2 border-t border-border/60">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-foreground flex items-center gap-2">
                    <MapPin className="size-3.5 text-primary" weight="bold" />
                    <span>Simular Cidade</span>
                  </p>
                  {!cityTargetingEnabled && (
                    <Badge variant="outline" className="text-xs">
                      Opcional
                    </Badge>
                  )}
                </div>
                <div className="relative flex items-center">
                  <Input
                    value={previewCity}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPreviewCity(val);
                      sendStateToIframe({ previewCity: val });
                    }}
                    placeholder="Ex: Chapecó"
                    aria-label="Simular cidade no app"
                    className="h-11 min-h-11 pr-11 rounded-xl text-xs bg-background"
                  />
                  {previewCity.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewCity("");
                        sendStateToIframe({ previewCity: "" });
                      }}
                      aria-label="Limpar cidade simulada"
                      className="absolute right-0 size-11 min-h-11 min-w-11 flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
                    >
                      <X className="size-3.5" weight="bold" />
                    </button>
                  )}
                </div>
                {!cityTargetingEnabled && (
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Pré-visualize o cabeçalho com outra cidade. Ative a segmentação nas regras para filtrar seções.
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-border/60">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleReloadPreview}
                  className="flex-1 h-11 min-h-11 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ArrowClockwise className="size-3.5" weight="bold" />
                  <span>Recarregar</span>
                </Button>
                {appUrl && (
                  <Button
                    asChild
                    variant="outline"
                    className="flex-1 h-11 min-h-11 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <a href={appUrl} target="_blank" rel="noopener noreferrer">
                      <ArrowSquareOut className="size-3.5" weight="bold" />
                      <span>Abrir app</span>
                    </a>
                  </Button>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60 text-xs text-muted-foreground">
                <span>
                  {effectiveDevice === "desktop" ? "1280×800" : "390×760"} · v{cacheVersion}
                </span>
                <span className="inline-flex items-center gap-2">
                  <span
                    className={cn(
                      "size-2 rounded-full",
                      iframeReady ? "bg-success" : "bg-muted-foreground/50",
                    )}
                    aria-hidden="true"
                  />
                  {iframeReady ? "Conectado" : "Conectando"}
                </span>
                {customDomainStatus === "active" && (
                  <Badge variant="secondary" className="text-xs">
                    Domínio Ativo
                  </Badge>
                )}
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {/* Área Central do Canvas (Full-Bleed com rolagem horizontal e vertical para zooms > viewport) */}
      <div
        ref={stageWellRef}
        className="flex-1 min-h-0 w-full overflow-auto p-4 sm:p-6 flex flex-col items-center justify-start"
      >
        {/* Iframe montado UMA ÚNICA VEZ por slug; modo Splash sobrepõe sem desmontar nem perder scroll/seleção */}
        <div
          style={{
            width: `${scaledStageWidth}px`,
            height: `${scaledStageHeight}px`,
          }}
          className="relative shrink-0 my-auto"
        >
          <div
            style={{
              width: `${targetViewportWidth}px`,
              height: `${targetViewportHeight}px`,
              transform: stageScale !== 1 ? `scale(${stageScale})` : undefined,
              transformOrigin: "top left",
            }}
            className={cn(
              "relative border border-border overflow-hidden bg-background shrink-0",
              effectiveDevice === "mobile" ? "rounded-3xl" : "rounded-2xl",
            )}
          >
            <iframe
              key={`${previewUrl}-${reloadNonce}`}
              ref={iframeRef}
              src={previewUrl}
              title={`Prévia isolada do app ${liveBundle?.appConfig?.app_name || slug}`}
              onLoad={() => {
                setIframeReady(true);
                sendStateToIframe({ forceSync: true });
              }}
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
                  key={`modal-${previewUrl}-${reloadNonce}`}
                  ref={modalIframeRef}
                  src={previewUrl}
                  title={`Prévia widescreen do app ${liveBundle?.appConfig?.app_name || slug}`}
                  onLoad={() => sendStateToIframe({ forceSync: true })}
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
