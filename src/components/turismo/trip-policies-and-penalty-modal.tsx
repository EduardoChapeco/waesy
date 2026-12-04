import { useMemo, useState } from "react";
import {
  Info,
  Clock,
  ShieldAlert,
  ShieldCheck,
  Plane,
  Hotel,
  Car,
  Compass,
  Calculator,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { formatMoney } from "@/lib/money";
import { calculateTripCancellationPenalties } from "@/lib/travel/cancellation-penalty-calculator";

export interface PolicyPenaltyTier {
  label: string;
  scope?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  penalty_type: "free" | "fixed" | "percent" | "full";
  penalty_cents?: number | null;
  penalty_pct?: number | null;
  description?: string | null;
}

export type PolicySectionCategory = "flight" | "hotel" | "transfer" | "tour" | "general";

export interface SectionPolicyPayload {
  category: PolicySectionCategory;
  title: string;
  subtitle?: string | null;
  summaryText?: string | null;
  fullText?: string | null;
  baggageRules?: string | null;
  included?: string[] | null;
  notIncluded?: string[] | null;
  whatToBring?: string[] | null;
  extraMeta?: Array<{ label: string; value: string }>;
  penaltyTiers?: PolicyPenaltyTier[] | null;
  totalPackageCents?: number;
  departureDate?: string | null;
  issuedAt?: string | null;
  cancellationDeadline?: string | null;
  agencyPenaltyPct?: number;
}

function getCategoryIcon(category: PolicySectionCategory) {
  switch (category) {
    case "flight":
      return <Plane className="size-4 text-primary shrink-0" />;
    case "hotel":
      return <Hotel className="size-4 text-primary shrink-0" />;
    case "transfer":
      return <Car className="size-4 text-primary shrink-0" />;
    case "tour":
      return <Compass className="size-4 text-primary shrink-0" />;
    default:
      return <ShieldCheck className="size-4 text-primary shrink-0" />;
  }
}

function formatTierDate(raw?: string | null): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function resolveTierStatus(tier: PolicyPenaltyTier, nowMs: number): "active" | "upcoming" | "past" {
  const startMs = tier.starts_at ? new Date(tier.starts_at).getTime() : NaN;
  const endMs = tier.ends_at ? new Date(tier.ends_at).getTime() : NaN;
  if (!Number.isNaN(startMs) && !Number.isNaN(endMs)) {
    if (nowMs >= startMs && nowMs <= endMs) return "active";
    if (nowMs < startMs) return "upcoming";
    return "past";
  }
  if (!Number.isNaN(startMs)) {
    return nowMs >= startMs ? "active" : "upcoming";
  }
  if (!Number.isNaN(endMs)) {
    return nowMs <= endMs ? "active" : "past";
  }
  return "upcoming";
}

function formatCountdown(targetIso?: string | null, nowMs?: number): string | null {
  if (!targetIso || !nowMs) return null;
  const targetMs = new Date(targetIso).getTime();
  if (Number.isNaN(targetMs)) return null;
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) return "Prazo atingido";
  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  if (days > 0) return `Faltam ${days}d ${hours}h`;
  return `Faltam ${hours}h`;
}

export function PenaltyMiniTimer({
  tiers,
  agencyPenaltyPct = 30,
  totalPackageCents = 0,
  onSimulateCancel,
}: {
  tiers?: PolicyPenaltyTier[] | null;
  agencyPenaltyPct?: number;
  totalPackageCents?: number;
  onSimulateCancel?: () => void;
}) {
  const nowMs = Date.now();
  const safeTiers = Array.isArray(tiers) ? tiers : [];
  if (safeTiers.length === 0 && agencyPenaltyPct <= 0) return null;

  return (
    <div className="p-4 rounded-xl border border-warning/40 bg-warning/5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock className="size-4 text-warning-strong shrink-0" />
          <span className="text-xs font-bold uppercase tracking-wider text-foreground">
            Cronograma de Prazos e Multas
          </span>
        </div>
        {onSimulateCancel && totalPackageCents > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onSimulateCancel}
            className="h-11 min-h-11 px-3 text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Calculator className="size-4" />
            <span>Simular Cancelamento</span>
          </Button>
        )}
      </div>

      <div className="space-y-2">
        {safeTiers.map((tier, idx) => {
          const status = resolveTierStatus(tier, nowMs);
          const countdown = formatCountdown(tier.starts_at || tier.ends_at, nowMs);
          const penaltyValueLabel =
            tier.penalty_type === "free"
              ? "Sem multa (Gratuito)"
              : tier.penalty_type === "full"
                ? "100% (Valor integral)"
                : tier.penalty_cents
                  ? formatMoney(tier.penalty_cents)
                  : `${tier.penalty_pct || 0}%`;

          return (
            <div
              key={idx}
              className="p-3 rounded-lg border border-border/70 bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-foreground">{tier.label}</span>
                  <Badge
                    variant={status === "active" ? "destructive" : "secondary"}
                    className="text-2xs"
                  >
                    {status === "active" ? "Vigente Agora" : status === "upcoming" ? "Próximo Prazo" : "Encerrado"}
                  </Badge>
                  {countdown && status === "upcoming" && (
                    <Badge variant="outline" className="text-2xs font-mono">
                      {countdown}
                    </Badge>
                  )}
                </div>
                {(tier.starts_at || tier.ends_at) && (
                  <p className="text-muted-foreground font-mono">
                    {tier.starts_at ? `A partir de ${formatTierDate(tier.starts_at)}` : ""}
                    {tier.starts_at && tier.ends_at ? " · " : ""}
                    {tier.ends_at ? `Até ${formatTierDate(tier.ends_at)}` : ""}
                  </p>
                )}
                {tier.description && (
                  <p className="text-muted-foreground whitespace-pre-line">{tier.description}</p>
                )}
              </div>
              <span className="font-mono font-bold text-foreground shrink-0">{penaltyValueLabel}</span>
            </div>
          );
        })}

        {agencyPenaltyPct > 0 && (
          <div className="p-3 rounded-lg border border-border/70 bg-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="space-y-1">
              <span className="font-bold text-foreground block">
                Multa Contratual da Agência ({agencyPenaltyPct}% Prestação de Serviço)
              </span>
              <span className="text-muted-foreground">
                Aplicável em desistência após a emissão, somada às penalidades das operadoras/fornecedores.
              </span>
            </div>
            <span className="font-mono font-bold text-foreground shrink-0">
              {totalPackageCents > 0
                ? `${agencyPenaltyPct}% (${formatMoney(Math.round((totalPackageCents * agencyPenaltyPct) / 100))})`
                : `${agencyPenaltyPct}% do pacote`}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export function TripPoliciesAndPenaltyModal({
  open,
  onOpenChange,
  policy,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  policy: SectionPolicyPayload | null;
}) {
  const [showSimulator, setShowSimulator] = useState(false);

  const simulationResult = useMemo(() => {
    if (!policy || !policy.totalPackageCents || policy.totalPackageCents <= 0) return null;
    const nowIso = new Date().toISOString();
    const issuedIso = policy.issuedAt || nowIso;
    const depDate =
      policy.departureDate && /^\d{4}-\d{2}-\d{2}/.test(policy.departureDate)
        ? policy.departureDate.slice(0, 10)
        : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const tiers = policy.penaltyTiers || [];
    const nowMs = Date.now();
    const activeTier = tiers.find((t) => resolveTierStatus(t, nowMs) === "active");
    const fixedPenaltyFromTier =
      activeTier?.penalty_type === "fixed" && activeTier.penalty_cents
        ? activeTier.penalty_cents
        : 0;

    const total = policy.totalPackageCents;
    const airCents = Math.round(total * 0.4);
    const hotelCents = Math.round(total * 0.45);
    const transferCents = Math.max(0, total - airCents - hotelCents);

    return {
      calc: calculateTripCancellationPenalties({
        totalPackageCents: total,
        issuedAt: issuedIso,
        requestedAt: nowIso,
        departureDate: depDate,
        flights: {
          baseFareCents: Math.round(airCents * 0.85),
          boardingTaxesCents: Math.round(airCents * 0.15),
          isRefundableFare: false,
          airlineCancellationPenaltyCents: 0,
        },
        hotel: {
          totalHotelCents: hotelCents,
          freeCancellationUntil: policy.cancellationDeadline || null,
          penaltyIfAfterDeadlineCents: fixedPenaltyFromTier || hotelCents,
          isNonRefundableRate: activeTier?.penalty_type === "full",
        },
        transfers: {
          totalTransferCents: transferCents,
        },
        agencyServiceFeePct: policy.agencyPenaltyPct ?? 30,
        operatorRefundFeePct: 15,
      }),
      activeTier,
    };
  }, [policy]);

  if (!policy) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl rounded-xl p-6 max-h-screen overflow-y-auto space-y-5">
        <DialogHeader className="space-y-1">
          <div className="flex items-center gap-2">
            {getCategoryIcon(policy.category)}
            <DialogTitle className="text-base font-bold text-foreground">
              {policy.title}
            </DialogTitle>
          </div>
          {policy.subtitle && (
            <DialogDescription className="text-xs text-muted-foreground">
              {policy.subtitle}
            </DialogDescription>
          )}
        </DialogHeader>

        {policy.extraMeta && policy.extraMeta.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {policy.extraMeta.map((meta, idx) => (
              <div key={idx} className="p-3 rounded-lg border border-border/70 bg-muted/30 space-y-1">
                <span className="text-muted-foreground font-semibold block">{meta.label}</span>
                <span className="text-foreground font-bold break-words">{meta.value}</span>
              </div>
            ))}
          </div>
        )}

        {policy.baggageRules && (
          <div className="p-3 rounded-lg border border-border bg-card space-y-1 text-xs">
            <span className="font-bold text-foreground block">Franquia e Regras de Bagagem</span>
            <p className="text-muted-foreground whitespace-pre-line leading-relaxed">{policy.baggageRules}</p>
          </div>
        )}

        {policy.summaryText && (
          <div className="p-4 rounded-lg border border-border bg-card space-y-1 text-xs">
            <span className="font-bold text-foreground block">Resumo Tarifário e Condições</span>
            <p className="text-foreground/90 whitespace-pre-line leading-relaxed break-words">
              {policy.summaryText}
            </p>
          </div>
        )}

        {policy.fullText && policy.fullText !== policy.summaryText && (
          <div className="p-4 rounded-lg border border-border bg-muted/20 space-y-1 text-xs">
            <span className="font-bold text-foreground block">Descrição e Políticas Completas</span>
            <p className="text-muted-foreground whitespace-pre-line leading-relaxed break-words">
              {policy.fullText}
            </p>
          </div>
        )}

        {((policy.included && policy.included.length > 0) ||
          (policy.notIncluded && policy.notIncluded.length > 0) ||
          (policy.whatToBring && policy.whatToBring.length > 0)) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {policy.included && policy.included.length > 0 && (
              <div className="p-3 rounded-lg border border-border bg-card space-y-1">
                <span className="font-bold text-foreground block">O que está incluso</span>
                <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                  {policy.included.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {policy.notIncluded && policy.notIncluded.length > 0 && (
              <div className="p-3 rounded-lg border border-border bg-card space-y-1">
                <span className="font-bold text-foreground block">Não inclui</span>
                <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                  {policy.notIncluded.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {policy.whatToBring && policy.whatToBring.length > 0 && (
              <div className="p-3 rounded-lg border border-border bg-card space-y-1 sm:col-span-2">
                <span className="font-bold text-foreground block">O que levar / Recomendações</span>
                <p className="text-muted-foreground">{policy.whatToBring.join(" · ")}</p>
              </div>
            )}
          </div>
        )}

        <PenaltyMiniTimer
          tiers={policy.penaltyTiers}
          agencyPenaltyPct={policy.agencyPenaltyPct ?? 30}
          totalPackageCents={policy.totalPackageCents}
          onSimulateCancel={
            policy.totalPackageCents && policy.totalPackageCents > 0
              ? () => setShowSimulator((prev) => !prev)
              : undefined
          }
        />

        {showSimulator && simulationResult && (
          <div className="p-4 rounded-xl border border-destructive/30 bg-destructive/5 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="size-4 text-destructive shrink-0" />
                <span className="font-bold text-foreground">
                  Simulação de Cancelamento na Data de Hoje
                </span>
              </div>
              <Badge variant="outline" className="font-mono text-2xs">
                Total Pacote: {formatMoney(simulationResult.calc.totalPackageCents)}
              </Badge>
            </div>

            <div className="space-y-2 divide-y divide-border/50">
              <div className="flex items-center justify-between pt-1">
                <span className="text-muted-foreground">
                  Multa da Agência ({policy.agencyPenaltyPct ?? 30}% prestação de serviço)
                </span>
                <span className="font-mono font-bold text-foreground">
                  - {formatMoney(simulationResult.calc.agencyRetainedServiceCents)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2">
                <span className="text-muted-foreground">
                  Penalidade Aéreo {simulationResult.calc.isAnac24hFlightExemptionApplied ? "(Isento 24h ANAC)" : ""}
                </span>
                <span className="font-mono font-bold text-foreground">
                  - {formatMoney(simulationResult.calc.flightPenaltyCents)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2">
                <span className="text-muted-foreground">
                  Penalidade Hospedagem{" "}
                  {simulationResult.calc.isHotelFreeCancellationActive ? "(Dentro do prazo gratuito)" : ""}
                </span>
                <span className="font-mono font-bold text-foreground">
                  - {formatMoney(simulationResult.calc.hotelPenaltyCents)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2">
                <span className="text-muted-foreground">Penalidade Transfers & Terrestres</span>
                <span className="font-mono font-bold text-foreground">
                  - {formatMoney(simulationResult.calc.transferPenaltyCents)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2">
                <span className="text-muted-foreground">Taxa Administrativa Operadora</span>
                <span className="font-mono font-bold text-foreground">
                  - {formatMoney(simulationResult.calc.operatorAdministrativeFeeCents)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 font-bold text-sm">
                <span className="text-foreground flex items-center gap-1">
                  <CheckCircle2 className="size-4 text-primary" /> Valor Líquido Estimado de Reembolso
                </span>
                <span className="font-mono text-primary">
                  {formatMoney(simulationResult.calc.refundableToCustomerCents)}
                </span>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function SectionPolicyInfoButton({
  label = "Políticas e Tarifas",
  onClick,
}: {
  label?: string;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onClick}
      className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Info className="size-4 text-primary shrink-0" />
      <span>{label}</span>
    </Button>
  );
}
