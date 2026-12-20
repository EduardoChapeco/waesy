import React, { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Building2,
  ChevronDown,
  ChevronUp,
  Compass,
  MapPin,
  Package,
  RefreshCw,
  Swords,
  AlertCircle,
  CheckCircle2,
  ArrowUpRight,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { CompanyAiContextSummaryDTO } from "@/lib/ai/niche-strategic-scopes";

interface CompanyAiContextBarProps {
  summary: CompanyAiContextSummaryDTO | null;
  isLoading?: boolean;
  onRefresh?: () => void;
}

export function CompanyAiContextBar({
  summary,
  isLoading = false,
  onRefresh,
}: CompanyAiContextBarProps) {
  const [expanded, setExpanded] = useState(false);

  if (isLoading) {
    return (
      <div className="rounded-xl border border-border/60 bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-5 w-28" />
          </div>
          <Skeleton className="h-9 w-32" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
    );
  }

  if (!summary) {
    return null;
  }

  const totalCompetitors =
    summary.monitoredCompetitorsCount + summary.regionalCompetitorsCount;
  const readinessTone =
    summary.readinessScore >= 75
      ? "text-emerald-700 dark:text-emerald-400"
      : summary.readinessScore >= 45
        ? "text-warning-strong"
        : "text-destructive";

  return (
    <section
      aria-label="Contexto empresarial usado pela IA"
      className="rounded-xl border border-border/60 bg-card p-4 sm:p-5 space-y-4"
    >
      {/* Cabeçalho compacto de leitura */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <Building2 className="size-4 text-primary shrink-0" />
          <span className="text-sm font-semibold text-foreground break-words">
            {summary.companyName || "Empresa sem nome"}
          </span>
          <Badge variant="secondary" className="text-xs font-medium">
            {summary.nicheLabel}
          </Badge>
          <span className={`text-xs font-mono font-semibold tabular-nums ${readinessTone}`}>
            Contexto {summary.readinessScore}%
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onRefresh && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onRefresh}
              className="min-h-11 h-11 px-3 text-xs gap-2"
            >
              <RefreshCw className="size-3.5" />
              Atualizar fontes
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="min-h-11 h-11 px-3 text-xs gap-2"
          >
            {expanded ? (
              <>
                <ChevronUp className="size-3.5" />
                Ocultar fontes
              </>
            ) : (
              <>
                <ChevronDown className="size-3.5" />
                Ver fontes da IA
              </>
            )}
          </Button>
        </div>
      </div>

      {/* 4 Sinais Ativos em linhas limpas sem borda aninhada */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-border/40">
        <div className="flex items-start gap-3 min-w-0">
          <MapPin className="size-4 text-muted-foreground mt-1 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-medium text-foreground break-words">
              {summary.locationLabel}
            </p>
            <p className="text-xs text-muted-foreground">
              {summary.ibgePopulationFormatted
                ? `IBGE: ${summary.ibgePopulationFormatted} hab.`
                : summary.hasAddress
                  ? "Endereço cadastrado"
                  : "Sem endereço completo"}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 min-w-0">
          <Package className="size-4 text-muted-foreground mt-1 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-medium text-foreground tabular-nums">
              {summary.offeringsCount} oferta(s) no catálogo
            </p>
            <p className="text-xs text-muted-foreground break-words">
              {summary.offeringsPreview.length > 0
                ? summary.offeringsPreview
                    .slice(0, 2)
                    .map((o) => o.title)
                    .join(", ")
                : "Nenhum item cadastrado"}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 min-w-0">
          <Swords className="size-4 text-muted-foreground mt-1 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-medium text-foreground tabular-nums">
              {totalCompetitors} concorrente(s) mapeado(s)
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {summary.monitoredCompetitorsCount} no Radar, {summary.regionalCompetitorsCount} na região
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 min-w-0">
          <Compass className="size-4 text-muted-foreground mt-1 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-medium text-foreground">
              Memória estratégica
            </p>
            <p className="text-xs text-muted-foreground">
              {[
                summary.hasBrandDna ? "Perfil da Marca" : null,
                summary.hasBriefing ? "Briefing" : null,
                summary.hasBmc ? "Plano de Negócio" : null,
                summary.hasViabilityStudy ? "Viabilidade" : null,
              ]
                .filter(Boolean)
                .join(", ") || "Apenas cadastro base"}
            </p>
          </div>
        </div>
      </div>

      {/* Detalhamento expansível */}
      {expanded && (
        <div className="pt-3 border-t border-border/40 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Sinais lidos automaticamente pela IA
            </h3>
            <ul className="space-y-2 text-xs text-foreground">
              {summary.activeSignals.map((sig, i) => (
                <li key={i} className="flex items-start gap-2">
                  <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-1" />
                  <span className="break-words">{sig}</span>
                </li>
              ))}
            </ul>

            {summary.competitorsPreview.length > 0 && (
              <div className="pt-2">
                <p className="text-xs font-medium text-muted-foreground mb-2">
                  Concorrentes incluídos no escopo do nicho:
                </p>
                <div className="flex flex-wrap gap-2">
                  {summary.competitorsPreview.map((comp, idx) => (
                    <Badge key={idx} variant="outline" className="text-xs font-normal">
                      {comp.name}
                      {comp.city ? ` (${comp.city})` : ""}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Lacunas que enriquecem a próxima geração
            </h3>
            {summary.missingGaps.length === 0 ? (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                Todas as fontes principais da empresa, região, catálogo e concorrência estão ativas.
              </p>
            ) : (
              <div className="divide-y divide-border/40">
                {summary.missingGaps.map((gap) => (
                  <div
                    key={gap.key}
                    className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <AlertCircle className="size-3.5 text-warning-strong shrink-0 mt-1" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-foreground">{gap.label}</p>
                        <p className="text-xs text-muted-foreground break-words">
                          {gap.description}
                        </p>
                      </div>
                    </div>
                    <Button
                      asChild
                      variant="ghost"
                      size="sm"
                      className="min-h-11 h-11 px-3 text-xs shrink-0 gap-1"
                    >
                      <Link to={gap.actionRoute as any}>
                        {gap.actionLabel}
                        <ArrowUpRight className="size-3" />
                      </Link>
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
