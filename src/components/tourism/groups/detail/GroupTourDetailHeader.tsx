import { Link } from "@tanstack/react-router";
import {
  Bus,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Loader2,
  MoreHorizontal,
  UserCheck,
} from "lucide-react";
import { WhatsappLogo } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NativeBackButton } from "@/components/ui/native-back-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatMoney } from "@/lib/money";
import { daysBetween, formatIsoDatePtBr, isIsoDate } from "@/lib/travel/trip-dates";
import type { GroupTourDTO, GroupTourStatus } from "@/services/group-tours.functions";

export const GROUP_TOUR_STATUS_META: Record<
  string,
  { label: string; toneClass: string }
> = {
  open: {
    label: "Inscrições Abertas",
    toneClass: "bg-success/15 text-success border-success/30",
  },
  confirmed: {
    label: "Confirmada",
    toneClass: "bg-primary/10 text-primary border-primary/25",
  },
  draft: {
    label: "Rascunho",
    toneClass: "bg-muted text-muted-foreground border-border",
  },
  closed: {
    label: "Vendas Encerradas",
    toneClass: "bg-warning/15 text-warning-strong border-warning/30",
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

const TRANSPORT_MODE_LABELS: Record<string, string> = {
  bus: "Rodoviário",
  cruise: "Marítimo / Cruzeiro",
  flight: "Aéreo em Grupo",
  mixed: "Multimodal",
};

export interface GroupTourDetailHeaderProps {
  tour: GroupTourDTO;
  occupiedCount: number;
  isSaving: boolean;
  isCopied: boolean;
  isExportingManifest: boolean;
  onCopyPublicUrl: () => void;
  onOpenMagicLink: () => void;
  onOpenFleetModal: () => void;
  onExportManifest: () => void;
  onExportPassengersCsv: () => void;
  onSendWhatsappKit: () => void;
  onChangeStatus: (status: GroupTourStatus) => void;
}

export function GroupTourDetailHeader({
  tour,
  occupiedCount,
  isSaving,
  isCopied,
  isExportingManifest,
  onCopyPublicUrl,
  onOpenMagicLink,
  onOpenFleetModal,
  onExportManifest,
  onExportPassengersCsv,
  onSendWhatsappKit,
  onChangeStatus,
}: GroupTourDetailHeaderProps) {
  const statusKey = String(tour.status || "open").toLowerCase();
  const statusMeta = GROUP_TOUR_STATUS_META[statusKey] || {
    label: tour.status || "Aberto",
    toneClass: "bg-muted text-foreground border-border",
  };

  const startIso = tour.departure_date ? String(tour.departure_date).slice(0, 10) : null;
  const endIso = tour.return_date ? String(tour.return_date).slice(0, 10) : null;
  const nightsCount =
    isIsoDate(startIso) && isIsoDate(endIso) && endIso >= startIso
      ? daysBetween(startIso, endIso)
      : null;

  const totalSeats = Math.max(tour.total_seats || 0, tour.seats?.length || 0);
  const occupancyPct = totalSeats > 0 ? Math.round((occupiedCount / totalSeats) * 100) : 0;
  const estimatedRevenueCents = occupiedCount * (tour.price_cents || 0);
  const transportLabel =
    TRANSPORT_MODE_LABELS[tour.transport_mode || "bus"] || "Rodoviário";

  return (
    <header className="rounded-2xl bg-card border border-border/70 overflow-hidden">
      {/* Linha principal: Identidade + Ações Hierarquizadas */}
      <div className="p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <NativeBackButton fallbackHref="/workspace/turismo/grupos" />

          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-foreground break-words leading-tight">
                {tour.title}
              </h1>
              <Badge
                variant="outline"
                className={`text-xs font-semibold px-3 py-1 rounded-full ${statusMeta.toneClass}`}
              >
                {statusMeta.label}
              </Badge>
              {isSaving ? (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none text-primary" />
                  <span>Salvando</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs text-success">
                  <Check className="size-3.5" />
                  <span>Atualizado</span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">
                {tour.departure_city} → {tour.destination}
              </span>
              {nightsCount !== null && nightsCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {nightsCount} {nightsCount === 1 ? "noite" : "noites"}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{transportLabel}</span>
              {tour.vehicle_layout_name && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-foreground">{tour.vehicle_layout_name}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Barra de ações limpa: 2 ações rápidas + copiar + Mais Ações + 1 CTA primário */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            asChild
            variant="outline"
            className="rounded-xl text-xs font-semibold gap-2 h-11 min-h-11 px-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Link
              to={"/workspace/turismo/grupos/$id/embarque" as any}
              params={{ id: tour.id } as any}
            >
              <UserCheck className="size-4 text-primary" />
              <span>Embarque</span>
            </Link>
          </Button>

          <Button
            asChild
            variant="outline"
            className="rounded-xl text-xs font-semibold gap-2 h-11 min-h-11 px-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Link
              to={"/turismo/$id" as any}
              params={{ id: tour.id } as any}
              target="_blank"
            >
              <ExternalLink className="size-4 text-primary" />
              <span>Página Web</span>
            </Link>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={onCopyPublicUrl}
            title="Copiar link público da excursão"
            aria-label="Copiar link público da excursão"
            className="rounded-xl size-11 min-h-11 min-w-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isCopied ? (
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
                aria-label="Mais ações da excursão"
                className="rounded-xl size-11 min-h-11 min-w-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isExportingManifest ? (
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <MoreHorizontal className="size-4" />
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel className="text-xs text-muted-foreground">
                Operação & Documentos
              </DropdownMenuLabel>
              <DropdownMenuItem onClick={onOpenFleetModal} className="gap-2 cursor-pointer">
                <Bus className="size-4 text-muted-foreground" />
                <span>Trocar Veículo da Frota</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onOpenMagicLink} className="gap-2 cursor-pointer">
                <Link2 className="size-4 text-muted-foreground" />
                <span>Gerar Link Mágico (Guia / Parceiro)</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={onExportManifest}
                disabled={isExportingManifest}
                className="gap-2 cursor-pointer"
              >
                <Download className="size-4 text-muted-foreground" />
                <span>
                  {isExportingManifest ? "Gerando Manifesto..." : "Manifesto ANTT (PDF)"}
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onExportPassengersCsv} className="gap-2 cursor-pointer">
                <FileSpreadsheet className="size-4 text-muted-foreground" />
                <span>Exportar Passageiros (CSV)</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-muted-foreground">
                Alterar Status
              </DropdownMenuLabel>
              {(
                [
                  { id: "open", label: "Inscrições Abertas" },
                  { id: "confirmed", label: "Confirmada" },
                  { id: "closed", label: "Vendas Encerradas" },
                  { id: "completed", label: "Concluída" },
                  { id: "cancelled", label: "Cancelada" },
                ] as Array<{ id: GroupTourStatus; label: string }>
              ).map((item) => (
                <DropdownMenuItem
                  key={item.id}
                  onClick={() => onChangeStatus(item.id)}
                  className="gap-2 cursor-pointer justify-between"
                >
                  <span>{item.label}</span>
                  {statusKey === item.id && <Check className="size-3.5 text-primary" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            type="button"
            onClick={onSendWhatsappKit}
            className="rounded-xl text-xs font-semibold gap-2 h-11 min-h-11 px-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <WhatsappLogo size={16} weight="fill" />
            <span>Divulgar WhatsApp</span>
          </Button>
        </div>
      </div>

      {/* Faixa de Metadados (plana, sem caixas aninhadas) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border/60 border-t border-border/60 bg-muted/20">
        <div className="px-4 sm:px-6 py-3 space-y-1">
          <span className="text-xs text-muted-foreground block">Período da Excursão</span>
          <span className="text-sm font-semibold text-foreground tabular-nums block">
            {formatIsoDatePtBr(tour.departure_date)}
            {tour.departure_time ? ` · ${tour.departure_time}` : ""}
            {tour.return_date ? ` até ${formatIsoDatePtBr(tour.return_date)}` : ""}
          </span>
        </div>

        <div className="px-4 sm:px-6 py-3 space-y-1">
          <span className="text-xs text-muted-foreground block">Ocupação do Veículo</span>
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-foreground tabular-nums">
              {occupiedCount}/{totalSeats} ({occupancyPct}%)
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden" aria-hidden="true">
            <div
              className={`h-full transition-colors ${
                occupancyPct >= 80
                  ? "bg-success"
                  : occupancyPct >= 45
                    ? "bg-primary"
                    : "bg-warning"
              }`}
              style={{ width: `${Math.min(100, occupancyPct)}%` }}
            />
          </div>
        </div>

        <div className="px-4 sm:px-6 py-3 space-y-1">
          <span className="text-xs text-muted-foreground block">Tarifa por Pessoa</span>
          <span className="text-sm font-semibold text-foreground tabular-nums block">
            {formatMoney(tour.price_cents || 0)}
          </span>
        </div>

        <div className="px-4 sm:px-6 py-3 space-y-1">
          <span className="text-xs text-muted-foreground block">Receita Estimada</span>
          <span className="text-sm font-semibold text-primary tabular-nums block">
            {formatMoney(estimatedRevenueCents)}
          </span>
        </div>
      </div>
    </header>
  );
}
