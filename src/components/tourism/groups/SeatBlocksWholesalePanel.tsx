/**
 * SeatBlocksWholesalePanel.tsx — Additive Wholesale Seat-Block & T1-T9 Calculator Panel.
 * Standardized on canonical Waesy Apple primitives: CurrencyField (cents-native BRL)
 * and NumericField (clamping on blur, no native number bugs).
 * Zero hardcoded colors, 44px minimum touch targets, focus-visible rings, 4-state matrix.
 */

import React, { useMemo, useState } from "react";
import { Plane, Calculator, ShieldCheck, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CurrencyField } from "@/components/ui/currency-field";
import { NumericField } from "@/components/ui/numeric-field";
import { Label } from "@/components/ui/label";
import { formatMoney } from "@/lib/money";
import {
  calculateWholesaleGroupPricing,
  CANONICAL_GROUP_FINANCING_CLAUSES,
  computeDelinquencyRuleDates,
} from "@/lib/tourism/wholesale-group-pricing";

export interface SeatBlocksWholesalePanelProps {
  groupTourId: string;
  departureDateIso?: string | null;
  defaultTotalSeats?: number;
  isLoading?: boolean;
  errorMessage?: string | null;
  onSaveModel?: (payload: {
    groupTourId: string;
    airfareCents: number;
    boardingTaxCents: number;
    hotelPerNightCents: number;
    nights: number;
    transferCents: number;
    toursCents: number;
    insuranceCents: number;
    markupBps: number;
    delinquencyReserveBps: number;
    flexibleTravelAddonBps: number;
    downPaymentBps: number;
    maxInstallments: number;
    totalSeats: number;
  }) => Promise<void> | void;
}

export function SeatBlocksWholesalePanel({
  groupTourId,
  departureDateIso,
  defaultTotalSeats = 20,
  isLoading = false,
  errorMessage = null,
  onSaveModel,
}: SeatBlocksWholesalePanelProps) {
  const [airfareCents, setAirfareCents] = useState(120000);
  const [taxCents, setTaxCents] = useState(10000);
  const [hotelPerNightCents, setHotelPerNightCents] = useState(20000);
  const [nights, setNights] = useState(4);
  const [transferCents, setTransferCents] = useState(15000);
  const [toursCents, setToursCents] = useState(25000);
  const [insuranceCents, setInsuranceCents] = useState(10000);
  const [markupPct, setMarkupPct] = useState(25);
  const [reservePct, setReservePct] = useState(15);
  const [flexiblePct, setFlexiblePct] = useState(15);
  const [downPct, setDownPct] = useState(15);
  const [maxInstallments, setMaxInstallments] = useState(8);
  const [totalSeats, setTotalSeats] = useState(Math.max(1, defaultTotalSeats));
  const [saving, setSaving] = useState(false);

  const calc = useMemo(
    () =>
      calculateWholesaleGroupPricing({
        airfareCents,
        boardingTaxCents: taxCents,
        hotelPerNightCents,
        nights,
        transferCents,
        toursCents,
        insuranceCents,
        markupBps: Math.round(markupPct * 100),
        delinquencyReserveBps: Math.round(reservePct * 100),
        flexibleTravelAddonBps: Math.round(flexiblePct * 100),
        downPaymentBps: Math.round(downPct * 100),
        maxInstallments,
        totalSeats,
      }),
    [
      airfareCents,
      taxCents,
      hotelPerNightCents,
      nights,
      transferCents,
      toursCents,
      insuranceCents,
      markupPct,
      reservePct,
      flexiblePct,
      downPct,
      maxInstallments,
      totalSeats,
    ],
  );

  const ruleDates = useMemo(() => {
    if (!departureDateIso) return null;
    try {
      return computeDelinquencyRuleDates(departureDateIso);
    } catch {
      return null;
    }
  }, [departureDateIso]);

  if (isLoading) {
    return (
      <div className="space-y-4 rounded-xl border border-border bg-card p-4" aria-busy="true">
        <div className="h-6 w-48 animate-pulse rounded bg-muted motion-reduce:animate-none" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-11 animate-pulse rounded bg-muted motion-reduce:animate-none" />
          ))}
        </div>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div
        role="alert"
        className="flex items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
      >
        <AlertTriangle className="size-5 shrink-0" aria-hidden="true" />
        <span>{errorMessage}</span>
      </div>
    );
  }

  const handleSave = async () => {
    if (!onSaveModel) return;
    setSaving(true);
    try {
      await onSaveModel({
        groupTourId,
        airfareCents,
        boardingTaxCents: taxCents,
        hotelPerNightCents,
        nights,
        transferCents,
        toursCents,
        insuranceCents,
        markupBps: Math.round(markupPct * 100),
        delinquencyReserveBps: Math.round(reservePct * 100),
        flexibleTravelAddonBps: Math.round(flexiblePct * 100),
        downPaymentBps: Math.round(downPct * 100),
        maxInstallments,
        totalSeats,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-6 rounded-xl border border-border bg-card p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Plane className="size-5 text-primary" aria-hidden="true" />
          <h2 className="text-base font-semibold text-foreground">
            Bloqueios e Precificação Wholesale
          </h2>
        </div>
        {onSaveModel ? (
          <Button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="h-11 min-h-11 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Calculator className="mr-2 size-4" aria-hidden="true" />
            {saving ? "Salvando..." : "Salvar Modelo"}
          </Button>
        ) : null}
      </header>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { id: "airfare", label: "Passagem", val: airfareCents, set: setAirfareCents },
          { id: "tax", label: "Taxa Embarque", val: taxCents, set: setTaxCents },
          { id: "hotel", label: "Hotel / Diária", val: hotelPerNightCents, set: setHotelPerNightCents },
          { id: "transfer", label: "Transfer", val: transferCents, set: setTransferCents },
          { id: "tours", label: "Passeios", val: toursCents, set: setToursCents },
          { id: "insurance", label: "Seguro", val: insuranceCents, set: setInsuranceCents },
        ].map((field) => (
          <div key={field.id} className="space-y-2">
            <Label htmlFor={`ws-${field.id}`} className="text-xs font-medium text-muted-foreground">
              {field.label}
            </Label>
            <CurrencyField
              id={`ws-${field.id}`}
              value={field.val}
              onChange={(cents) => field.set(cents ?? 0)}
              className="h-11 min-h-11 focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        ))}

        {[
          { id: "nights", label: "Diárias", val: nights, set: setNights, min: 0, max: 120, dec: false },
          { id: "seats", label: "Assentos Bloqueados", val: totalSeats, set: setTotalSeats, min: 1, max: 1000, dec: false },
          { id: "markup", label: "Markup", val: markupPct, set: setMarkupPct, min: 0, max: 500, dec: true, suffix: "%" },
          { id: "reserve", label: "Reserva Inadimplência", val: reservePct, set: setReservePct, min: 0, max: 100, dec: true, suffix: "%" },
          { id: "flex", label: "Viagem Flexível", val: flexiblePct, set: setFlexiblePct, min: 0, max: 100, dec: true, suffix: "%" },
          { id: "down", label: "Entrada", val: downPct, set: setDownPct, min: 0, max: 100, dec: true, suffix: "%" },
          { id: "inst", label: "Parcelas Máx.", val: maxInstallments, set: setMaxInstallments, min: 1, max: 24, dec: false },
        ].map((field) => (
          <div key={field.id} className="space-y-2">
            <Label htmlFor={`ws-${field.id}`} className="text-xs font-medium text-muted-foreground">
              {field.label}
            </Label>
            <NumericField
              id={`ws-${field.id}`}
              value={field.val}
              onChange={field.set}
              min={field.min}
              max={field.max}
              allowDecimal={field.dec}
              suffix={field.suffix}
              className="h-11 min-h-11 focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Custo Unitário</p>
          <p className="text-lg font-semibold text-foreground">{formatMoney(calc.unitCostCents)}</p>
        </div>
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Preço Final (com Reserva)</p>
          <p className="text-lg font-semibold text-primary">{formatMoney(calc.finalPriceCents)}</p>
        </div>
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Entrada + Parcelas</p>
          <p className="text-sm font-medium text-foreground">
            {formatMoney(calc.downPaymentCents)} + {calc.maxInstallments}x de{" "}
            {formatMoney(calc.installmentAmountCents)}
          </p>
        </div>
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Ponto de Equilíbrio</p>
          <p className="text-lg font-semibold text-foreground">{calc.breakEvenSeats} assentos</p>
        </div>
      </div>

      {ruleDates ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-muted p-3 text-xs text-foreground">
          <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span>
            Régua automática: <strong>D-70</strong> em {ruleDates.d70WarningDate} ·{" "}
            <strong>D-65 (Cláusula T2)</strong> em {ruleDates.d65BreachDate} ·{" "}
            {CANONICAL_GROUP_FINANCING_CLAUSES.length} cláusulas T1–T9 vinculadas.
          </span>
        </div>
      ) : null}
    </section>
  );
}
