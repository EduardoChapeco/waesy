import { useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { DashboardSalesSeriesPoint } from "@/services/dashboard.functions";

type MetricTabId = "revenue" | "net" | "count" | "ticket" | "cancelled";

export interface DashboardSalesChartProps {
  series: DashboardSalesSeriesPoint[];
  title?: string;
  volumeLabel?: string;
  revenueLabel?: string;
  netLabel?: string;
  isLoading?: boolean;
}

export function DashboardSalesChart({
  series,
  title = "Evolução de Vendas",
  volumeLabel = "Volume",
  revenueLabel = "Faturamento",
  netLabel = "Receita Líquida",
  isLoading = false,
}: DashboardSalesChartProps) {
  const [activeTab, setActiveTab] = useState<MetricTabId>("revenue");

  const tabs: Array<{ id: MetricTabId; label: string }> = [
    { id: "revenue", label: revenueLabel },
    { id: "net", label: netLabel },
    { id: "count", label: volumeLabel },
    { id: "ticket", label: "Ticket Médio" },
    { id: "cancelled", label: "Cancelamentos" },
  ];

  const { points, maxValue, totalValue } = useMemo(() => {
    const mapped = (series || []).map((pt) => {
      let value = 0;
      if (activeTab === "revenue") value = pt.revenueCents;
      else if (activeTab === "net") value = pt.netRevenueCents;
      else if (activeTab === "count") value = pt.count;
      else if (activeTab === "ticket") value = pt.averageTicketCents;
      else value = pt.cancelledCount;
      return { ...pt, value };
    });

    const max = mapped.reduce((m, p) => (p.value > m ? p.value : m), 0);
    const total = mapped.reduce((sum, p) => sum + p.value, 0);
    return { points: mapped, maxValue: max, totalValue: total };
  }, [series, activeTab]);

  const isCurrency = activeTab === "revenue" || activeTab === "net" || activeTab === "ticket";

  const formatVal = (val: number) => {
    if (isCurrency) return formatMoney(val);
    return String(val);
  };

  return (
    <div className="p-5 rounded-2xl bg-card flex flex-col justify-between gap-4 min-w-0 h-full">
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="size-4 text-muted-foreground shrink-0" />
            <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          </div>
          <span className="text-xs font-mono tabular-nums font-semibold text-muted-foreground">
            {activeTab === "ticket"
              ? `Pico: ${formatVal(maxValue)}`
              : `Total: ${formatVal(totalValue)}`}
          </span>
        </div>

        {/* Abas semânticas de série temporal */}
        <div
          role="tablist"
          aria-label="Métricas de evolução"
          className="flex flex-wrap items-center gap-1 pb-1"
        >
          {tabs.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "h-11 sm:h-9 min-h-11 sm:min-h-0 px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected
                    ? "bg-muted text-foreground font-semibold"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {isLoading ? (
        <div className="h-44 flex items-end gap-2 pt-4">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div key={idx} className="flex-1 h-24 rounded-md bg-muted animate-pulse motion-reduce:animate-none" />
          ))}
        </div>
      ) : points.length === 0 || maxValue === 0 ? (
        <div className="h-44 rounded-xl bg-muted/40 flex flex-col items-center justify-center gap-1 text-center px-4">
          <BarChart3 className="size-6 text-muted-foreground/40" />
          <p className="text-xs font-semibold text-muted-foreground">
            Sem movimentação registrada neste período
          </p>
          <p className="text-xs text-muted-foreground">
            As barras serão preenchidas automaticamente conforme novas operações forem registradas.
          </p>
        </div>
      ) : (
        <div className="space-y-2 pt-2">
          <div className="h-44 flex items-end gap-1 sm:gap-2">
            {points.map((pt) => {
              const barHeight =
                maxValue > 0
                  ? Math.max(pt.value > 0 ? 10 : 3, Math.round((pt.value / maxValue) * 100))
                  : 3;
              const yOffset = 100 - barHeight;
              return (
                <div
                  key={pt.bucket}
                  className="group relative flex-1 h-full flex flex-col justify-end items-center min-w-0"
                >
                  <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity motion-reduce:transition-none absolute -top-9 z-10 px-2 py-1 rounded-md bg-popover border border-border text-xs font-mono tabular-nums text-foreground whitespace-nowrap">
                    {pt.label}: {formatVal(pt.value)}
                  </div>
                  <svg
                    viewBox="0 0 24 100"
                    preserveAspectRatio="none"
                    className="w-full h-full overflow-visible"
                    aria-label={`${pt.label}: ${formatVal(pt.value)}`}
                  >
                    <rect
                      x="2"
                      y={yOffset}
                      width="20"
                      height={barHeight}
                      rx="4"
                      className={cn(
                        "transition-colors motion-reduce:transition-none",
                        pt.value === 0
                          ? "fill-muted"
                          : activeTab === "cancelled"
                            ? "fill-destructive/80 group-hover:fill-destructive"
                            : "fill-primary/80 group-hover:fill-primary",
                      )}
                    />
                  </svg>
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between text-xs font-mono tabular-nums text-muted-foreground pt-1 border-t border-border/40">
            <span>{points[0]?.label}</span>
            {points.length > 2 && <span>{points[Math.floor(points.length / 2)]?.label}</span>}
            <span>{points[points.length - 1]?.label}</span>
          </div>
        </div>
      )}
    </div>
  );
}
