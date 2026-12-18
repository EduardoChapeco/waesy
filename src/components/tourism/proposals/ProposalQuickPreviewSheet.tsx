import React, { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  Globe,
  Image as ImageIcon,
  KeyRound,
  LayoutTemplate,
  Lock,
  MessageCircle,
  PenSquare,
  Plane,
  RotateCcw,
  Send,
  ShieldCheck,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { HotelDTO, TravelProposalDTO, TravelProposalOptionDTO } from "@/services/travel-proposal.functions";
import { ProposalCanvasRenderer } from "@/components/tourism/studio/proposal-canvas-renderer";
import { ProposalWebShowcase } from "@/components/tourism/studio/proposal-web-showcase";
import { StudioFrame } from "@/components/tourism/studio/studio-frame";
import { normalizeProposalOptionsAndHotels } from "@/lib/tourism/proposal-normalization";
import {
  formatProposalDateRange,
  formatProposalPaxSummary,
  formatProposalTotalAndRange,
  getProposalApprovalProvenance,
  getProposalStatusMeta,
  getProposalVisibilityMeta,
} from "./proposal-ui-helpers";
import { cn } from "@/lib/utils";

interface ProposalQuickPreviewSheetProps {
  proposal: TravelProposalDTO | null;
  exportingKey?: string | null;
  isRevokingApproval?: boolean;
  onClose: () => void;
  onCopyLink: (proposal: TravelProposalDTO) => void;
  onPublishDraft: (proposal: TravelProposalDTO) => void;
  onOpenSecurityDialog: (proposal: TravelProposalDTO) => void;
  onOpenWhatsappModal: (proposal: TravelProposalDTO) => void;
  onExportPdf: (proposal: TravelProposalDTO) => void;
  onExportPng: (proposal: TravelProposalDTO) => void;
  onExportJson: (proposal: TravelProposalDTO) => void;
  onRevokeApproval?: (proposal: TravelProposalDTO) => void;
}

/**
 * Instant Quick Preview slide-over Sheet triggered by clicking any row icon, thumbnail, or preview button.
 * Lets staff inspect both the high-resolution Studio Lâmina Canvas and client Editorial Showcase
 * and export PDF/PNG, copy link, publish, or jump to Studio without leaving the list page.
 */
export function ProposalQuickPreviewSheet({
  proposal,
  exportingKey,
  isRevokingApproval = false,
  onClose,
  onCopyLink,
  onPublishDraft,
  onOpenSecurityDialog,
  onOpenWhatsappModal,
  onExportPdf,
  onExportPng,
  onExportJson,
  onRevokeApproval,
}: ProposalQuickPreviewSheetProps) {
  const [previewMode, setPreviewMode] = useState<"canvas" | "web">("canvas");
  const [selectedOptionIdx, setSelectedOptionIdx] = useState(0);

  const normalizedPkg = useMemo(() => {
    if (!proposal) return { hotels: [] as HotelDTO[], options: [] as TravelProposalOptionDTO[] };
    const norm = normalizeProposalOptionsAndHotels(
      proposal.hotels || [],
      proposal.options || [],
    );
    return {
      hotels: norm.hotels as HotelDTO[],
      options: norm.options as TravelProposalOptionDTO[],
    };
  }, [proposal]);

  const options: TravelProposalOptionDTO[] = useMemo(
    () => normalizedPkg.options as TravelProposalOptionDTO[],
    [normalizedPkg.options],
  );

  const activeProposal = useMemo(() => {
    if (!proposal) return null;
    const baseHotels = normalizedPkg.hotels.length > 0 ? normalizedPkg.hotels : proposal.hotels;
    if (options.length === 0) return { ...proposal, hotels: baseHotels };
    const chosen = options[selectedOptionIdx] || options[0];
    if (!chosen) return { ...proposal, hotels: baseHotels };
    return {
      ...proposal,
      flights: chosen.flights && chosen.flights.length > 0 ? chosen.flights : proposal.flights,
      hotels: chosen.hotels && chosen.hotels.length > 0 ? chosen.hotels : baseHotels,
      itinerary:
        chosen.itinerary && chosen.itinerary.length > 0 ? chosen.itinerary : proposal.itinerary,
      transfers:
        chosen.transfers && chosen.transfers.length > 0 ? chosen.transfers : proposal.transfers,
      tours: chosen.tours && chosen.tours.length > 0 ? chosen.tours : proposal.tours,
      includes: chosen.includes && chosen.includes.length > 0 ? chosen.includes : proposal.includes,
      excludes: chosen.excludes && chosen.excludes.length > 0 ? chosen.excludes : proposal.excludes,
      pricing: chosen.pricing || proposal.pricing,
    };
  }, [proposal, normalizedPkg.hotels, options, selectedOptionIdx]);

  if (!proposal || !activeProposal) return null;

  const statusMeta = getProposalStatusMeta(proposal);
  const approvalProvenance = getProposalApprovalProvenance(proposal);
  const visibilityMeta = getProposalVisibilityMeta(proposal);
  const priceInfo = formatProposalTotalAndRange(activeProposal);
  const publicHref = `/proposta/${proposal.public_token}`;
  const isExporting =
    exportingKey === `${proposal.id}:pdf` || exportingKey === `${proposal.id}:png`;

  return (
    <Sheet open={Boolean(proposal)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        size="wide"
        className="w-full sm:max-w-3xl lg:max-w-5xl p-0 flex flex-col h-full bg-card overflow-hidden overscroll-contain"
      >
        <SheetHeader className="px-6 py-4 border-b border-border/60 bg-muted/30 shrink-0 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3 pr-8">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant={statusMeta.badgeVariant}
                  className={cn("text-xs font-semibold", statusMeta.badgeClassName)}
                >
                  {statusMeta.label}
                </Badge>
                <Badge
                  variant="outline"
                  className={cn("text-xs font-medium", visibilityMeta.toneClassName)}
                >
                  {proposal.visibility_mode === "password" ? (
                    <KeyRound className="size-3 mr-1" aria-hidden />
                  ) : proposal.visibility_mode === "private" ? (
                    <Lock className="size-3 mr-1" aria-hidden />
                  ) : (
                    <Globe className="size-3 mr-1" aria-hidden />
                  )}
                  {visibilityMeta.label}
                </Badge>
                <span className="text-xs font-mono font-bold text-foreground tabular-nums">
                  {priceInfo.primaryPrice}
                </span>
              </div>

              <SheetTitle className="text-base font-bold text-foreground break-words whitespace-normal">
                {proposal.title}
              </SheetTitle>
              <SheetDescription className="text-xs text-muted-foreground break-words whitespace-normal">
                {proposal.client_name || "Cliente"} ·{" "}
                {proposal.destination_city || "Destino a definir"} ·{" "}
                {formatProposalDateRange(proposal.travel_start_date, proposal.travel_end_date)} ·{" "}
                {formatProposalPaxSummary(proposal.adults_count, proposal.children_count)}
              </SheetDescription>

              {approvalProvenance.isApproved && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-background px-3 py-2 text-xs">
                  <div className="flex items-start gap-2 min-w-0">
                    <ShieldCheck
                      className={cn(
                        "size-4 mt-1 shrink-0",
                        approvalProvenance.isClientVerified
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-sky-600 dark:text-sky-400",
                      )}
                      aria-hidden
                    />
                    <div className="space-y-1 min-w-0">
                      <div className="font-semibold text-foreground">
                        {approvalProvenance.shortLabel}
                        {approvalProvenance.summaryLine ? ` · ${approvalProvenance.summaryLine}` : ""}
                      </div>
                      <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1">
                        {approvalProvenance.reasonLabel && (
                          <span>{approvalProvenance.reasonLabel}</span>
                        )}
                        {proposal.acceptance_summary?.acceptance_fingerprint && (
                          <span className="font-mono">
                            Hash {proposal.acceptance_summary.acceptance_fingerprint.slice(0, 10)}
                          </span>
                        )}
                        <span className="font-mono">
                          {(proposal.views_count || 0) > 0
                            ? `${proposal.views_count} acessos no link`
                            : "0 acessos no link"}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {proposal.converted_trip_id ? (
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2"
                      >
                        <Link
                          to="/workspace/turismo/viagens/$id"
                          params={{ id: proposal.converted_trip_id }}
                        >
                          <Plane className="size-4" aria-hidden />
                          <span>Abrir Viagem</span>
                        </Link>
                      </Button>
                    ) : (
                      onRevokeApproval && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isRevokingApproval}
                          onClick={() => onRevokeApproval(proposal)}
                          className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <RotateCcw className="size-4" aria-hidden />
                          <span>{isRevokingApproval ? "Reabrindo..." : "Reabrir Proposta"}</span>
                        </Button>
                      )
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {proposal.status === "draft" && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onPublishDraft(proposal)}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Send className="size-3.5" />
                  <span>Publicar</span>
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                onClick={() => onCopyLink(proposal)}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Copy className="size-3.5" />
                <span>Copiar Link</span>
              </Button>

              <Button
                asChild
                variant="outline"
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <a href={publicHref} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="size-3.5" />
                  <span>Abrir Página</span>
                </a>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenWhatsappModal(proposal)}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MessageCircle className="size-3.5 text-emerald-600" />
                <span>WhatsApp</span>
              </Button>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isExporting}
                    className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Download className="size-3.5" />
                    <span>{isExporting ? "Exportando..." : "Exportar"}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52 rounded-xl">
                  <DropdownMenuItem
                    onClick={() => onExportPdf(activeProposal)}
                    className="min-h-11 cursor-pointer gap-2"
                  >
                    <FileText className="size-4 text-rose-600 dark:text-rose-400" />
                    <span>Exportar PDF (Alta Res)</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => onExportPng(activeProposal)}
                    className="min-h-11 cursor-pointer gap-2"
                  >
                    <ImageIcon className="size-4 text-primary" />
                    <span>Exportar PNG (Imagem)</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => onExportJson(activeProposal)}
                    className="min-h-11 cursor-pointer gap-2"
                  >
                    <FileCode2 className="size-4 text-muted-foreground" />
                    <span>Exportar JSON</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                asChild
                variant="default"
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Link to="/workspace/turismo/propostas/$id" params={{ id: proposal.id }}>
                  <PenSquare className="size-3.5" />
                  <span>Abrir Studio</span>
                </Link>
              </Button>
            </div>
          </div>

          {/* Seletor de Modo de Preview + Opções Multi-Cotação */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1 bg-background p-1 rounded-xl border border-border/60">
              <button
                type="button"
                onClick={() => setPreviewMode("canvas")}
                className={cn(
                  "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  previewMode === "canvas"
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <LayoutTemplate className="size-3.5" />
                <span>Lâmina Studio</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode("web")}
                className={cn(
                  "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  previewMode === "web"
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Globe className="size-3.5" />
                <span>Página Web</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {options.length > 1 &&
                options.map((opt, idx) => (
                  <button
                    key={opt.id || idx}
                    type="button"
                    onClick={() => setSelectedOptionIdx(idx)}
                    className={cn(
                      "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selectedOptionIdx === idx
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {opt.name || `Opção ${idx + 1}`}
                  </button>
                ))}

              <Button
                type="button"
                variant="ghost"
                onClick={() => onOpenSecurityDialog(proposal)}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-medium gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <KeyRound className="size-3.5" />
                <span>Configurar Senha/Acesso</span>
              </Button>
            </div>
          </div>
        </SheetHeader>

        {/* Área de Preview */}
        <div className="flex-1 min-h-0 overflow-y-auto bg-muted/40 flex flex-col">
          {previewMode === "canvas" ? (
            <StudioFrame
              format={activeProposal.canvas_format || "a4-portrait"}
              canvasId="quick-preview-proposal-canvas"
            >
              <ProposalCanvasRenderer proposal={activeProposal} />
            </StudioFrame>
          ) : (
            <div className="p-4 sm:p-6">
              <ProposalWebShowcase proposal={activeProposal} webPage={activeProposal.web_page} />
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
