import type { LucideIcon } from "lucide-react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

export interface KpiStatusSegment {
  key: string;
  label: string;
  count: number;
  tone: "success" | "primary" | "warning" | "destructive" | "muted";
}

export interface DashboardKpiCardProps {
  label: string;
  value: string;
  icon: LucideIcon;
  deltaPct?: number | null;
  comparisonText?: string;
  footnoteLabel?: string;
  footnoteValue?: string;
  segments?: KpiStatusSegment[];
  to?: string;
  className?: string;
}

const SEGMENT_TONE_CLASS: Record<KpiStatusSegment["tone"], string> = {
  success: "bg-success",
  primary: "bg-primary",
  warning: "bg-warning",
  destructive: "bg-destructive",
  muted: "bg-muted-foreground/30",
};

export function DashboardKpiCard({
  label,
  value,
  icon: Icon,
  deltaPct,
  comparisonText,
  footnoteLabel,
  footnoteValue,
  segments,
  to,
  className,
}: DashboardKpiCardProps) {
  const totalSegments = (segments || []).reduce((acc, s) => acc + Math.max(0, s.count), 0);
  const hasDelta = typeof deltaPct === "number" && Number.isFinite(deltaPct);
  const isPositive = (deltaPct ?? 0) >= 0;

  const content = (
    <div
      className={cn(
        "p-5 rounded-2xl bg-card border border-border/70 flex flex-col justify-between gap-3 min-w-0 h-full transition-colors motion-reduce:transition-none",
        to && "hover:border-primary/40",
        className,
      )}
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
            {label}
          </span>
          <div className="size-9 rounded-xl bg-muted/60 text-muted-foreground flex items-center justify-center shrink-0">
            <Icon className="size-4" />
          </div>
        </div>

        <div className="flex flex-wrap items-baseline gap-2">
          <span className="text-2xl font-bold font-mono tabular-nums tracking-tight text-foreground">
            {value}
          </span>
          {hasDelta && (
            <span
              className={cn(
                "inline-flex items-center gap-1 text-xs font-mono font-semibold tabular-nums",
                isPositive ? "text-success-strong" : "text-destructive",
              )}
            >
              {isPositive ? (
                <TrendingUp className="size-3.5" />
              ) : (
                <TrendingDown className="size-3.5" />
              )}
              <span>{isPositive ? `+${deltaPct}%` : `${deltaPct}%`}</span>
            </span>
          )}
        </div>

        {comparisonText && (
          <p className="text-2xs text-muted-foreground font-mono tabular-nums">
            {comparisonText}
          </p>
        )}
      </div>

      <div className="space-y-2 pt-1">
        {footnoteLabel && footnoteValue && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">{footnoteLabel}</span>
            <span className="font-mono font-bold tabular-nums text-foreground">
              {footnoteValue}
            </span>
          </div>
        )}

        {segments && segments.length > 0 && (
          <div
            className="flex h-2 w-full overflow-hidden rounded-full bg-muted"
            role="img"
            aria-label={segments
              .filter((s) => s.count > 0)
              .map((s) => `${s.label}: ${s.count}`)
              .join(", ") || "Sem dados no período"}
          >
            {totalSegments > 0 &&
              segments.map((seg) => {
                if (seg.count <= 0) return null;
                const widthPct = (seg.count / totalSegments) * 100;
                return (
                  <div
                    key={seg.key}
                    title={`${seg.label}: ${seg.count}`}
                    className={cn("h-full", SEGMENT_TONE_CLASS[seg.tone])}
                    style={{ width: `${widthPct}%` }}
                  />
                );
              })}
          </div>
        )}
      </div>
    </div>
  );

  if (to) {
    return (
      <Link
        to={to as any}
        className="block h-full rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {content}
      </Link>
    );
  }

  return content;
}
