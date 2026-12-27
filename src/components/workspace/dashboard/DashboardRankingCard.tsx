import { Building2 } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { DashboardRankingItem } from "@/services/dashboard.functions";

export interface DashboardRankingCardProps {
  title: string;
  revenueLabel?: string;
  countLabel: string;
  items: DashboardRankingItem[];
  actionLabel?: string;
  actionTo?: string;
  emptyMessage?: string;
}

export function DashboardRankingCard({
  title,
  revenueLabel = "Vendas",
  countLabel,
  items,
  actionLabel = "Gerenciar",
  actionTo = "/workspace/lojas",
  emptyMessage = "Sem dados comparativos suficientes neste período.",
}: DashboardRankingCardProps) {
  const maxRevenue = items.reduce((m, it) => (it.revenueCents > m ? it.revenueCents : m), 0);
  const maxCount = items.reduce((m, it) => (it.operationsCount > m ? it.operationsCount : m), 0);

  return (
    <div className="p-5 rounded-2xl bg-card border border-border/70 flex flex-col justify-between gap-4 min-w-0 h-full">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Building2 className="size-4 text-muted-foreground shrink-0" />
            <h2 className="text-sm font-bold text-foreground truncate">{title}</h2>
          </div>
          {actionTo && (
            <Link
              to={actionTo as any}
              className="text-xs font-semibold text-primary hover:underline shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              {actionLabel}
            </Link>
          )}
        </div>

        {items.length === 0 ? (
          <div className="py-10 px-4 rounded-xl bg-muted/40 text-center space-y-1">
            <Building2 className="size-6 text-muted-foreground/40 mx-auto" />
            <p className="text-xs text-muted-foreground">{emptyMessage}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {items.slice(0, 5).map((item, idx) => {
              const revPct = maxRevenue > 0 ? Math.max(4, Math.round((item.revenueCents / maxRevenue) * 100)) : 0;
              const cntPct = maxCount > 0 ? Math.max(4, Math.round((item.operationsCount / maxCount) * 100)) : 0;
              return (
                <div
                  key={item.id}
                  className={cn(
                    "p-3 rounded-xl bg-muted/35 space-y-2 min-w-0",
                  )}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={cn(
                        "size-6 rounded-full text-2xs font-mono font-bold flex items-center justify-center shrink-0",
                        idx < 3
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {idx + 1}
                    </span>
                    <span className="text-xs font-semibold text-foreground truncate">
                      {item.label}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-2xs">
                    <span className="w-16 shrink-0 text-muted-foreground truncate">
                      {revenueLabel}
                    </span>
                    <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${revPct}%` }}
                      />
                    </div>
                    <span className="w-24 shrink-0 text-right font-mono font-bold tabular-nums text-foreground">
                      {formatMoney(item.revenueCents)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-2xs">
                    <span className="w-16 shrink-0 text-muted-foreground truncate">
                      {countLabel}
                    </span>
                    <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary/45"
                        style={{ width: `${cntPct}%` }}
                      />
                    </div>
                    <span className="w-24 shrink-0 text-right font-mono font-semibold tabular-nums text-muted-foreground">
                      {item.operationsCount}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
