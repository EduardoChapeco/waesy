import { Award, CheckCircle2, AlertTriangle, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RankedFlightOption, FlightScoreInput } from "@/lib/tourism/flight-scorer";

export type FlightScoreTier = RankedFlightOption["tier"];

export interface FlightScoreBadgeProps<T extends FlightScoreInput = FlightScoreInput> {
  ranked?: Pick<RankedFlightOption<T>, "score" | "tier" | "warnings" | "highlights" | "recommended">;
  score?: number;
  tier?: FlightScoreTier;
  warnings?: string[];
  highlights?: string[];
  recommended?: boolean;
  showTierLabel?: boolean;
  className?: string;
}

const TIER_META: Record<
  FlightScoreTier,
  {
    label: string;
    className: string;
    Icon: typeof Award;
  }
> = {
  excellent: {
    label: "Excelente",
    className: "bg-success/10 text-success border-success/30",
    Icon: Award,
  },
  good: {
    label: "Bom",
    className: "bg-info/10 text-info border-info/30",
    Icon: CheckCircle2,
  },
  caution: {
    label: "Atenção",
    className: "bg-warning/10 text-warning-strong border-warning/30",
    Icon: AlertTriangle,
  },
  risk: {
    label: "Risco",
    className: "bg-destructive/10 text-destructive border-destructive/30",
    Icon: ShieldAlert,
  },
};

function resolveFallbackTier(score: number): FlightScoreTier {
  if (score >= 82) return "excellent";
  if (score >= 65) return "good";
  if (score >= 45) return "caution";
  return "risk";
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function FlightScoreBadge<T extends FlightScoreInput = FlightScoreInput>({
  ranked,
  score: scoreProp,
  tier: tierProp,
  warnings: warningsProp,
  highlights: highlightsProp,
  recommended: recommendedProp,
  showTierLabel = true,
  className,
}: FlightScoreBadgeProps<T>) {
  const score = clampScore(ranked?.score ?? scoreProp ?? 0);
  const tier = ranked?.tier ?? tierProp ?? resolveFallbackTier(score);
  const warnings = ranked?.warnings ?? warningsProp ?? [];
  const highlights = ranked?.highlights ?? highlightsProp ?? [];
  const recommended = Boolean(ranked?.recommended ?? recommendedProp);
  const meta = TIER_META[tier];
  const Icon = meta.Icon;

  const summaryParts: string[] = [
    `Pontuação do voo: ${score} de 100 (${meta.label})`,
  ];
  if (recommended) {
    summaryParts.push("Opção recomendada");
  }
  if (highlights.length > 0) {
    summaryParts.push(`Destaques: ${highlights.join("; ")}`);
  }
  if (warnings.length > 0) {
    summaryParts.push(`Alertas: ${warnings.join("; ")}`);
  }
  const summaryText = summaryParts.join(". ");

  return (
    <span
      role="status"
      aria-label={summaryText}
      title={summaryText}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold tabular-nums whitespace-nowrap",
        meta.className,
        className,
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      <span>{score}/100</span>
      {showTierLabel && <span className="font-medium">{meta.label}</span>}
    </span>
  );
}
