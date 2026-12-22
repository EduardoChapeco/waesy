import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import {
  Users,
  CheckCircle2,
  TrendingUp,
  DollarSign,
  Kanban,
  Target,
  ArrowUpRight,
  Globe,
  UserPlus,
  Brain,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/state/states";
import { formatMoney } from "@/lib/money";
import { BUYING_STAGE_META, type BuyingStage } from "@/lib/crm/persona-intelligence-engine";

export interface CrmDashboardLeadStats {
  new: number;
  contacted: number;
  converted: number;
  lost: number;
  total: number;
}

export interface CrmDashboardPersonaSummary {
  totalCount: number;
  buyingStageDistribution?: Record<BuyingStage, number>;
  summaryStats?: {
    avgPropensity: number;
    decisionReadyCount: number;
    churnRiskCount: number;
  };
  topSearches?: Array<{ query: string; count: number; zeroResults: boolean }>;
}

export interface CrmDashboardViewProps {
  customers: any[];
  leads: any[];
  leadStats?: CrmDashboardLeadStats | null;
  newCustomers30d?: number;
  personaOverview?: CrmDashboardPersonaSummary | null;
  clientLabel?: string;
  clientsLabel?: string;
  onNavigateTab?: (tab: "clientes" | "funil" | "whatsapp" | "personas") => void;
}

export function CrmDashboardView({
  customers = [],
  leads = [],
  leadStats,
  newCustomers30d = 0,
  personaOverview,
  clientLabel = "Cliente",
  clientsLabel = "Clientes",
  onNavigateTab,
}: CrmDashboardViewProps) {
  const portfolio = useMemo(() => {
    const total = customers.length;
    const active = customers.filter((c) => c?.status === "active").length;
    const activationRate = total > 0 ? Math.round((active / total) * 100) : 0;
    const totalLtvCents = customers.reduce((acc, c) => acc + Number(c?.ltvCents ?? c?.total_spent_cents ?? 0), 0);
    const avgTicketCents = total > 0 ? Math.round(totalLtvCents / total) : 0;

    return {
      total,
      active,
      activationRate,
      totalLtvCents,
      avgTicketCents,
      newCustomers30d,
    };
  }, [customers, newCustomers30d]);

  const funnel = useMemo(() => {
    const totalLeads = leadStats?.total ?? leads.length;
    const newCount = leadStats?.new ?? leads.filter((l) => (l?.status || "new") === "new").length;
    const contactedCount = leadStats?.contacted ?? leads.filter((l) => l?.status === "contacted").length;
    const convertedCount = leadStats?.converted ?? leads.filter((l) => l?.status === "converted").length;
    const lostCount = leadStats?.lost ?? leads.filter((l) => l?.status === "lost").length;
    const conversionRate = totalLeads > 0 ? Math.round((convertedCount / totalLeads) * 100) : 0;
    const openPipelineCents = leads
      .filter((l) => l?.status !== "converted" && l?.status !== "lost")
      .reduce((acc, l) => acc + Number(l?.estimated_value_cents || 0), 0);

    return {
      totalLeads,
      conversionRate,
      openPipelineCents,
      stages: [
        { id: "new", label: "Novos Leads", count: newCount, tone: "bg-sky-500" },
        { id: "contacted", label: "Em Atendimento", count: contactedCount, tone: "bg-warning" },
        { id: "converted", label: "Convertidos", count: convertedCount, tone: "bg-emerald-500" },
        { id: "lost", label: "Perdidos", count: lostCount, tone: "bg-rose-500" },
      ],
    };
  }, [leads, leadStats]);

  const channels = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of customers) {
      const key = String(c?.channel || "direct").trim().toLowerCase() || "direct";
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const labels: Record<string, string> = {
      whatsapp: "WhatsApp",
      direct: "Balcão / Direto",
      site: "Site / E-commerce",
      indicacao: "Indicação",
      instagram: "Instagram",
      google: "Google",
    };

    const total = customers.length || 1;
    return Array.from(counts.entries())
      .map(([key, count]) => ({
        key,
        label: labels[key] || key,
        count,
        pct: Math.round((count / total) * 100),
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [customers]);

  const topCustomers = useMemo(() => {
    return [...customers]
      .filter((c) => Number(c?.ltvCents ?? c?.total_spent_cents ?? 0) > 0)
      .sort((a, b) => Number(b?.ltvCents ?? b?.total_spent_cents ?? 0) - Number(a?.ltvCents ?? a?.total_spent_cents ?? 0))
      .slice(0, 5);
  }, [customers]);

  return (
    <div className="space-y-6 pt-2">
      {/* ── 1. KPIs Executivos da Carteira & Pipeline ── */}
      <section aria-label="Indicadores principais do CRM" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-xl bg-card border border-border/60 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">{clientsLabel} na Base</span>
            <span className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Users className="size-4" />
            </span>
          </div>
          <div>
            <p className="text-2xl font-bold text-foreground font-mono tabular-nums">{portfolio.total}</p>
            <p className="text-xs text-muted-foreground mt-1">
              {portfolio.newCustomers30d} novos nos últimos 30 dias
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-card border border-border/60 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Taxa de Ativação</span>
            <span className="size-8 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="size-4" />
            </span>
          </div>
          <div>
            <p className="text-2xl font-bold text-foreground font-mono tabular-nums">
              {portfolio.activationRate}%
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {portfolio.active} {clientsLabel.toLowerCase()} ativos
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-card border border-border/60 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Conversão do Funil</span>
            <span className="size-8 rounded-lg bg-sky-500/10 text-sky-600 flex items-center justify-center shrink-0">
              <TrendingUp className="size-4" />
            </span>
          </div>
          <div>
            <p className="text-2xl font-bold text-foreground font-mono tabular-nums">
              {funnel.conversionRate}%
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {funnel.totalLeads} leads registrados no funil
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-card border border-border/60 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Ticket Médio</span>
            <span className="size-8 rounded-lg bg-warning/10 text-warning-strong flex items-center justify-center shrink-0">
              <DollarSign className="size-4" />
            </span>
          </div>
          <div>
            <p className="text-2xl font-bold text-foreground font-mono tabular-nums">
              {formatMoney(portfolio.avgTicketCents)}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              LTV acumulado: {formatMoney(portfolio.totalLtvCents)}
            </p>
          </div>
        </div>
      </section>

      {/* ── 2. Funil Comercial & Canais de Aquisição ── */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-xl bg-card border border-border/60 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Kanban className="size-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-foreground">Resumo do Funil</h2>
                <p className="text-xs text-muted-foreground">
                  Pipeline aberto: {formatMoney(funnel.openPipelineCents)}
                </p>
              </div>
            </div>
            {onNavigateTab && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onNavigateTab("funil")}
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-1 cursor-pointer shrink-0"
              >
                <span>Abrir Funil</span>
                <ArrowUpRight className="size-3.5" />
              </Button>
            )}
          </div>

          {funnel.totalLeads === 0 ? (
            <EmptyState
              icon={Target}
              title="Nenhum lead no funil"
              description="Quando novos leads chegarem pelo atendimento ou cadastro manual, o funil aparecerá aqui."
            />
          ) : (
            <div className="space-y-3">
              {funnel.stages.map((stage) => {
                const widthPct = funnel.totalLeads > 0 ? Math.round((stage.count / funnel.totalLeads) * 100) : 0;
                return (
                  <div key={stage.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-foreground">{stage.label}</span>
                      <span className="font-mono tabular-nums text-muted-foreground">
                        {stage.count} ({widthPct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className={`h-full rounded-full ${stage.tone} transition-colors duration-300`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="p-5 rounded-xl bg-card border border-border/60 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="size-8 rounded-lg bg-sky-500/10 text-sky-600 flex items-center justify-center shrink-0">
                <Globe className="size-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-foreground">Canais de Aquisição</h2>
                <p className="text-xs text-muted-foreground">
                  Origem dos {clientsLabel.toLowerCase()} cadastrados
                </p>
              </div>
            </div>
            {onNavigateTab && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onNavigateTab("clientes")}
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-1 cursor-pointer shrink-0"
              >
                <span>Ver Base</span>
                <ArrowUpRight className="size-3.5" />
              </Button>
            )}
          </div>

          {channels.length === 0 ? (
            <EmptyState
              icon={UserPlus}
              title="Sem origem registrada"
              description={`Cadastre o primeiro ${clientLabel.toLowerCase()} para acompanhar os canais de aquisição.`}
            />
          ) : (
            <div className="divide-y divide-border/40">
              {channels.map((ch) => (
                <div key={ch.key} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-foreground capitalize">{ch.label}</span>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="text-xs font-mono tabular-nums">
                      {ch.count}
                    </Badge>
                    <span className="text-xs font-mono tabular-nums text-muted-foreground w-10 text-right">
                      {ch.pct}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── 2B. Estágios de Compra & Inteligência de Personas ── */}
      {personaOverview && personaOverview.buyingStageDistribution && (
        <section className="p-5 rounded-xl bg-card border border-border/60 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <span className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Brain className="size-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-foreground">Estágios de Compra (Personas)</h2>
                <p className="text-xs text-muted-foreground">
                  Propensão média {personaOverview.summaryStats?.avgPropensity ?? 0}/100 •{" "}
                  {personaOverview.summaryStats?.decisionReadyCount ?? 0} em decisão de compra
                </p>
              </div>
            </div>
            {onNavigateTab && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onNavigateTab("personas")}
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-1 cursor-pointer shrink-0"
              >
                <span>Abrir Personas</span>
                <ArrowUpRight className="size-3.5" />
              </Button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {(Object.keys(BUYING_STAGE_META) as BuyingStage[]).map((stageKey) => {
              const count = personaOverview.buyingStageDistribution?.[stageKey] ?? 0;
              return (
                <div
                  key={stageKey}
                  className="p-3 rounded-lg bg-muted/30 border border-border/40 flex flex-col justify-between gap-1"
                >
                  <span className="text-2xs font-medium text-muted-foreground truncate">
                    {BUYING_STAGE_META[stageKey].label}
                  </span>
                  <span className="text-lg font-mono font-bold tabular-nums text-foreground">
                    {count}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ── 3. Maiores Clientes por LTV ── */}
      <section className="p-5 rounded-xl bg-card border border-border/60 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Principais {clientsLabel} por Volume</h2>
            <p className="text-xs text-muted-foreground">Ranking real baseado em compras acumuladas</p>
          </div>
          <Button asChild variant="outline" size="sm" className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-1">
            <Link to="/workspace/clientes" search={{ novo: undefined, search: undefined, status: undefined }}>
              <span>Carteira Completa</span>
              <ArrowUpRight className="size-3.5" />
            </Link>
          </Button>
        </div>

        {topCustomers.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">
            Nenhuma compra registrada para o ranking até o momento.
          </p>
        ) : (
          <div className="divide-y divide-border/40">
            {topCustomers.map((customer) => (
              <Link
                key={customer.id}
                to="/workspace/clientes/$id"
                params={{ id: customer.id }}
                className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3 hover:bg-muted/30 rounded-lg px-2 -mx-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground truncate">
                    {customer.fullName || customer.name || customer.full_name || `${clientLabel} sem nome`}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {customer.phone || customer.email || "Sem contato"}
                  </p>
                </div>
                <span className="text-xs font-mono font-bold tabular-nums text-foreground shrink-0">
                  {formatMoney(Number(customer.ltvCents ?? customer.total_spent_cents ?? 0))}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
