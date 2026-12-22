import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Image as ImageIcon,
  Loader2,
  Monitor,
  Save,
  SlidersHorizontal,
  Smartphone,
} from "lucide-react";
import { WhatsappLogo } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeBackButton } from "@/components/ui/native-back-button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { SegmentedControl } from "@/design-system/components";
import { DocumentExportMenu } from "@/components/documents/DocumentExportMenu";
import { StudioFrame } from "@/components/tourism/studio/studio-frame";
import { VoucherCanvasRenderer } from "@/components/tourism/vouchers/VoucherCanvasRenderer";
import { VoucherWebShowcase } from "@/components/tourism/vouchers/VoucherWebShowcase";
import { VoucherSidebarEditor } from "@/components/tourism/vouchers/VoucherSidebarEditor";
import { getVoucherStudioById, saveVoucherStudio } from "@/services/travel-vouchers.functions";
import { exportElementAsImage, exportElementAsPdf } from "@/lib/pdf-export";
import { forceLoadElementImages } from "@/lib/canvas/cors-safe-image";
import type { VoucherStudioDTO } from "@/types/travel-vouchers";
import { cn } from "@/lib/utils";

function buildVoucherWhatsAppSummary(voucher: VoucherStudioDTO, publicUrl: string | null): string {
  const lines: string[] = [];
  lines.push(`*VOUCHER OFICIAL DE VIAGEM — ${voucher.destination || "Embarque"}*`);
  lines.push(`Código: \`${voucher.voucher_code}\``);
  if (voucher.studio_config?.general_locator) {
    lines.push(`Localizador Geral: \`${voucher.studio_config.general_locator}\``);
  }
  if (voucher.passengers.length > 0) {
    lines.push("");
    lines.push("*Viajantes:*");
    voucher.passengers.forEach((p) => {
      if (p.name) {
        lines.push(`- ${p.name}${p.document ? ` (Doc: ${p.document})` : ""}${p.seat ? ` · Assento ${p.seat}` : ""}`);
      }
    });
  }
  if (voucher.flights.length > 0) {
    lines.push("");
    lines.push("*Voos:*");
    voucher.flights.forEach((f) => {
      lines.push(
        `- ${f.airline || "Voo"} ${f.flight_number || f.flightNumber || ""}: ${f.origin || "Origem"} -> ${f.destination || "Destino"}${f.date ? ` (${f.date})` : ""}${f.locator ? ` · LOC: ${f.locator}` : ""}`.trim(),
      );
    });
  }
  if (voucher.hotels.length > 0) {
    lines.push("");
    lines.push("*Hospedagem:*");
    voucher.hotels.forEach((h) => {
      lines.push(
        `- ${h.name || h.hotelName || "Hotel"}${h.checkin ? ` · Check-in: ${h.checkin}` : ""}${h.confirmation || h.confirmationCode ? ` · Reserva: ${h.confirmation || h.confirmationCode}` : ""}`,
      );
    });
  }
  if (publicUrl) {
    lines.push("");
    lines.push(`Acesse seu Voucher Digital completo: ${publicUrl}`);
  }
  return lines.join("\n");
}

export const Route = createFileRoute("/workspace/turismo/vouchers/$id")({
  head: ({ loaderData }: any) => ({
    meta: [
      {
        title: loaderData?.voucher
          ? `Voucher Studio: ${loaderData.voucher.destination} | Waesy`
          : "Voucher Studio | Waesy",
      },
    ],
  }),
  loader: async ({ params }) => {
    try {
      return await getVoucherStudioById({ data: { id: params.id } });
    } catch (err) {
      console.error("[loader:workspace.turismo.vouchers.$id] Error:", err);
      return { voucher: null, availableTrips: [] };
    }
  },
  component: () => (
    <NicheOperationalGuard
      targetNiche="tourism"
      toolTitle="Voucher Studio"
      toolDescription="O editor visual de vouchers turísticos é exclusivo para agências de turismo."
    >
      <VoucherStudioPage />
    </NicheOperationalGuard>
  ),
});

function VoucherStudioPage() {
  const queryClient = useQueryClient();
  const loaderData = (Route.useLoaderData?.() as any) || {};
  const initialVoucher: VoucherStudioDTO | null = loaderData?.voucher || null;
  const [availableTrips, setAvailableTrips] = useState<any[]>(loaderData?.availableTrips || []);

  const [voucher, setVoucher] = useState<VoucherStudioDTO | null>(initialVoucher);
  const [stageViewMode, setStageViewMode] = useState<"canvas" | "web">("canvas");
  const [webViewport, setWebViewport] = useState<"desktop" | "mobile">("desktop");
  const [zoomScale, setZoomScale] = useState<number | null>(null);
  const [autoFitScale, setAutoFitScale] = useState(0.75);
  const [saveStatus, setSaveStatus] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingImage, setIsExportingImage] = useState(false);
  const [isMobileEditorOpen, setIsMobileEditorOpen] = useState(false);
  const [isWhatsappModalOpen, setIsWhatsappModalOpen] = useState(false);
  const [sidebarTabOverride, setSidebarTabOverride] = useState<string | undefined>(undefined);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestVoucherRef = useRef<VoucherStudioDTO | null>(initialVoucher);
  latestVoucherRef.current = voucher;

  useEffect(() => {
    setVoucher(initialVoucher);
    setSaveStatus("saved");
    if (initialVoucher?.id) {
      void queryClient.invalidateQueries({ queryKey: ["travel-vouchers"] });
    }
  }, [initialVoucher?.id, queryClient]);

  const flushPendingSave = useCallback(async (showToast = false): Promise<boolean> => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const current = latestVoucherRef.current;
    if (!current) return false;
    try {
      setSaveStatus("saving");
      const res = await saveVoucherStudio({
        data: {
          id: current.id,
          source_table: current.source_table,
          trip_id: current.trip_id ?? null,
          voucher_type: current.voucher_type,
          template: current.template,
          destination: current.destination || "Viagem",
          cover_image_url: current.cover_image_url ?? null,
          passengers: current.passengers,
          flights: current.flights,
          hotels: current.hotels,
          transfers: current.transfers,
          tours: current.tours,
          itinerary: current.itinerary,
          emergency_contacts: current.emergency_contacts,
          insurance: current.insurance,
          observations: current.observations ?? null,
          studio_config: current.studio_config as Record<string, any>,
        },
      });
      if (res.public_token && res.public_token !== current.public_token) {
        setVoucher((prev) => (prev ? { ...prev, public_token: res.public_token } : prev));
      }
      setSaveStatus("saved");
      void queryClient.invalidateQueries({ queryKey: ["travel-vouchers"] });
      if (showToast) toast.success("Voucher salvo com sucesso!");
      return true;
    } catch (err: any) {
      setSaveStatus("error");
      toast.error(err?.message || "Erro ao salvar voucher.");
      return false;
    }
  }, [queryClient]);

  const handleSave = useCallback(() => flushPendingSave(true), [flushPendingSave]);

  const handleChange = useCallback(
    (next: VoucherStudioDTO) => {
      setVoucher(next);
      latestVoucherRef.current = next;
      setSaveStatus("dirty");
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = setTimeout(() => {
        void flushPendingSave(false);
      }, 900);
    },
    [flushPendingSave],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSave();
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (saveStatus === "dirty" || saveStatus === "saving") {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [handleSave, saveStatus]);

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, []);

  if (!voucher) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center p-6 text-center space-y-4 bg-background">
        <AlertCircle className="size-10 text-destructive" />
        <div className="space-y-1">
          <h1 className="text-base font-bold text-foreground">Voucher não encontrado</h1>
          <p className="text-xs text-muted-foreground">
            Este voucher não existe ou pertence a outra agência.
          </p>
        </div>
        <NativeBackButton fallbackHref="/workspace/turismo/vouchers" />
      </div>
    );
  }

  const canvasFormat =
    voucher.template === "story-916"
      ? "story-916"
      : voucher.studio_config?.canvas_format || "a4-portrait";

  const displayZoom = Math.round((zoomScale !== null ? zoomScale : autoFitScale) * 100);
  const publicUrl = voucher.public_token
    ? `${typeof window !== "undefined" ? window.location.origin : ""}/voucher/${voucher.public_token}`
    : null;

  const ensureCanvasMode = async () => {
    if (saveStatus === "dirty") {
      await flushPendingSave(false);
    }
    if (stageViewMode !== "canvas") {
      setStageViewMode("canvas");
    }
    let el: HTMLElement | null = null;
    for (let attempt = 0; attempt < 20; attempt++) {
      el = typeof document !== "undefined" ? document.getElementById("voucher-canvas") : null;
      if (el) break;
      await new Promise((r) => setTimeout(r, 60));
    }
    if (el) {
      await forceLoadElementImages(el, 4000);
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    }
  };

  const whatsappSummary = useMemo(
    () => buildVoucherWhatsAppSummary(voucher, publicUrl),
    [voucher, publicUrl],
  );

  const handleExportPdf = async () => {
    try {
      setIsExportingPdf(true);
      await ensureCanvasMode();
      await exportElementAsPdf(
        "voucher-canvas",
        `Voucher_${voucher.voucher_code}_${voucher.destination || "Embarque"}.pdf`,
      );
      toast.success("PDF do voucher gerado!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao gerar PDF.");
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportPng = async () => {
    try {
      setIsExportingImage(true);
      await ensureCanvasMode();
      await exportElementAsImage(
        "voucher-canvas",
        `Voucher_${voucher.voucher_code}.png`,
      );
      toast.success("Imagem PNG exportada!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao exportar PNG.");
    } finally {
      setIsExportingImage(false);
    }
  };

  const handleCopyPublicLink = () => {
    if (!publicUrl) {
      toast.error("Vincule este voucher a uma viagem no painel direito para gerar o link público.");
      return;
    }
    navigator.clipboard.writeText(publicUrl);
    toast.success("Link público do voucher copiado!");
  };

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-background select-none font-sans">
      {/* ── 1. BARRA SUPERIOR CANÔNICA (56px) ── */}
      <header className="h-14 px-4 border-b border-border/80 flex items-center justify-between gap-3 shrink-0 bg-card z-30">
        <div className="flex items-center gap-3 min-w-0">
          <NativeBackButton fallbackHref="/workspace/turismo/vouchers" />
          <div className="h-4 w-px bg-border/80 shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-xs font-bold text-foreground truncate max-w-xs">
                {voucher.destination || "Voucher de Embarque"}
              </h1>
              <Badge variant="outline" className="text-xs font-mono uppercase font-bold py-1 px-2">
                {voucher.voucher_code}
              </Badge>
              {saveStatus === "saving" ? (
                <span className="flex items-center gap-1 text-xs text-muted-foreground font-mono">
                  <Loader2 className="size-3 animate-spin motion-reduce:animate-none text-primary" /> Salvando...
                </span>
              ) : saveStatus === "dirty" ? (
                <span className="text-xs text-warning-strong font-mono">Não salvo</span>
              ) : saveStatus === "error" ? (
                <span className="text-xs text-destructive font-mono">Erro ao salvar</span>
              ) : (
                <span className="flex items-center gap-1 text-xs text-emerald-600 font-mono">
                  <Check className="size-3" /> Salvo
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Centro: Lâmina PDF / Página Web + Zoom ou Viewport */}
        <div className="hidden md:flex items-center gap-2">
          <SegmentedControl
            size="sm"
            value={stageViewMode}
            onChange={(val) => {
              if (val === "web") {
                setStageViewMode("web");
              } else {
                setStageViewMode("canvas");
              }
            }}
            options={[
              { id: "canvas", label: "Lâmina PDF", icon: <FileText className="size-3.5" /> },
              { id: "web", label: "Página Web", icon: <Globe className="size-3.5" /> },
            ]}
          />

          {stageViewMode === "canvas" ? (
            <div className="inline-flex items-center gap-1 bg-muted/50 p-1 rounded-lg border border-border/70 h-9">
              <Button
                type="button"
                variant="ghost"
                size="iconSm"
                aria-label="Diminuir Zoom"
                onClick={() =>
                  setZoomScale((prev) => Math.max(0.3, (prev !== null ? prev : autoFitScale) - 0.1))
                }
                className="h-full min-h-0 min-w-8 text-xs font-bold"
              >
                -
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setZoomScale(null)}
                className="h-full min-h-0 px-2 text-xs font-mono font-bold"
              >
                {displayZoom}%
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="iconSm"
                aria-label="Aumentar Zoom"
                onClick={() =>
                  setZoomScale((prev) => Math.min(1.4, (prev !== null ? prev : autoFitScale) + 0.1))
                }
                className="h-full min-h-0 min-w-8 text-xs font-bold"
              >
                +
              </Button>
            </div>
          ) : (
            <SegmentedControl
              size="sm"
              value={webViewport}
              onChange={(val) => setWebViewport(val === "mobile" ? "mobile" : "desktop")}
              options={[
                { id: "desktop", label: "Desktop", icon: <Monitor className="size-3.5" /> },
                { id: "mobile", label: "Mobile", icon: <Smartphone className="size-3.5" /> },
              ]}
            />
          )}
        </div>

        {/* Direita: Ações */}
        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            size="sm"
            variant={saveStatus === "dirty" || saveStatus === "error" ? "default" : "outline"}
            disabled={saveStatus === "saving"}
            onClick={() => void handleSave()}
            className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 cursor-pointer"
          >
            {saveStatus === "saving" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Save className="size-3.5" />
            )}
            <span className="hidden sm:inline">Salvar</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isExportingImage}
            onClick={handleExportPng}
            className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 cursor-pointer"
          >
            <ImageIcon className="size-3.5" />
            <span className="hidden lg:inline">PNG</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isExportingPdf}
            onClick={handleExportPdf}
            className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 cursor-pointer"
          >
            {isExportingPdf ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
            <span className="hidden lg:inline">PDF</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleCopyPublicLink}
            className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 cursor-pointer"
            title="Copiar Link Público do Voucher"
          >
            <Copy className="size-3.5" />
            <span className="hidden xl:inline">Link</span>
          </Button>

          <DocumentExportMenu
            filenameBase={`Voucher_${voucher.voucher_code}_${voucher.destination || "Embarque"}`}
            title={voucher.destination || "Voucher de Embarque"}
            subtitle={voucher.voucher_code}
            agencyName={voucher.store?.name || "Agência"}
            agencyLogoUrl={voucher.store?.logo_url}
            elementId="voucher-canvas"
            markdownContent={whatsappSummary}
            pageFormat={canvasFormat}
            onBeforeExport={async () => {
              await ensureCanvasMode();
            }}
            onCopyPublicLink={handleCopyPublicLink}
            onShareWhatsapp={() => setIsWhatsappModalOpen(true)}
            compact
          />

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setIsWhatsappModalOpen(true)}
            className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 bg-emerald-600/10 text-emerald-700 border-emerald-600/30 hover:bg-emerald-600/20 cursor-pointer"
          >
            <WhatsappLogo className="size-4" weight="fill" />
            <span className="hidden xl:inline">WhatsApp</span>
          </Button>

          {publicUrl && (
            <Button
              asChild
              size="sm"
              className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9 sm:min-h-9 px-3"
            >
              <a href={publicUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="size-3.5" />
                <span className="hidden sm:inline">Abrir Web</span>
              </a>
            </Button>
          )}
        </div>
      </header>

      {/* ── 2. ÁREA CENTRAL (CANVAS / WEB) + PAINEL EDITOR NA DIREITA ── */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Centro: Canvas Frame ou Vitrine Web */}
        <main className="flex-1 h-full overflow-hidden flex flex-col bg-muted/30 relative">
          {stageViewMode === "web" ? (
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <div className={cn("mx-auto", webViewport === "mobile" ? "max-w-md" : "max-w-5xl")}>
                <VoucherWebShowcase
                  voucher={voucher}
                  trip={voucher.trip}
                  store={voucher.store}
                  compactPreview={webViewport === "mobile"}
                  publicUrl={publicUrl || undefined}
                />
              </div>
            </div>
          ) : (
            <StudioFrame
              format={canvasFormat}
              canvasId="voucher-studio-frame"
              zoomScale={zoomScale}
              onAutoFitScaleCalculated={setAutoFitScale}
            >
              <VoucherCanvasRenderer
                voucher={voucher}
                trip={voucher.trip}
                store={voucher.store}
              />
            </StudioFrame>
          )}
        </main>

        {/* Painel Editor Lateral na Direita (Desktop >=840px) */}
        <aside className="hidden waesy-expanded-flex waesy-proposal-editor-pane shrink-0 border-l border-border/80 bg-card flex-col h-full overflow-hidden z-20">
          <VoucherSidebarEditor
            voucher={voucher}
            availableTrips={availableTrips}
            onChange={handleChange}
            onTripCreated={(newTrip, newToken) => {
              setAvailableTrips((prev) => [newTrip, ...prev]);
              setVoucher((prev) =>
                prev
                  ? {
                      ...prev,
                      trip_id: newTrip.id,
                      trip: newTrip,
                      public_token: newToken || prev.public_token,
                    }
                  : prev,
              );
            }}
            activeTabOverride={sidebarTabOverride}
            onTabChange={setSidebarTabOverride}
          />
        </aside>

        {/* Botão Flutuante Mobile (< 840px) */}
        <div className="waesy-compact-only fixed bottom-5 right-5 z-30">
          <Sheet open={isMobileEditorOpen} onOpenChange={setIsMobileEditorOpen}>
            <SheetTrigger asChild>
              <Button className="h-12 px-5 rounded-full gap-2 font-bold">
                <SlidersHorizontal className="size-4" />
                <span>Editar Voucher</span>
              </Button>
            </SheetTrigger>
            <SheetContent side="bottom" className="waesy-sheet-responsive max-w-none p-0 overflow-hidden rounded-t-2xl">
              <div className="h-full flex flex-col">
                <VoucherSidebarEditor
                  voucher={voucher}
                  availableTrips={availableTrips}
                  onChange={handleChange}
                  onTripCreated={(newTrip, newToken) => {
                    setAvailableTrips((prev) => [newTrip, ...prev]);
                    setVoucher((prev) =>
                      prev
                        ? {
                            ...prev,
                            trip_id: newTrip.id,
                            trip: newTrip,
                            public_token: newToken || prev.public_token,
                          }
                        : prev,
                    );
                  }}
                  activeTabOverride={sidebarTabOverride}
                  onTabChange={setSidebarTabOverride}
                />
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>

      {/* ── MODAL WHATSAPP FORMATADO ── */}
      <Dialog open={isWhatsappModalOpen} onOpenChange={setIsWhatsappModalOpen}>
        <DialogContent className="sm:max-w-lg space-y-4">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <WhatsappLogo className="size-4 text-emerald-600" weight="fill" />
              <span>Enviar Voucher via WhatsApp</span>
            </DialogTitle>
          </DialogHeader>
          <pre className="p-4 rounded-xl bg-muted/40 border border-border/80 text-xs font-mono whitespace-pre-wrap max-h-80 overflow-y-auto">
            {whatsappSummary}
          </pre>
          <div className="flex gap-2 justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                navigator.clipboard.writeText(whatsappSummary);
                toast.success("Mensagem copiada!");
              }}
              className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2"
            >
              <Copy className="size-3.5" />
              <span>Copiar Mensagem</span>
            </Button>
            <Button
              asChild
              className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 bg-emerald-600 hover:bg-emerald-700 text-neutral-50"
            >
              <a
                href={`https://wa.me/?text=${encodeURIComponent(whatsappSummary)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <WhatsappLogo className="size-4" weight="fill" />
                <span>Abrir no WhatsApp</span>
              </a>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
