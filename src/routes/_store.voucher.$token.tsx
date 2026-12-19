import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Printer, Download, Share2, Loader2, Check, Compass, Globe, FileText, Smartphone } from "lucide-react";
import { WhatsappLogo } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/design-system/components";
import { toast } from "sonner";
import { getPublicVoucherByToken } from "@/services/travel-lifecycle.functions";
import { VoucherWebShowcase } from "@/components/tourism/vouchers/VoucherWebShowcase";
import { VoucherCanvasRenderer } from "@/components/tourism/vouchers/VoucherCanvasRenderer";
import { CanvasArtboard } from "@/components/tourism/studio/studio-frame";
import { exportElementAsPdf } from "@/lib/pdf-export";
import { forceLoadElementImages } from "@/lib/canvas/cors-safe-image";

export const Route = createFileRoute("/_store/voucher/$token")({
  head: ({ loaderData }: any) => ({
    meta: [
      {
        title: loaderData?.data?.voucher
          ? `Voucher de Viagem: ${loaderData.data.voucher.destination || "Viagem"} — Waesy`
          : "Voucher de Viagem — Waesy",
      },
    ],
  }),
  loader: async ({ params }) => {
    try {
      const data = await getPublicVoucherByToken({ data: { token: params.token } });
      return { data };
    } catch (err) {
      console.error("[loader:_store.voucher.$token] Unhandled loader error:", err);
      return { data: null };
    }
  },
  component: PublicTravelVoucherPage,
});

function PublicTravelVoucherPage() {
  const { data } = ((Route.useLoaderData?.() as any) || {});
  const [viewMode, setViewMode] = useState<"web" | "pdf">("web");
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isCopied, setIsCopied] = useState(false);

  if (!data || !data.voucher) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center p-6 text-center space-y-4 bg-background">
        <div className="size-14 rounded-2xl bg-muted/60 flex items-center justify-center text-muted-foreground">
          <Compass className="size-7" />
        </div>
        <div className="space-y-1">
          <h1 className="text-base font-bold text-foreground">Voucher não encontrado</h1>
          <p className="text-xs text-muted-foreground max-w-sm">
            Este voucher de viagem não está mais disponível ou o link informado expirou.
          </p>
        </div>
        <Button asChild size="sm" variant="outline" className="rounded-lg h-11 min-h-11">
          <Link to="/">Ir para a Página Inicial</Link>
        </Button>
      </div>
    );
  }

  const { voucher, trip, store } = data;

  const handlePrint = () => {
    if (typeof window !== "undefined") {
      window.print();
    }
  };

  const handleExportPdf = async () => {
    try {
      setIsExportingPdf(true);
      if (viewMode !== "pdf") {
        setViewMode("pdf");
        await new Promise((r) => setTimeout(r, 150));
      }
      const el = typeof document !== "undefined" ? document.getElementById("voucher-canvas") : null;
      if (el) {
        await forceLoadElementImages(el, 4000);
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
      }
      await exportElementAsPdf(
        "voucher-canvas",
        `Voucher_${voucher.voucher_code || "Viagem"}.pdf`,
      );
      toast.success("Voucher PDF gerado com sucesso!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao gerar PDF do voucher.");
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleCopyLink = () => {
    if (typeof navigator !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      setIsCopied(true);
      toast.success("Link do voucher copiado!");
      setTimeout(() => setIsCopied(false), 2000);
    }
  };

  const cleanPhone = (store.whatsapp_phone || "").replace(/\D/g, "");

  return (
    <div className="min-h-dvh w-full bg-background text-foreground flex flex-col">
      {/* ── BARRA SUPERIOR STANDALONE (OCULTA NA IMPRESSÃO) ── */}
      <header className="sticky top-0 z-30 border-b border-border/80 bg-card/95 backdrop-blur print:hidden">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {store.logo_url ? (
              <img
                src={store.logo_url}
                alt={store.name}
                className="h-9 w-auto max-w-28 object-contain rounded-lg shrink-0"
              />
            ) : (
              <div className="size-9 rounded-xl bg-primary/10 flex items-center justify-center text-primary shrink-0">
                <Compass className="size-4" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold text-foreground break-words">
                {voucher.destination || trip?.destination_city || "Voucher de Viagem"}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {store.name} · <span className="font-mono font-semibold">{voucher.voucher_code}</span>
              </p>
            </div>
          </div>

          <SegmentedControl
            size="sm"
            value={viewMode}
            onChange={(val) => setViewMode(val === "pdf" ? "pdf" : "web")}
            options={[
              { id: "web", label: "Página Web", icon: <Globe className="size-3.5" /> },
              { id: "pdf", label: "Lâmina PDF", icon: <FileText className="size-3.5" /> },
            ]}
          />

          <div className="flex flex-wrap items-center gap-2">
            {(voucher?.trip_id || trip?.id) && (
              <Button
                asChild
                size="sm"
                variant="outline"
                className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9 sm:min-h-9 bg-primary/10 text-primary border-primary/25 hover:bg-primary/20"
              >
                <Link
                  to="/viajante/viagem/$id"
                  params={{ id: String(voucher?.trip_id || trip?.id) }}
                  search={{ token: (trip as any)?.portal_token || undefined }}
                >
                  <Smartphone className="size-3.5" />
                  <span>Minha Viagem</span>
                </Link>
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCopyLink}
              className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9 sm:min-h-9"
            >
              {isCopied ? <Check className="size-3.5 text-emerald-600" /> : <Share2 className="size-3.5" />}
              <span className="hidden sm:inline">{isCopied ? "Copiado" : "Compartilhar"}</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isExportingPdf}
              onClick={handleExportPdf}
              className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9 sm:min-h-9"
            >
              {isExportingPdf ? (
                <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
              ) : (
                <Download className="size-3.5" />
              )}
              <span>Baixar PDF</span>
            </Button>

            {viewMode === "pdf" && (
              <Button
                type="button"
                size="sm"
                onClick={handlePrint}
                className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9 sm:min-h-9"
              >
                <Printer className="size-3.5" />
                <span className="hidden sm:inline">Imprimir</span>
              </Button>
            )}

            {cleanPhone && (
              <Button
                asChild
                size="sm"
                className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9 sm:min-h-9 bg-emerald-600 hover:bg-emerald-700 text-neutral-50"
              >
                <a
                  href={`https://wa.me/55${cleanPhone}?text=${encodeURIComponent(`Olá, estou com meu voucher ${voucher.voucher_code} e gostaria de tirar uma dúvida.`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <WhatsappLogo className="size-4" weight="fill" />
                  <span className="hidden sm:inline">Plantão</span>
                </a>
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* ── CONTEÚDO PRINCIPAL ── */}
      {viewMode === "web" ? (
        <main className="flex-1">
          <VoucherWebShowcase
            voucher={voucher}
            trip={trip}
            store={store}
            publicUrl={typeof window !== "undefined" ? window.location.href : undefined}
            isStandalonePublicView
          />
        </main>
      ) : (
        <main className="flex-1 bg-muted/40 py-6 px-4 overflow-auto">
          <CanvasArtboard
            format={
              voucher.template === "story-916"
                ? "story-916"
                : voucher.studio_config?.canvas_format || "a4-portrait"
            }
            className="rounded-2xl overflow-hidden border border-border/80 bg-card print:border-none print:rounded-none"
          >
            <VoucherCanvasRenderer voucher={voucher} trip={trip} store={store} />
          </CanvasArtboard>
        </main>
      )}
    </div>
  );
}
