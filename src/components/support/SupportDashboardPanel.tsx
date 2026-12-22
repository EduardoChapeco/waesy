import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import {
  Clock,
  AlertTriangle,
  CheckCircle2,
  Star,
  Timer,
  ShieldCheck,
  Inbox,
  ArrowUpRight,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/state/states";
import {
  computeSupportDashboardMetrics,
  type SupportDashboardBreakdownItem,
} from "@/lib/support/helpdesk-engine";
import type { SupportTicketItem } from "@/services/support-tickets.functions";
import { cn } from "@/lib/utils";

export interface SupportKpiStripProps {
  tickets: SupportTicketItem[];
  onFilterCritical?: () => void;
}

export function SupportKpiStrip({ tickets, onFilterCritical }: SupportKpiStripProps) {
  const m = useMemo(() => computeSupportDashboardMetrics(tickets), [tickets]);

  const cards = [
    {
      id: "active",
      label: "Em Aberto",
      value: String(m.activeCount),
      meta: `${m.openCount} novos · ${m.inProgressCount} atend.`,
      icon: Inbox,
      tone: "text-foreground",
    },
    {
      id: "sla",
      label: "SLA em Risco",
      value: String(m.criticalSlaCount),
      meta: m.slaCompliancePct !== null ? `${m.slaCompliancePct}% no prazo` : "Sem histórico",
      icon: AlertTriangle,
      tone: m.criticalSlaCount > 0 ? "text-destructive" : "text-foreground",
      onClick: m.criticalSlaCount > 0 ? onFilterCritical : undefined,
    },
    {
      id: "frt",
      label: "1ª Resposta",
      value: m.avgFirstResponseMinutes !== null ? `${m.avgFirstResponseMinutes} min` : "—",
      meta: m.avgResolutionHours !== null ? `Resolução ${m.avgResolutionHours}h` : "Sem conclusões",
      icon: Timer,
      tone: "text-foreground",
    },
    {
      id: "resolved",
      label: "Resolvidos",
      value: String(m.resolvedCount),
      meta: `${m.waitingCount} aguardando`,
      icon: CheckCircle2,
      tone: "text-success-strong",
    },
    {
      id: "csat",
      label: "CSAT Médio",
      value: m.avgCsat !== null ? `${m.avgCsat.toFixed(1)}/5` : "—",
      meta: m.ratedCount > 0 ? `${m.ratedCount} avaliações` : "Sem avaliações",
      icon: Star,
      tone: m.avgCsat !== null ? "text-warning-strong" : "text-muted-foreground",
    },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
      {cards.map((card) => {
        const Icon = card.icon;
        const inner = (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground truncate">
                {card.label}
              </span>
              <Icon className="size-4 text-muted-foreground shrink-0" />
            </div>
            <div className={cn("text-xl font-bold tabular-nums tracking-tight", card.tone)}>
              {card.value}
            </div>
            <span className="text-xs text-muted-foreground truncate">{card.meta}</span>
          </>
        );

        if (card.onClick) {
          return (
            <button
              key={card.id}
              type="button"
              onClick={card.onClick}
              className="flex flex-col gap-1 p-3 rounded-xl bg-card border border-border/70 hover:border-destructive/50 text-left transition-colors cursor-pointer min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {inner}
            </button>
          );
        }

        return (
          <div
            key={card.id}
            className="flex flex-col gap-1 p-3 rounded-xl bg-card border border-border/70 text-left"
          >
            {inner}
          </div>
        );
      })}
    </div>
  );
}

function BreakdownList({
  title,
  items,
}: {
  title: string;
  items: SupportDashboardBreakdownItem[];
}) {
  return (
    <div className="rounded-xl bg-card border border-border/70 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        <Badge variant="outline" className="text-xs font-mono">
          {items.reduce((acc, i) => acc + i.count, 0)}
        </Badge>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground py-4">Sem dados registrados.</p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div key={item.key} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-foreground truncate">{item.label}</span>
                <span className="font-mono text-muted-foreground tabular-nums shrink-0">
                  {item.count} ({item.percent}%)
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-primary transition-opacity duration-200"
                  style={{ width: `${Math.max(4, item.percent)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export interface SupportDashboardPanelProps {
  tickets: SupportTicketItem[];
  formsCount: number;
  rmaCount: number;
}

export function SupportDashboardPanel({
  tickets,
  formsCount,
  rmaCount,
}: SupportDashboardPanelProps) {
  const m = useMemo(() => computeSupportDashboardMetrics(tickets), [tickets]);

  if (tickets.length === 0 && formsCount === 0 && rmaCount === 0) {
    return (
      <EmptyState
        icon={ShieldCheck}
        title="Sem volume registrado"
        description="Quando clientes abrirem chamados pelo WhatsApp, App Oficial, formulários ou portal, os indicadores reais aparecerão aqui."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl bg-card border border-border/70 p-4 flex items-center justify-between gap-3">
          <div className="space-y-1">
            <span className="text-xs text-muted-foreground font-medium">Formulários Recebidos</span>
            <p className="text-2xl font-bold tabular-nums text-foreground">{formsCount}</p>
          </div>
          <Clock className="size-5 text-muted-foreground shrink-0" />
        </div>
        <div className="rounded-xl bg-card border border-border/70 p-4 flex items-center justify-between gap-3">
          <div className="space-y-1">
            <span className="text-xs text-muted-foreground font-medium">Trocas & Devoluções</span>
            <p className="text-2xl font-bold tabular-nums text-foreground">{rmaCount}</p>
          </div>
          <ShieldCheck className="size-5 text-muted-foreground shrink-0" />
        </div>
        <Link
          to="/workspace/avaliacoes"
          className="rounded-xl bg-card border border-border/70 p-4 flex items-center justify-between gap-3 hover:border-border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="space-y-1">
            <span className="text-xs text-muted-foreground font-medium">Avaliações & Reputação</span>
            <p className="text-sm font-semibold text-foreground inline-flex items-center gap-1">
              <span>Abrir painel</span>
              <ArrowUpRight className="size-4" />
            </p>
          </div>
          <Star className="size-5 text-warning-strong shrink-0" />
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <BreakdownList title="Chamados por Status" items={m.byStatus} />
        <BreakdownList title="Origem por Canal" items={m.byChannel} />
        <BreakdownList title="Volume por Categoria" items={m.byCategory} />
        <BreakdownList title="Distribuição por Prioridade" items={m.byPriority} />
      </div>
    </div>
  );
}
