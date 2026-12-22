import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Building2, CheckCircle2, Globe, Loader2, Phone, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/state/states";
import { FullViewportKanban } from "@/components/workspace/kanban/full-viewport-kanban";
import { formatMoney } from "@/lib/money";
import {
  listB2bOnboardingKanbanLeads,
  moveB2bOnboardingKanbanLead,
  type B2bOnboardingLeadCardDTO,
} from "@/services/system-onboarding.functions";

const B2B_STAGES: Array<{
  key: B2bOnboardingLeadCardDTO["pipeline_stage"];
  label: string;
  eventLabel: string;
}> = [
  { key: "lead_captured", label: "Lead Capturado", eventLabel: "CAPI: Lead" },
  { key: "workspace_created", label: "Workspace Criado", eventLabel: "CAPI: QualifiedLead" },
  { key: "onboarding_in_progress", label: "Em Ativação", eventLabel: "Ativação Guiada" },
  { key: "onboarding_completed", label: "Ativado 100%", eventLabel: "CAPI: QualifiedLead" },
  { key: "paid_subscriber", label: "Assinante Pago", eventLabel: "CAPI + Google: Purchase" },
];

export function AdminB2bOnboardingKanbanPanel() {
  const queryClient = useQueryClient();
  const [movingId, setMovingId] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin-b2b-onboarding-kanban"],
    queryFn: () => listB2bOnboardingKanbanLeads(),
    staleTime: 30_000,
  });

  const handleAdvanceStage = async (
    card: B2bOnboardingLeadCardDTO,
    nextStage: B2bOnboardingLeadCardDTO["pipeline_stage"],
  ) => {
    setMovingId(card.id);
    try {
      await moveB2bOnboardingKanbanLead({
        data: {
          launchLeadId: card.launch_lead_id,
          storeId: card.store_id,
          companyName: card.company_name,
          whatsapp: card.whatsapp,
          email: card.email,
          toStage: nextStage,
          estimatedMrrCents: nextStage === "paid_subscriber" ? Math.max(card.estimated_mrr_cents, 19700) : card.estimated_mrr_cents,
        },
      });
      toast.success(`Empresa movida para ${B2B_STAGES.find((s) => s.key === nextStage)?.label || nextStage}.`);
      await queryClient.invalidateQueries({ queryKey: ["admin-b2b-onboarding-kanban"] });
    } catch (err: any) {
      toast.error(err?.message || "Erro ao mover empresa no Kanban B2B.");
    } finally {
      setMovingId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="h-48 rounded-lg bg-muted animate-pulse motion-reduce:animate-none" />
        <div className="h-48 rounded-lg bg-muted animate-pulse motion-reduce:animate-none" />
        <div className="h-48 rounded-lg bg-muted animate-pulse motion-reduce:animate-none" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="rounded-lg border border-border bg-card p-6 flex items-center justify-between gap-4">
        <span className="text-sm text-muted-foreground">Falha ao carregar o funil comercial B2B de onboarding.</span>
        <Button
          type="button"
          variant="outline"
          onClick={() => refetch()}
          className="h-11 min-h-11 rounded-lg text-xs font-semibold focus-visible:ring-2"
        >
          Tentar novamente
        </Button>
      </div>
    );
  }

  const { cards, kpis } = data;

  return (
    <div className="space-y-6">
      {/* KPIs Comerciais B2B */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-lg border border-border bg-card p-4 space-y-1">
          <span className="text-xs text-muted-foreground block">Leads e Empresas</span>
          <span className="text-2xl font-bold font-mono text-foreground">{kpis.totalLeads}</span>
        </div>
        <div className="rounded-lg border border-border bg-card p-4 space-y-1">
          <span className="text-xs text-muted-foreground block">Workspaces Criados</span>
          <span className="text-2xl font-bold font-mono text-foreground">{kpis.workspacesCreated}</span>
        </div>
        <div className="rounded-lg border border-border bg-card p-4 space-y-1">
          <span className="text-xs text-muted-foreground block">Ativados 100%</span>
          <span className="text-2xl font-bold font-mono text-foreground">{kpis.activated100}</span>
        </div>
        <div className="rounded-lg border border-border bg-card p-4 space-y-1">
          <span className="text-xs text-muted-foreground block">Com Atribuição Ads</span>
          <span className="text-2xl font-bold font-mono text-foreground">{kpis.attributedCount}</span>
        </div>
        <div className="rounded-lg border border-border bg-card p-4 space-y-1 col-span-2 lg:col-span-1">
          <span className="text-xs text-muted-foreground block">Receita Mensal Recorrente</span>
          <span className="text-2xl font-bold font-mono text-foreground">{formatMoney(kpis.estimatedMrrCents)}</span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Avançar uma empresa dispara conversões server-side no cofre Master (Meta CAPI v22.0 e Google Data Manager v1).
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={() => refetch()}
          className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2"
        >
          <RefreshCw className="size-4" />
          <span>Atualizar Funil</span>
        </Button>
      </div>

      {cards.length === 0 ? (
        <EmptyState
          title="Nenhuma empresa no funil comercial"
          description="Leads capturados na landing /home e empresas credenciadas em /onboarding/empresa aparecem aqui automaticamente."
        />
      ) : (
        <FullViewportKanban
          columnWidthClass="w-72 sm:w-80"
          onDropItem={(cardId, targetStage) => {
            const found = cards.find((c) => c.id === cardId);
            if (!found || found.pipeline_stage === targetStage) return;
            void handleAdvanceStage(found, targetStage as B2bOnboardingLeadCardDTO["pipeline_stage"]);
          }}
          columns={B2B_STAGES.map((stage, stageIdx) => {
            const stageCards = cards.filter((c) => c.pipeline_stage === stage.key);
            const nextStage = B2B_STAGES[stageIdx + 1]?.key || null;

            return {
              id: stage.key,
              title: stage.label,
              color:
                stage.key === "paid_subscriber"
                  ? "var(--success)"
                  : stage.key === "onboarding_completed"
                    ? "var(--primary)"
                    : stage.key === "onboarding_in_progress"
                      ? "var(--warning)"
                      : "var(--muted-foreground)",
              items: stageCards,
              headerMeta: (
                <span className="text-2xs font-mono text-muted-foreground">{stage.eventLabel}</span>
              ),
              emptyState: <span>Nenhuma empresa nesta etapa</span>,
              renderItem: (card) => (
                <div
                  key={card.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/waesy-kanban-id", card.id);
                    e.dataTransfer.setData("text/plain", card.id);
                  }}
                  className="rounded-xl border border-border/60 bg-card p-4 space-y-3 overflow-hidden min-w-0 cursor-grab active:cursor-grabbing"
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-bold text-foreground leading-snug break-words min-w-0 flex-1">
                        {card.company_name}
                      </span>
                      <Badge variant="outline" className="text-2xs font-mono uppercase shrink-0">
                        {card.plan_tier}
                      </Badge>
                    </div>
                    {card.city && (
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <Building2 className="size-3 shrink-0" />
                        {card.city}
                      </span>
                    )}
                  </div>

                  {/* Barra de Progresso de Ativação */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-2xs text-muted-foreground">
                      <span>Ativação</span>
                      <span className="font-mono font-semibold text-foreground">{card.onboarding_progress}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full bg-primary"
                        style={{ width: `${Math.min(100, Math.max(0, card.onboarding_progress))}%` }}
                      />
                    </div>
                  </div>

                  {/* Badges de Canal de Aquisição */}
                  <div className="flex flex-wrap items-center gap-1">
                    {card.has_meta_click && (
                      <Badge variant="outline" className="text-2xs font-mono">
                        Meta Ads
                      </Badge>
                    )}
                    {card.has_google_click && (
                      <Badge variant="outline" className="text-2xs font-mono">
                        Google Ads
                      </Badge>
                    )}
                    {card.utm_source && (
                      <Badge variant="secondary" className="text-2xs font-mono">
                        {card.utm_source}
                      </Badge>
                    )}
                    {card.utm_campaign && (
                      <Badge variant="outline" className="text-2xs font-mono truncate max-w-full">
                        {card.utm_campaign}
                      </Badge>
                    )}
                    {!card.has_meta_click && !card.has_google_click && !card.utm_source && (
                      <span className="text-2xs text-muted-foreground flex items-center gap-1">
                        <Globe className="size-3" /> Orgânico / Direto
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 min-w-0">
                    {card.whatsapp ? (
                      <a
                        href={`https://wa.me/55${card.whatsapp.replace(/\D/g, "")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Phone className="size-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    ) : (
                      <span className="text-2xs text-muted-foreground">Sem telefone</span>
                    )}

                    {nextStage ? (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={movingId === card.id}
                        onClick={() => handleAdvanceStage(card, nextStage)}
                        className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2"
                      >
                        {movingId === card.id ? (
                          <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                        ) : (
                          <>
                            <span>Avançar</span>
                            <ArrowRight className="size-3.5" />
                          </>
                        )}
                      </Button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                        <CheckCircle2 className="size-4" /> Ativo
                      </span>
                    )}
                  </div>
                </div>
              ),
            };
          })}
        />
      )}
    </div>
  );
}
