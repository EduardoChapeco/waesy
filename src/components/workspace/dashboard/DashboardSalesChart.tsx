import { useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { DashboardSalesSeriesPoint } from "@/services/dashboard.functions";

type MetricTabId = "count" | "revenue" | "net" | "ticket" | "cancelled";

export interface DashboardSalesChartProps {
  series: DashboardSalesSeriesPoint[];
  title?: string;
  subtitle?: string;
  volumeLabel?: string;
  revenueLabel?: string;
  netLabel?: string;
  isLoading?: boolean;
}

export function DashboardSalesChart({
  series,
  title = "Evolução diária",
  subtitle,
  volumeLabel = "Volume",
  revenueLabel = "Faturamento",
  netLabel = "Receita Líquida",
  isLoading = false,
}: DashboardSalesChartProps) {
  const [activeTab, setActiveTab] = useState<MetricTabId>("revenue");

  const tabs: Array<{ id: MetricTabId; label: string }> = [
    { id: "revenue", label: revenueLabel },
    { id: "count", label: volumeLabel },
    { id: "net", label: netLabel },
    { id: "ticket", label: "Ticket Médio" },
    { id: "cancelled", label: "Cancelados" },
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

  const formatAxisTick = (val: number) => {
    if (!isCurrency) return String(val);
    const reais = val / 100;
    if (reais >= 1000) return `${(reais / 1000).toFixed(reais >= 10000 ? 0 : 1)}k`;
    return String(Math.round(reais));
  };

  const strokeColor =
    activeTab === "cancelled" ? "var(--destructive)" : "var(--primary)";
  const fillColor = strokeColor;

  return (
    <div className="p-5 rounded-2xl bg-card border border-border/70 flex flex-col justify-between gap-4 min-w-0 h-full">
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <BarChart3 className="size-4 text-muted-foreground shrink-0" />
              <h2 className="text-sm font-bold text-foreground">{title}</h2>
            </div>
            {subtitle && (
              <p className="text-xs text-muted-foreground">{subtitle}</p>
            )}
          </div>
          <span className="text-xs font-mono tabular-nums font-semibold text-muted-foreground">
            {activeTab === "ticket"
              ? `Pico: ${formatVal(maxValue)}`
              : `Total: ${formatVal(totalValue)}`}
          </span>
        </div>

        {/* Abas segmentadas de série temporal */}
        <div
          role="tablist"
          aria-label="Métricas de evolução"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-muted/50"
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
                  "h-11 sm:h-9 min-h-11 sm:min-h-0 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {isLoading ? (
        <div className="h-60 flex items-end gap-2 pt-4">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div
              key={idx}
              className="flex-1 h-28 rounded-md bg-muted animate-pulse motion-reduce:animate-none"
            />
          ))}
        </div>
      ) : points.length === 0 || maxValue === 0 ? (
        <div className="h-60 rounded-xl bg-muted/40 flex flex-col items-center justify-center gap-1 text-center px-4">
          <BarChart3 className="size-6 text-muted-foreground/40" />
          <p className="text-xs font-semibold text-muted-foreground">
            Sem movimentação registrada neste período
          </p>
          <p className="text-xs text-muted-foreground">
            A curva será preenchida automaticamente conforme novas operações forem registradas.
          </p>
        </div>
      ) : (
        <div className="h-60 w-full min-w-0 pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="var(--border)"
              />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                minTickGap={24}
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                width={44}
                tickFormatter={formatAxisTick}
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const val = Number(payload[0]?.value ?? 0);
                  return (
                    <div className="px-3 py-2 rounded-xl bg-popover border border-border text-xs space-y-1">
                      <span className="font-mono text-muted-foreground block">{label}</span>
                      <span className="font-mono font-bold tabular-nums text-foreground block">
                        {formatVal(val)}
                      </span>
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="value"
                stroke={strokeColor}
                strokeWidth={2}
                fill={fillColor}
                fillOpacity={0.16}
                activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--background)" }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
