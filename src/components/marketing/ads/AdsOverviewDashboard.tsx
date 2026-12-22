import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  DollarSign,
  Download,
  Eye,
  FileJson,
  Lock,
  MousePointerClick,
  Percent,
  RefreshCw,
  TrendingUp,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SimLabQuickTestSheet } from "@/components/simlab/SimLabQuickTestSheet";
import {
  computeAggregatedCampaignMetrics,
  computeBudgetPacing,
  computeCampaignHealthFlags,
  filterCampaignsByPeriod,
} from "@/lib/ad-tech/ads-analytics";
import { formatCampaignsToCsv, triggerTextDownload } from "@/lib/ad-tech/ads-csv";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { AdCampaign } from "@/services/ads.functions";

const PERIOD_OPTIONS = [
  { id: "7d", label: "7 dias", days: 7 },
  { id: "30d", label: "30 dias", days: 30 },
  { id: "90d", label: "90 dias", days: 90 },
  { id: "all", label: "Tudo", days: null },
] as const;

export interface AdsOverviewDashboardProps {
  campaigns: AdCampaign[];
  roiMetrics: any;
  ltvMetrics: any;
  tierStatus: any;
  isSyncing: boolean;
  isDiagnosing: boolean;
  lastSyncedAt: string | null;
  onSync: () => void;
  onDiagnose: () => void;
  onOpenUpsell: () => void;
  onNavigateTab: (tab: string) => void;
  onSelectCampaign: (campaign: AdCampaign) => void;
}

export function AdsOverviewDashboard({
  campaigns,
  roiMetrics,
  ltvMetrics,
  tierStatus,
  isSyncing,
  isDiagnosing,
  lastSyncedAt,
  onSync,
  onDiagnose,
  onOpenUpsell,
  onNavigateTab,
  onSelectCampaign,
}: AdsOverviewDashboardProps) {
  const [period, setPeriod] = useState<(typeof PERIOD_OPTIONS)[number]["id"]>("all");

  const safeCampaigns = useMemo(() => {
    const opt = PERIOD_OPTIONS.find((p) => p.id === period);
    return filterCampaignsByPeriod(Array.isArray(campaigns) ? campaigns : [], opt?.days ?? null);
  }, [campaigns, period]);

  const metrics = useMemo(() => computeAggregatedCampaignMetrics(safeCampaigns), [safeCampaigns]);

  const handleExportReport = () => {
    const csv = formatCampaignsToCsv(safeCampaigns);
    triggerTextDownload(
      `waesy-relatorio-resultados-${period}-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
      "text/csv;charset=utf-8",
    );
    toast.success(`Relatório (${safeCampaigns.length} campanha(s)) exportado em CSV.`);
  };

  const handleExportJsonReport = () => {
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        period,
        summary: metrics,
        campaigns: safeCampaigns,
      },
      null,
      2,
    );
    triggerTextDownload(
      `waesy-relatorio-resultados-${period}-${new Date().toISOString().slice(0, 10)}.json`,
      payload,
      "application/json;charset=utf-8",
    );
    toast.success(`Relatório (${safeCampaigns.length} campanha(s)) exportado em JSON.`);
  };

  const totalImpressions = metrics.totalImpressions;
  const totalClicks = metrics.totalClicks;
  const totalLeads = metrics.totalLeads;
  const totalObservedSpendCents = metrics.totalObservedSpendCents;
  const avgCtr = metrics.avgCtrPercent;
  const avgCpcCents = metrics.avgCpcCents;
  const avgCplCents = metrics.avgCplCents;

  const attributedRevenueCents = Number(
    roiMetrics?.attributedRevenueCents ?? roiMetrics?.totalRevenueCents ?? metrics.totalCampaignRevenueCents,
  );
  const attributedOrdersCount = Number(roiMetrics?.attributedOrdersCount ?? roiMetrics?.totalOrdersCount ?? 0);
  const campaignRoas =
    totalObservedSpendCents != null && totalObservedSpendCents > 0
      ? attributedRevenueCents / totalObservedSpendCents
      : null;

  const activeCount = metrics.activeCount;
  const pausedCount = metrics.pausedCount;
  const observedSpendCampaignsLength = metrics.observedSpendCampaignCount;

  const topCampaigns = [...safeCampaigns]
    .sort((a, b) => {
      const revDiff = (b.revenue_cents || 0) - (a.revenue_cents || 0);
      if (revDiff !== 0) return revDiff;
      return (b.clicks_count || 0) - (a.clicks_count || 0);
    })
    .slice(0, 5);

  const formattedLastSync = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <div className="space-y-4">
      {/* Header do Painel de Resultados */}
      <div className="rounded-lg border border-border/60 bg-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="text-xs font-semibold uppercase tracking-wider">
                Atribuição de Campanhas
              </Badge>
              <Badge variant={tierStatus?.isMaxUnlocked ? "default" : "secondary"} className="text-xs">
                Plano {String(tierStatus?.planTier || "free").toUpperCase()}
                {tierStatus?.boostDiscountPercent ? ` (-${tierStatus.boostDiscountPercent}% no Boost)` : ""}
              </Badge>
              {formattedLastSync && (
                <span className="text-xs text-muted-foreground font-mono">
                  Sync: {formattedLastSync}
                </span>
              )}
            </div>
            <h2 className="text-base font-bold text-foreground">
              Resultados das Campanhas
            </h2>
            <p className="text-xs text-muted-foreground">
              {safeCampaigns.length === 0
                ? "Nenhuma campanha cadastrada ainda. Crie ou importe campanhas para acompanhar retorno."
                : `${activeCount} ativa(s), ${pausedCount} pausada(s) · ${attributedOrdersCount} pedido(s) pago(s) atribuído(s) por ID exato.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-muted/40 p-1 rounded-lg border border-border/40">
              {PERIOD_OPTIONS.map((opt) => (
                <Button
                  key={opt.id}
                  type="button"
                  size="sm"
                  variant={period === opt.id ? "secondary" : "ghost"}
                  onClick={() => setPeriod(opt.id)}
                  className="h-11 min-h-11 rounded-md px-3 text-xs font-semibold focus-visible:ring-2"
                >
                  {opt.label}
                </Button>
              ))}
            </div>
            <SimLabQuickTestSheet
              initialTitle={safeCampaigns[0]?.title || "Campanha Local"}
              initialDescription={safeCampaigns[0]?.headline || "Oferta para clientes da região"}
              sourceEntityType="ad_campaign"
              triggerLabel="Simular"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={safeCampaigns.length === 0}
              onClick={handleExportReport}
              className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
            >
              <Download className="size-4" />
              <span>CSV</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={safeCampaigns.length === 0}
              onClick={handleExportJsonReport}
              className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
            >
              <FileJson className="size-4" />
              <span>JSON</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSyncing}
              onClick={onSync}
              className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
            >
              <RefreshCw className={cn("size-4", isSyncing && "animate-spin motion-reduce:animate-none")} />
              <span>{isSyncing ? "Sincronizando..." : "Sincronizar"}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isDiagnosing}
              onClick={onDiagnose}
              className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
            >
              <Activity className="size-4" />
              <span>{isDiagnosing ? "Auditando..." : "Auditar Contas"}</span>
            </Button>
            {!tierStatus?.isMaxUnlocked && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onOpenUpsell}
                className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
              >
                <Lock className="size-4" />
                <span>Desbloquear Max</span>
              </Button>
            )}
          </div>
        </div>

        {/* KPIs strictly scoped to Campaigns */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          <div className="rounded-lg bg-muted/30 p-3 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Gasto Real Observado</span>
              <DollarSign className="size-4" />
            </div>
            <p className="text-lg font-bold font-mono text-foreground">
              {totalObservedSpendCents == null ? "Não observado" : formatMoney(totalObservedSpendCents)}
            </p>
            <p className="text-xs text-muted-foreground">
              {totalObservedSpendCents == null
                ? "Aguardando sync ou importação"
                : `${observedSpendCampaignsLength} campanha(s) · Planejado ${formatMoney(metrics.totalPlannedBudgetCents)}`}
            </p>
          </div>

          <div className="rounded-lg bg-muted/30 p-3 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Receita Atribuída</span>
              <TrendingUp className="size-4" />
            </div>
            <p className="text-lg font-bold font-mono text-foreground">
              {formatMoney(attributedRevenueCents)}
            </p>
            <p className="text-xs text-muted-foreground">
              {campaignRoas == null
                ? "ROAS indisponível sem gasto real"
                : `ROAS observado: ${campaignRoas.toFixed(2)}x`}
            </p>
          </div>

          <div className="rounded-lg bg-muted/30 p-3 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Alcance e Cliques</span>
              <Eye className="size-4" />
            </div>
            <p className="text-lg font-bold font-mono text-foreground">
              {totalClicks.toLocaleString("pt-BR")} cliques
            </p>
            <p className="text-xs text-muted-foreground">
              {totalImpressions.toLocaleString("pt-BR")} impressões · CTR {avgCtr.toFixed(2)}%
            </p>
          </div>

          <div className="rounded-lg bg-muted/30 p-3 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Leads e Custos</span>
              <MousePointerClick className="size-4" />
            </div>
            <p className="text-lg font-bold font-mono text-foreground">
              {totalLeads.toLocaleString("pt-BR")} leads
            </p>
            <p className="text-xs text-muted-foreground">
              CPC {avgCpcCents == null ? "—" : formatMoney(avgCpcCents)} · CPL {avgCplCents == null ? "—" : formatMoney(avgCplCents)}
              {metrics.leadConversionRatePercent != null ? ` · Conv ${metrics.leadConversionRatePercent.toFixed(1)}%` : ""}
            </p>
          </div>
        </div>
      </div>

      {/* Separated Card: Global Store CRM Health vs Top Campaigns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border border-border/60 bg-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">Saúde Global da Loja (CRM)</h3>
              <p className="text-xs text-muted-foreground">
                Base histórica completa da loja, independente do período das campanhas.
              </p>
            </div>
            <Users className="size-4 text-muted-foreground shrink-0" />
          </div>

          {ltvMetrics ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="rounded-lg bg-muted/30 p-3 space-y-1">
                <span className="text-xs text-muted-foreground block">LTV Médio</span>
                <strong className="text-sm font-mono text-foreground">
                  {formatMoney(ltvMetrics.averageLtvCents || 0)}
                </strong>
              </div>
              <div className="rounded-lg bg-muted/30 p-3 space-y-1">
                <span className="text-xs text-muted-foreground block">CAC Atribuído</span>
                <strong className="text-sm font-mono text-foreground">
                  {formatMoney(ltvMetrics.attributedCacCents ?? ltvMetrics.cacCents ?? 0)}
                </strong>
              </div>
              <div className="rounded-lg bg-muted/30 p-3 space-y-1">
                <span className="text-xs text-muted-foreground block">Taxa de Recompra</span>
                <strong className="text-sm font-mono text-foreground">
                  {Number(ltvMetrics.repeatPurchaseRate || 0).toFixed(1)}%
                </strong>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground py-4">
              Dados históricos de LTV ainda não disponíveis para esta loja.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/40">
            <Button asChild variant="outline" size="sm" className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-1 focus-visible:ring-2">
              <Link to="/workspace/marketing/telemetria">
                <BarChart3 className="size-3.5" />
                <span>Telemetria Completa</span>
                <ArrowUpRight className="size-3.5" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm" className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-1 focus-visible:ring-2">
              <Link to="/workspace/marketing/pixels">
                <Percent className="size-3.5" />
                <span>Pixels e CAPI</span>
                <ArrowUpRight className="size-3.5" />
              </Link>
            </Button>
          </div>
        </div>

        <div className="rounded-lg border border-border/60 bg-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">Desempenho por Campanha</h3>
              <p className="text-xs text-muted-foreground">
                Top 5 campanhas ordenadas por receita e cliques.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onNavigateTab("campanhas")}
              className="h-11 min-h-11 rounded-lg text-xs font-semibold focus-visible:ring-2"
            >
              Ver todas
            </Button>
          </div>

          {topCampaigns.length === 0 ? (
            <div className="py-6 text-center space-y-2 rounded-lg bg-muted/20">
              <p className="text-xs font-semibold text-foreground">Sem campanhas no período</p>
              <p className="text-xs text-muted-foreground">
                Publique um anúncio local ou conecte Meta/Google Ads para ver o ranking.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/40">
              {topCampaigns.map((camp) => {
                const ctr =
                  camp.impressions_count > 0
                    ? ((camp.clicks_count / camp.impressions_count) * 100).toFixed(2)
                    : "0.00";
                return (
                  <button
                    key={camp.id}
                    type="button"
                    onClick={() => onSelectCampaign(camp)}
                    className="w-full py-2 px-1 flex items-center justify-between gap-3 text-left hover:bg-muted/30 rounded-lg transition-colors min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-foreground truncate">{camp.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {camp.impressions_count.toLocaleString("pt-BR")} imp · {camp.clicks_count} clq ({ctr}%)
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-mono font-semibold text-foreground">
                        {camp.spent_cents == null ? "—" : formatMoney(camp.spent_cents)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {camp.leads_count || 0} leads
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Separated Attribution Breakdown Table */}
      {topCampaigns.length > 0 && (
        <div className="rounded-lg border border-border/60 bg-card overflow-hidden">
          <div className="p-4 bg-muted/20 border-b border-border/40 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">Detalhamento por Campanha</h3>
              <p className="text-xs text-muted-foreground">
                Comparativo direto de investimento, alcance, leads e receita atribuída no recorte selecionado.
              </p>
            </div>
            <Badge variant="outline" className="text-xs font-mono">
              {topCampaigns.length} exibida(s)
            </Badge>
          </div>
          <div className="overflow-x-auto scroll-area">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 text-muted-foreground font-semibold border-b border-border/40">
                <tr>
                  <th className="py-3 px-4">Campanha</th>
                  <th className="py-3 px-4">Canal</th>
                  <th className="py-3 px-4 text-right">Gasto Real</th>
                  <th className="py-3 px-4 text-right">Receita</th>
                  <th className="py-3 px-4 text-right">ROAS</th>
                  <th className="py-3 px-4 text-right">CTR</th>
                  <th className="py-3 px-4 text-right">CPC</th>
                  <th className="py-3 px-4 text-right">Consumo</th>
                  <th className="py-3 px-4 text-right">Leads (CPL)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {topCampaigns.map((camp) => {
                  const ctr =
                    camp.impressions_count > 0
                      ? ((camp.clicks_count / camp.impressions_count) * 100).toFixed(2)
                      : "0.00";
                  const cpcCents =
                    camp.spent_cents != null && camp.clicks_count > 0
                      ? Math.round(camp.spent_cents / camp.clicks_count)
                      : null;
                  const cplCents =
                    camp.spent_cents != null && (camp.leads_count || 0) > 0
                      ? Math.round(camp.spent_cents / (camp.leads_count || 1))
                      : null;
                  const roas =
                    camp.spent_cents != null && camp.spent_cents > 0
                      ? (camp.revenue_cents || 0) / camp.spent_cents
                      : null;
                  const pacing = computeBudgetPacing(camp);
                  const flags = computeCampaignHealthFlags(camp);

                  return (
                    <tr
                      key={`breakdown-${camp.id}`}
                      tabIndex={0}
                      onClick={() => onSelectCampaign(camp)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectCampaign(camp);
                        }
                      }}
                      className="hover:bg-muted/20 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                    >
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-semibold text-foreground truncate">{camp.title}</div>
                        {flags.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {flags.slice(0, 2).map((flag) => (
                              <Badge
                                key={flag.code}
                                variant={
                                  flag.severity === "destructive"
                                    ? "destructive"
                                    : flag.severity === "warning"
                                      ? "secondary"
                                      : "outline"
                                }
                                className="text-xs"
                              >
                                {flag.label}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <Badge variant="outline" className="text-xs font-mono">
                          {camp.platform || "waesy_local"}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-right font-mono">
                        {camp.spent_cents == null ? "—" : formatMoney(camp.spent_cents)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono">
                        {formatMoney(camp.revenue_cents || 0)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold">
                        {roas == null ? "—" : `${roas.toFixed(2)}x`}
                      </td>
                      <td className="py-3 px-4 text-right font-mono">{ctr}%</td>
                      <td className="py-3 px-4 text-right font-mono">
                        {cpcCents == null ? "—" : formatMoney(cpcCents)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono">
                        {pacing.utilizationPercent == null
                          ? "—"
                          : `${pacing.utilizationPercent.toFixed(0)}%`}
                      </td>
                      <td className="py-3 px-4 text-right font-mono">
                        {camp.leads_count || 0}
                        {cplCents != null ? ` (${formatMoney(cplCents)})` : ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Bidirectional Ecosystem Links */}
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="sm" className="h-11 min-h-11 rounded-lg text-xs font-medium gap-1 focus-visible:ring-2">
          <Link to="/workspace/integracoes/marketplaces">
            <span>Marketplaces</span>
            <ArrowUpRight className="size-3.5" />
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm" className="h-11 min-h-11 rounded-lg text-xs font-medium gap-1 focus-visible:ring-2">
          <Link to="/workspace/marketing/afiliados">
            <span>Afiliados</span>
            <ArrowUpRight className="size-3.5" />
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm" className="h-11 min-h-11 rounded-lg text-xs font-medium gap-1 focus-visible:ring-2">
          <Link to="/workspace/marketing/anuncios/novo" search={{ tab: undefined }}>
            <span>Editor Completo</span>
            <ArrowUpRight className="size-3.5" />
          </Link>
        </Button>
      </div>
    </div>
  );
}
