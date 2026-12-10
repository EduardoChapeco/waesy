import React from "react";
import {
  TrendingUp,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { KpiDashboardBlockData } from "@/lib/ai/visual-blocks";

export interface InlineKpiDashboardBlockProps {
  data: KpiDashboardBlockData;
  className?: string;
}

export function InlineKpiDashboardBlock({
  data,
  className,
}: InlineKpiDashboardBlockProps) {
  const kpis = Array.isArray(data?.kpis) ? data.kpis : [];
  const breakdowns = Array.isArray(data?.breakdowns) ? data.breakdowns : [];
  const alerts = Array.isArray(data?.alerts) ? data.alerts : [];

  if (kpis.length === 0 && breakdowns.length === 0 && alerts.length === 0) {
    return null;
  }

  return (
    <div className={cn("w-full space-y-3", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <TrendingUp className="size-4 text-primary shrink-0" />
          <div className="min-w-0">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground truncate">
              {data.title || "Painel de Indicadores"}
            </h4>
            {data.subtitle && (
              <p className="text-xs text-muted-foreground truncate">{data.subtitle}</p>
            )}
          </div>
        </div>
      </div>

      {alerts.length > 0 && (
        <div className="rounded-xl border border-warning/40 bg-warning/10 p-3 space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <AlertTriangle className="size-4 text-warning shrink-0" />
            <span>Observacoes operacionais</span>
          </div>
          <ul className="text-xs text-muted-foreground space-y-1 list-disc pl-4">
            {alerts.map((al, i) => (
              <li key={i}>{al}</li>
            ))}
          </ul>
        </div>
      )}

      {kpis.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {kpis.map((kpi) => {
            const isUp = kpi.trend === "up" || (typeof kpi.changePercent === "number" && kpi.changePercent > 0);
            const isDown = kpi.trend === "down" || (typeof kpi.changePercent === "number" && kpi.changePercent < 0);

            return (
              <div
                key={kpi.id || kpi.label}
                className="rounded-xl border border-border bg-card p-3 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground truncate">{kpi.label}</span>
                  {typeof kpi.changePercent === "number" && (
                    <Badge variant="outline" className="text-2xs gap-1">
                      {isUp ? (
                        <ArrowUpRight className="size-3 text-success" />
                      ) : isDown ? (
                        <ArrowDownRight className="size-3 text-destructive" />
                      ) : null}
                      <span>{Math.abs(kpi.changePercent)}%</span>
                    </Badge>
                  )}
                </div>
                <p className="text-base font-bold font-mono text-foreground truncate">
                  {kpi.value}
                </p>
                {kpi.periodLabel && (
                  <p className="text-2xs text-muted-foreground truncate">{kpi.periodLabel}</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {breakdowns.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-3 space-y-2">
          <p className="text-xs font-semibold text-foreground">Distribuicao por Categoria</p>
          <div className="space-y-2">
            {breakdowns.slice(0, 6).map((b, idx) => (
              <div key={`${b.label}-${idx}`} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-foreground truncate">{b.label}</span>
                  <span className="font-mono text-muted-foreground shrink-0">
                    {Math.max(0, Math.min(100, Math.round(b.percentage)))}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full"
                    style={{ width: `${Math.max(2, Math.min(100, b.percentage))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
