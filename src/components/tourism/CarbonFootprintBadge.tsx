import { Leaf } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CarbonTripSummary } from "@/lib/tourism/esg-carbon-calculator";

export interface CarbonFootprintBadgeProps {
  co2Kg: number;
  equivalentTreesPerYear?: CarbonTripSummary["equivalentTreesPerYear"] | null;
  className?: string;
}

function formatNumberPtBr(value: number, maxFractionDigits: number): string {
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFractionDigits,
  }).format(value);
}

export function CarbonFootprintBadge({
  co2Kg,
  equivalentTreesPerYear,
  className,
}: CarbonFootprintBadgeProps) {
  const safeCo2 = Number.isFinite(co2Kg) && co2Kg > 0 ? co2Kg : 0;
  const formattedCo2 = formatNumberPtBr(safeCo2, safeCo2 >= 100 ? 0 : 1);
  const hasTrees =
    typeof equivalentTreesPerYear === "number" &&
    Number.isFinite(equivalentTreesPerYear) &&
    equivalentTreesPerYear > 0;
  const formattedTrees = hasTrees
    ? formatNumberPtBr(equivalentTreesPerYear, 1)
    : null;

  const isLowEmission = safeCo2 > 0 && safeCo2 <= 250;
  const toneClass = isLowEmission
    ? "bg-success/10 text-success border-success/30"
    : "bg-muted text-muted-foreground border-border";

  const ariaSummary = hasTrees
    ? `Pegada estimada: ${formattedCo2} kg de CO2, equivalente a ${formattedTrees} árvores por ano`
    : `Pegada estimada: ${formattedCo2} kg de CO2`;

  return (
    <span
      role="status"
      aria-label={ariaSummary}
      title={ariaSummary}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium tabular-nums whitespace-nowrap",
        toneClass,
        className,
      )}
    >
      <Leaf className="size-4 shrink-0" aria-hidden="true" />
      <span>{formattedCo2} kg CO2</span>
      {formattedTrees && (
        <span className="text-muted-foreground">
          {formattedTrees} árv./ano
        </span>
      )}
    </span>
  );
}
