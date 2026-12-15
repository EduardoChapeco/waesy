import { Link } from "@tanstack/react-router";
import {
  Calculator,
  Check,
  Copy,
  ExternalLink,
  FileCheck2,
  FileText,
  Loader2,
  MoreHorizontal,
  Plane,
  RefreshCw,
  Smartphone,
  Ticket,
} from "lucide-react";
import { WhatsappLogo } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NativeBackButton } from "@/components/ui/native-back-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatMoney } from "@/lib/money";
import { daysBetween, formatIsoDatePtBr, isIsoDate } from "@/lib/travel/trip-dates";
import type { TripAggregateDTO } from "@/services/travel-lifecycle.functions";

const STATUS_LABELS: Record<string, { label: string; toneClass: string }> = {
  confirmed: {
    label: "Confirmada",
    toneClass: "bg-primary/10 text-primary border-primary/25",
  },
  pending_review: {
    label: "Em Revisão",
    toneClass: "bg-warning/15 text-warning-strong border-warning/30",
  },
  pending: {
    label: "Pendente",
    toneClass: "bg-warning/15 text-warning-strong border-warning/30",
  },
  draft: {
    label: "Rascunho",
    toneClass: "bg-muted text-muted-foreground border-border",
  },
  completed: {
    label: "Concluída",
    toneClass: "bg-muted text-foreground border-border",
  },
  cancelled: {
    label: "Cancelada",
    toneClass: "bg-destructive/10 text-destructive border-destructive/25",
  },
};

export interface TripDetailHeaderProps {
  aggregate: TripAggregateDTO;
  isInfotravelBusy: boolean;
  isPortalCopied: boolean;
  isVoucherCopied: boolean;
  travelerPortalPath: string;
  voucherPublicUrl: string | null;
  contractPublicUrl: string | null;
  onImportInfotravel: () => void;
  onSyncInfotravel: () => void;
  onOpenImportOcr: () => void;
  onCopyPortalUrl: () => void;
  onCopyVoucherUrl: () => void;
  onOpenPenaltyCalculator: () => void;
  onSendWhatsappKit: () => void;
}

export function TripDetailHeader({
  aggregate,
  isInfotravelBusy,
  isPortalCopied,
  isVoucherCopied,
  travelerPortalPath,
  voucherPublicUrl,
  contractPublicUrl,
  onImportInfotravel,
  onSyncInfotravel,
  onOpenImportOcr,
  onCopyPortalUrl,
  onCopyVoucherUrl,
  onOpenPenaltyCalculator,
  onSendWhatsappKit,
}: TripDetailHeaderProps) {
  const trip = aggregate.trip;
  const statusKey = String(trip.status || "confirmed").toLowerCase();
  const statusMeta = STATUS_LABELS[statusKey] || {
    label: trip.status || "Confirmada",
    toneClass: "bg-muted text-foreground border-border",
  };

  const startIso = trip.travel_start_date ? String(trip.travel_start_date).slice(0, 10) : null;
  const endIso = trip.travel_end_date ? String(trip.travel_end_date).slice(0, 10) : null;
  const nightsCount =
    isIsoDate(startIso) && isIsoDate(endIso) && endIso >= startIso
      ? daysBetween(startIso, endIso)
      : null;

  const paxCount =
    aggregate.passengers.length ||
    Number(trip.adults_count || 0) + Number(trip.children_count || 0);

  return (
    <header className="rounded-2xl bg-card border border-border/70 overflow-hidden">
      {/* Linha principal: Identidade + Ações Hierarquizadas */}
      <div className="p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <NativeBackButton fallbackHref="/workspace/turismo/viagens" />

          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-foreground break-words leading-tight">
                {trip.destination_city || trip.title}
              </h1>
              <Badge
                variant="outline"
                className={`text-xs font-semibold px-3 py-1 rounded-full ${statusMeta.toneClass}`}
              >
                {statusMeta.label}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="font-mono uppercase tracking-wide">{trip.trip_number}</span>
              {trip.operator_name && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-foreground">{trip.operator_name}</span>
                </>
              )}
              {nightsCount !== null && nightsCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{nightsCount} noites</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Barra de ações limpa: 1 CTA primário + 2 ações rápidas + menu Mais Ações */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onOpenImportOcr}
            className="rounded-xl text-xs font-semibold gap-2 h-11 min-h-11 px-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <FileText className="size-4 text-primary" />
            <span>Importar OCR</span>
          </Button>

          <Button
            asChild
            variant="outline"
            className="rounded-xl text-xs font-semibold gap-2 h-11 min-h-11 px-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <a href={travelerPortalPath} target="_blank" rel="noopener noreferrer">
              <Smartphone className="size-4 text-primary" />
              <span>App do Viajante</span>
            </a>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={onCopyPortalUrl}
            title="Copiar link Minha Viagem"
            aria-label="Copiar link Minha Viagem"
            className="rounded-xl size-11 min-h-11 min-w-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isPortalCopied ? (
              <Check className="size-4 text-primary" />
            ) : (
              <Copy className="size-4" />
            )}
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Mais ações da viagem"
                className="rounded-xl size-11 min-h-11 min-w-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isInfotravelBusy ? (
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <MoreHorizontal className="size-4" />
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem
                onClick={onImportInfotravel}
                disabled={isInfotravelBusy}
                className="gap-2 cursor-pointer"
              >
                <Plane className="size-4 text-muted-foreground" />
                <span>Importar InfoTravel</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={onSyncInfotravel}
                disabled={isInfotravelBusy}
                className="gap-2 cursor-pointer"
              >
                <RefreshCw className="size-4 text-muted-foreground" />
                <span>Sincronizar GDS</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onCopyPortalUrl} className="gap-2 cursor-pointer">
                <Copy className="size-4 text-muted-foreground" />
                <span>{isPortalCopied ? "Link Minha Viagem copiado" : "Copiar Minha Viagem"}</span>
              </DropdownMenuItem>
              {voucherPublicUrl && (
                <DropdownMenuItem onClick={onCopyVoucherUrl} className="gap-2 cursor-pointer">
                  <Copy className="size-4 text-muted-foreground" />
                  <span>{isVoucherCopied ? "Link Voucher copiado" : "Copiar Link do Voucher"}</span>
                </DropdownMenuItem>
              )}
              {voucherPublicUrl && (
                <DropdownMenuItem asChild className="gap-2 cursor-pointer">
                  <a href={voucherPublicUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="size-4 text-muted-foreground" />
                    <span>Abrir Voucher Público</span>
                  </a>
                </DropdownMenuItem>
              )}
              {contractPublicUrl && (
                <DropdownMenuItem asChild className="gap-2 cursor-pointer">
                  <a href={contractPublicUrl} target="_blank" rel="noopener noreferrer">
                    <FileCheck2 className="size-4 text-muted-foreground" />
                    <span>Abrir Contrato</span>
                  </a>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem asChild className="gap-2 cursor-pointer">
                <Link to="/workspace/turismo/vouchers">
                  <Ticket className="size-4 text-muted-foreground" />
                  <span>Central de Vouchers</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onOpenPenaltyCalculator} className="gap-2 cursor-pointer">
                <Calculator className="size-4 text-muted-foreground" />
                <span>Simular Multa ANAC</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            type="button"
            onClick={onSendWhatsappKit}
            className="rounded-xl text-xs font-semibold gap-2 h-11 min-h-11 px-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <WhatsappLogo size={16} weight="fill" />
            <span>Disparar Kit WhatsApp</span>
          </Button>
        </div>
      </div>

      {/* Faixa de Metadados (plana, sem caixas aninhadas) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border/60 border-t border-border/60 bg-muted/20">
        <div className="px-4 sm:px-6 py-3 space-y-1">
          <span className="text-xs text-muted-foreground block">Cliente Titular</span>
          <span className="text-sm font-semibold text-foreground break-words block">
            {trip.client_name || "Não informado"}
          </span>
        </div>

        <div className="px-4 sm:px-6 py-3 space-y-1">
          <span className="text-xs text-muted-foreground block">Período de Viagem</span>
          <span className="text-sm font-semibold text-foreground tabular-nums block">
            {trip.travel_start_date ? formatIsoDatePtBr(trip.travel_start_date) : "A definir"}
            {trip.travel_end_date ? ` até ${formatIsoDatePtBr(trip.travel_end_date)}` : ""}
          </span>
        </div>

        <div className="px-4 sm:px-6 py-3 space-y-1">
          <span className="text-xs text-muted-foreground block">Passageiros</span>
          <span className="text-sm font-semibold text-foreground tabular-nums block">
            {paxCount} {paxCount === 1 ? "pessoa" : "pessoas"}
          </span>
        </div>

        <div className="px-4 sm:px-6 py-3 space-y-1">
          <span className="text-xs text-muted-foreground block">Valor Total</span>
          <span className="text-sm font-semibold text-primary tabular-nums block">
            {formatMoney(trip.total_cents)}
          </span>
        </div>
      </div>
    </header>
  );
}
