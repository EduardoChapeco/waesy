import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Download,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { Progress } from "@/components/ui/progress";
import {
  getContextualModuleMetricsFn,
  type ContextualMetricKpi,
  type ContextualMetricsModule,
} from "@/services/contextual-metrics.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { formatMoney } from "@/lib/money";

const PERIOD_OPTIONS = [
  { label: "7 dias", days: 7 },
  { label: "30 dias", days: 30 },
  { label: "90 dias", days: 90 },
  { label: "Tudo", days: 3650 },
] as const;

export const CONTEXTUAL_MODULE_LABELS: Record<ContextualMetricsModule, string> = {
  projetos: "Projetos",
  tarefas: "Tarefas",
  pedidos: "Pedidos",
  clientes: "Clientes",
  comercial: "Comercial",
  suporte: "Suporte",
  turismo: "Turismo",
  financeiro: "Financeiro",
  agenda: "Agenda",
  estoque: "Estoque",
};

function formatKpiValue(kpi: ContextualMetricKpi): string {
  if (kpi.format === "currency_cents") return formatMoney(kpi.value);
  if (kpi.format === "percent") return `${kpi.value}%`;
  if (kpi.format === "days") return `${kpi.value}d`;
  return kpi.value.toLocaleString("pt-BR");
}

function getToneClass(tone?: ContextualMetricKpi["tone"]): string {
  if (tone === "danger") return "text-destructive";
  if (tone === "warning") return "text-warning";
  if (tone === "success") return "text-success";
  if (tone === "primary") return "text-primary";
  return "text-foreground";
}

interface ContextualMetricsDashboardProps {
  module: ContextualMetricsModule;
  projectId?: string | null;
  periodDays?: number;
  onPeriodChange?: (days: number) => void;
  compact?: boolean;
  showFullPageLink?: boolean;
}

export function ContextualMetricsDashboard({
  module,
  projectId,
  periodDays: controlledPeriodDays,
  onPeriodChange,
  compact = false,
  showFullPageLink = true,
}: ContextualMetricsDashboardProps) {
  const [internalPeriodDays, setInternalPeriodDays] = useState<number>(controlledPeriodDays ?? 30);
  const periodDays = controlledPeriodDays ?? internalPeriodDays;

  const setPeriodDays = (next: number) => {
    setInternalPeriodDays(next);
    onPeriodChange?.(next);
  };

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["contextual-metrics", module, periodDays, projectId || "all"],
    queryFn: () =>
      getContextualModuleMetricsFn({
        data: {
          module,
          periodDays,
          projectId: projectId || undefined,
        },
      }),
    staleTime: 60_000,
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-64 rounded-2xl" />
        <Skeleton className="h-40 rounded-2xl" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="p-6 rounded-2xl bg-muted/40 text-center space-y-3">
        <AlertTriangle className="size-8 text-warning mx-auto" />
        <p className="text-sm font-semibold text-foreground">
          Não foi possível carregar as métricas de {CONTEXTUAL_MODULE_LABELS[module]}.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          className="h-11 sm:h-9 rounded-xl gap-2"
        >
          <RefreshCw className="size-4" />
          <span>Tentar novamente</span>
        </Button>
      </div>
    );
  }

  const hasSeries = data.series.some((s) => s.created > 0 || s.completed > 0);

  const handleExportCsv = () => {
    const rows: string[][] = [
      ["Seção", "Indicador", "Valor", "Detalhe"],
      ...data.kpis.map((k) => ["KPI", k.label, formatKpiValue(k), k.helper || ""]),
      ...data.breakdowns.map((b) => ["Distribuição", b.label, String(b.count), `${b.percent}%`]),
    ];
    const csv =
      "\uFEFF" +
      rows
        .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
        .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `metricas-${module}-${periodDays}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho & Período */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground truncate">{data.title}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-muted/60">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.days}
                type="button"
                onClick={() => setPeriodDays(opt.days)}
                className={`px-3 h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  periodDays === opt.days
                    ? "bg-background text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-xl text-xs font-semibold gap-1.5"
          >
            <Download className="size-3.5" />
            <span>CSV</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => refetch()}
            disabled={isFetching}
            aria-label="Atualizar métricas"
            className="size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-0 sm:min-w-0 rounded-xl"
          >
            <RefreshCw className={`size-4 ${isFetching ? "animate-spin motion-reduce:animate-none" : ""}`} />
          </Button>
          {showFullPageLink && (
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-11 sm:h-9 rounded-xl gap-2 text-xs font-semibold"
            >
              <Link
                to="/workspace/metricas"
                search={{ module, projectId: projectId || undefined } as any}
              >
                <span>Tela cheia</span>
                <ExternalLink className="size-3.5" />
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div
        className={
          compact
            ? "grid grid-cols-2 sm:grid-cols-3 gap-3"
            : "grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3"
        }
      >
        {data.kpis.map((kpi) => (
          <div key={kpi.id} className="p-4 rounded-2xl bg-muted/40 space-y-1">
            <span className="text-xs font-medium text-muted-foreground block truncate">
              {kpi.label}
            </span>
            <div className={`text-2xl font-bold font-mono tabular-nums ${getToneClass(kpi.tone)}`}>
              {formatKpiValue(kpi)}
            </div>
            {kpi.helper && (
              <span className="text-xs text-muted-foreground block">{kpi.helper}</span>
            )}
          </div>
        ))}
      </div>

      {/* Série Temporal */}
      {hasSeries && (
        <div className="p-4 sm:p-5 rounded-2xl bg-muted/30 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-foreground">Evolução no período</span>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-primary inline-block" />
                Entradas
              </span>
              <span className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-success inline-block" />
                Concluídos
              </span>
            </div>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <AreaChart data={data.series} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--background)",
                    borderColor: "var(--border)",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="created"
                  name="Entradas"
                  stroke="var(--primary)"
                  fill="var(--primary)"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="completed"
                  name="Concluídos"
                  stroke="var(--success)"
                  fill="var(--success)"
                  fillOpacity={0.12}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Breakdown & Alertas */}
      <div className={compact ? "space-y-4" : "grid grid-cols-1 lg:grid-cols-2 gap-4"}>
        <div className="p-4 sm:p-5 rounded-2xl bg-muted/30 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-foreground">{data.breakdownTitle}</span>
            <BarChart3 className="size-4 text-muted-foreground" />
          </div>
          {data.breakdowns.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4">
              Sem registros suficientes neste período.
            </p>
          ) : (
            <div className="space-y-3">
              {data.breakdowns.map((item) => (
                <div key={item.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-foreground truncate">{item.label}</span>
                    <span className="font-mono tabular-nums text-muted-foreground shrink-0">
                      {item.count} ({item.percent}%)
                    </span>
                  </div>
                  <Progress value={Math.max(item.percent, 2)} className="h-2" />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-muted/30 space-y-3">
          <span className="text-sm font-semibold text-foreground block">
            {data.alerts.length > 0 ? "Alertas & Gargalos" : data.highlightsTitle}
          </span>
          {data.alerts.length > 0 ? (
            <div className="divide-y divide-border/50">
              {data.alerts.map((alert) => (
                <Link
                  key={alert.id}
                  to={alert.to as any}
                  className="py-3 min-h-11 flex items-center justify-between gap-3 hover:opacity-80 transition-opacity motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">{alert.title}</p>
                    <p className="text-xs text-muted-foreground truncate">{alert.subtitle}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge
                      variant={alert.severity === "danger" ? "destructive" : "secondary"}
                      className="text-xs"
                    >
                      {alert.severity === "danger" ? "Crítico" : "Atenção"}
                    </Badge>
                    <ArrowUpRight className="size-3.5 text-muted-foreground" />
                  </div>
                </Link>
              ))}
            </div>
          ) : data.highlights.length > 0 ? (
            <div className="divide-y divide-border/50">
              {data.highlights.map((h) => (
                <div key={h.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground truncate">{h.label}</p>
                    {h.subtitle && (
                      <p className="text-muted-foreground truncate">{h.subtitle}</p>
                    )}
                  </div>
                  <span className="font-mono tabular-nums font-semibold text-foreground shrink-0">
                    {h.secondaryValue || h.count}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground py-4">
              Nenhum gargalo identificado neste período.
            </p>
          )}
        </div>
      </div>

      {/* Destaques quando já exibiu alertas */}
      {data.alerts.length > 0 && data.highlights.length > 0 && (
        <div className="p-4 sm:p-5 rounded-2xl bg-muted/30 space-y-3">
          <span className="text-sm font-semibold text-foreground block">{data.highlightsTitle}</span>
          <div className="divide-y divide-border/50">
            {data.highlights.map((h) => (
              <div key={h.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-foreground truncate">{h.label}</p>
                  {h.subtitle && <p className="text-muted-foreground truncate">{h.subtitle}</p>}
                </div>
                <span className="font-mono tabular-nums font-semibold text-foreground shrink-0">
                  {h.secondaryValue || h.count}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface ContextualMetricsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  module: ContextualMetricsModule;
  projectId?: string | null;
}

export function ContextualMetricsSheet({
  open,
  onOpenChange,
  module,
  projectId,
}: ContextualMetricsSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-2xl overflow-y-auto scrollbar-waesy">
        <SheetHeader className="pb-4 border-b border-border/50">
          <SheetTitle>Métricas · {CONTEXTUAL_MODULE_LABELS[module]}</SheetTitle>
          <SheetDescription className="sr-only">
            Métricas do módulo {CONTEXTUAL_MODULE_LABELS[module]}
          </SheetDescription>
        </SheetHeader>
        <div className="pt-5">
          {open && (
            <ContextualMetricsDashboard
              module={module}
              projectId={projectId}
              compact
              showFullPageLink
            />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
