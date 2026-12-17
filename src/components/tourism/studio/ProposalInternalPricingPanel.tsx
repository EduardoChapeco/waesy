import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CurrencyField } from "@/components/ui/currency-field";
import { NumericField } from "@/components/ui/numeric-field";
import { formatMoney } from "@/lib/money";
import {
  calculateInternalProposalPricing,
  convertInternalPricingMode,
  DEFAULT_TRAVEL_COMMERCIAL_POLICY,
  type OverDilutionTarget,
  type ProposalInternalPricingBreakdown,
  type TravelCommercialPolicyConfig,
  type TravelDiscountEntry,
  type TravelDiscountFundingSource,
  type TravelFarePricingMode,
  type TravelPricingSource,
} from "@/lib/travel-pricing";
import { cn } from "@/lib/utils";

export interface ProposalInternalPricingPanelProps {
  value: ProposalInternalPricingBreakdown;
  onChange: (next: ProposalInternalPricingBreakdown) => void;
  commercialPolicy?: TravelCommercialPolicyConfig | null;
  isManagerOrOwner?: boolean;
  hideAgencyNetFromSeller?: boolean;
  estimatedAgentCommissionCents?: number;
  onResetToItemsTotal?: () => void;
}

const FUNDING_SOURCE_LABELS: Record<TravelDiscountFundingSource, string> = {
  supplier_funded: "Operadora / Campanha (0% impacto na agência)",
  supplier_pix: "PIX Subsidiado pela Operadora (0% impacto na agência)",
  agency_funded: "Desconto Comercial da Agência (abate margem agência)",
  agent_funded: "Repasse do Consultor (abate comissão vendedor)",
  shared_split: "Compartilhado 50/50 (Agência + Consultor)",
};

const PRICING_SOURCE_LABELS: Record<TravelPricingSource, string> = {
  api_gross: "API com Comissão Inclusa (Gross)",
  api_net: "API Tarifa Líquida (Net)",
  manual_gross: "Manual com Comissão Inclusa (Gross)",
  manual_net: "Manual Tarifa Líquida (Net)",
  captured_gross: "Capturada / OCR (Gross)",
};

const FARE_MODE_LABELS: Record<TravelFarePricingMode, string> = {
  net: "Tarifa Net (Líquida s/ Taxas) + Markup",
  gross: "Tarifa Gross (Comissão Inclusa)",
  gross_plus_over: "Tarifa Gross + Over / Taxa RAV",
};

const OVER_DILUTION_LABELS: Record<OverDilutionTarget, string> = {
  proportional: "Diluir proporcionalmente em todos os itens",
  flights: "Diluir no Aéreo",
  hotels: "Diluir na Hospedagem",
  ground: "Diluir em Traslados / Passeios",
  package_total: "Embutir apenas no Total Final (ocultar itens)",
};

export function ProposalInternalPricingPanel({
  value,
  onChange,
  commercialPolicy,
  isManagerOrOwner = false,
  hideAgencyNetFromSeller = false,
  estimatedAgentCommissionCents,
  onResetToItemsTotal,
}: ProposalInternalPricingPanelProps) {
  const [newDiscountLabel, setNewDiscountLabel] = useState("Desconto Comercial");
  const [newDiscountSource, setNewDiscountSource] =
    useState<TravelDiscountFundingSource>("agency_funded");
  const [newDiscountType, setNewDiscountType] = useState<"fixed_cents" | "percent">("fixed_cents");
  const [newDiscountValue, setNewDiscountValue] = useState<string>("0");
  const [newDiscountReason, setNewDiscountReason] = useState<string>("");

  const policy = useMemo(
    () => ({ ...DEFAULT_TRAVEL_COMMERCIAL_POLICY, ...(commercialPolicy || {}) }),
    [commercialPolicy],
  );

  const actorRole = isManagerOrOwner ? "manager" : "consultant";

  const recompute = (patch: Partial<{
    pricingSource: TravelPricingSource;
    farePricingMode: TravelFarePricingMode;
    operatorTablePriceCents: number;
    supplierNetCents: number;
    taxesAndFeesCents: number;
    embeddedCommissionPct: number;
    agencyMarkupOverPct: number;
    agencyServiceFeeCents: number;
    overDilutionTarget: OverDilutionTarget;
    showItemizedPricesToClient: boolean;
    discounts: TravelDiscountEntry[];
    approvedByManagerId: string | null;
    approvedByManagerName: string | null;
    approvedAt: string | null;
  }>) => {
    const next = calculateInternalProposalPricing({
      pricingSource: patch.pricingSource ?? value.pricing_source,
      farePricingMode: patch.farePricingMode ?? value.fare_pricing_mode,
      operatorTablePriceCents: patch.operatorTablePriceCents ?? value.operator_table_price_cents,
      supplierNetCents: patch.supplierNetCents ?? value.supplier_net_cents,
      taxesAndFeesCents: patch.taxesAndFeesCents ?? value.taxes_and_fees_cents,
      embeddedCommissionPct: patch.embeddedCommissionPct ?? value.embedded_commission_pct,
      agencyMarkupOverPct: patch.agencyMarkupOverPct ?? value.agency_markup_over_pct,
      agencyServiceFeeCents: patch.agencyServiceFeeCents ?? value.agency_service_fee_cents,
      overDilutionTarget: patch.overDilutionTarget ?? value.over_dilution_target ?? "proportional",
      showItemizedPricesToClient:
        patch.showItemizedPricesToClient ?? value.show_itemized_prices_to_client ?? false,
      discounts: patch.discounts ?? value.discounts,
      policy,
      actorRole,
      approvedByManagerId:
        patch.approvedByManagerId !== undefined
          ? patch.approvedByManagerId
          : value.approved_by_manager_id,
      approvedByManagerName:
        patch.approvedByManagerName !== undefined
          ? patch.approvedByManagerName
          : value.approved_by_manager_name,
      approvedAt: patch.approvedAt !== undefined ? patch.approvedAt : value.approved_at,
    });
    onChange(next);
  };

  const handleModeSwitch = (nextMode: TravelFarePricingMode) => {
    const converted = convertInternalPricingMode({
      current: value,
      nextMode,
      policy,
      actorRole,
    });
    onChange(converted);
  };

  const handleAddDiscount = () => {
    const parsedNum = Number(String(newDiscountValue || "0").replace(",", "."));
    if (!Number.isFinite(parsedNum) || parsedNum <= 0) return;

    const entry: TravelDiscountEntry = {
      id: `disc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      label: newDiscountLabel.trim() || "Desconto Aplicado",
      funding_source: newDiscountSource,
      discount_type: newDiscountType,
      value: newDiscountType === "fixed_cents" ? Math.round(parsedNum * 100) : parsedNum,
      computed_cents: 0,
      agency_share_pct: newDiscountSource === "shared_split" ? 50 : undefined,
      reason: newDiscountReason.trim(),
      created_at: new Date().toISOString(),
    };
    recompute({
      discounts: [...(value.discounts || []), entry],
      approvedByManagerId: null,
      approvedByManagerName: null,
      approvedAt: null,
    });
    setNewDiscountValue("0");
    setNewDiscountReason("");
  };

  const handleRemoveDiscount = (id: string) => {
    recompute({
      discounts: (value.discounts || []).filter((d) => d.id !== id),
      approvedByManagerId: null,
      approvedByManagerName: null,
      approvedAt: null,
    });
  };

  const handleApproveException = () => {
    if (!isManagerOrOwner) return;
    recompute({
      approvedByManagerId: "manager_approved",
      approvedByManagerName: "Aprovado pelo Gestor",
      approvedAt: new Date().toISOString(),
    });
  };

  const isApprovedException = Boolean(value.approved_at);
  const isPolicyOk = value.policy_status === "within_policy" || isApprovedException;
  const isManagerReview = !isPolicyOk && value.policy_status === "requires_manager_approval";

  return (
    <div
      className={cn(
        "rounded-xl border p-3 space-y-4 transition-colors",
        isPolicyOk
          ? "border-success/60 bg-success/5"
          : isManagerReview
            ? "border-warning/60 bg-warning/5"
            : "border-destructive/60 bg-destructive/5",
      )}
    >
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wider text-foreground">
            Auditoria Interna: Markup, Comissão & Descontos
          </p>
          <span
            className={cn(
              "inline-flex items-center gap-1 text-2xs font-semibold shrink-0",
              isPolicyOk
                ? "text-success"
                : isManagerReview
                  ? "text-warning-strong"
                  : "text-destructive",
            )}
          >
            {isPolicyOk ? (
              <ShieldCheck className="size-3.5" />
            ) : (
              <ShieldAlert className="size-3.5" />
            )}
            <span>
              {isApprovedException
                ? "Exceção Aprovada"
                : value.policy_status === "within_policy"
                  ? "Dentro da Política"
                  : isManagerReview
                    ? "Requer Aprovação Gerencial"
                    : "Abaixo do Piso de Margem"}
            </span>
          </span>
        </div>
        <p className="text-2xs text-muted-foreground">
          Visível apenas para a equipe da agência (nunca exibido ao cliente).
        </p>
      </div>

      {/* Origem e Regime Tarifário */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Origem da Tarifa</Label>
          <select
            value={value.pricing_source}
            onChange={(e) =>
              recompute({ pricingSource: e.target.value as TravelPricingSource })
            }
            className="w-full h-11 rounded-md border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {Object.entries(PRICING_SOURCE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Regime de Precificação</Label>
          <select
            value={value.fare_pricing_mode}
            onChange={(e) => handleModeSwitch(e.target.value as TravelFarePricingMode)}
            className="w-full h-11 rounded-md border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {Object.entries(FARE_MODE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Campos Numéricos Editáveis */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="space-y-1">
          <Label className="text-2xs text-muted-foreground">
            {value.fare_pricing_mode === "net"
              ? "Custo Net Fornecedor (s/ Taxas) (R$)"
              : "Custo Net Derivado (s/ Taxas) (R$)"}
          </Label>
          <CurrencyField
            value={value.supplier_net_cents}
            onChange={(cents) => recompute({ supplierNetCents: cents ?? 0 })}
            className="h-11 text-xs tabular-nums"
          />
        </div>

        <div className="space-y-1">
          <Label className="text-2xs text-muted-foreground">Taxas s/ Comissão (R$)</Label>
          <CurrencyField
            value={value.taxes_and_fees_cents}
            onChange={(cents) => recompute({ taxesAndFeesCents: cents ?? 0 })}
            className="h-11 text-xs tabular-nums"
          />
        </div>

        <div className="space-y-1">
          <Label className="text-2xs text-muted-foreground">
            {value.fare_pricing_mode === "net"
              ? "Tarifa Referência (R$)"
              : "Tarifa Tabela Operadora (R$)"}
          </Label>
          <CurrencyField
            disabled={value.fare_pricing_mode === "net"}
            value={value.operator_table_price_cents}
            onChange={(cents) => recompute({ operatorTablePriceCents: cents ?? 0 })}
            className="h-11 text-xs tabular-nums"
          />
        </div>

        <div className="space-y-1">
          <Label className="text-2xs text-muted-foreground">Comissão Inclusa (%)</Label>
          <NumericField
            min={0}
            max={100}
            step={0.5}
            allowDecimal
            precision={2}
            fallbackValue={0}
            suffix="%"
            disabled={value.fare_pricing_mode === "net"}
            value={value.embedded_commission_pct}
            onChange={(val) =>
              recompute({
                embeddedCommissionPct: val,
              })
            }
            className="h-11 text-xs font-mono tabular-nums"
          />
        </div>

        <div className="space-y-1">
          <Label className="text-2xs text-muted-foreground">Over / Markup (%)</Label>
          <NumericField
            min={0}
            max={100}
            step={0.5}
            allowDecimal
            precision={2}
            fallbackValue={0}
            suffix="%"
            disabled={value.fare_pricing_mode === "gross"}
            value={value.agency_markup_over_pct}
            onChange={(val) =>
              recompute({
                agencyMarkupOverPct: val,
              })
            }
            className="h-11 text-xs font-mono tabular-nums"
          />
        </div>

        <div className="space-y-1">
          <Label className="text-2xs text-muted-foreground">Taxa Serviço / RAV (R$)</Label>
          <CurrencyField
            value={value.agency_service_fee_cents}
            onChange={(cents) => recompute({ agencyServiceFeeCents: cents ?? 0 })}
            className="h-11 text-xs tabular-nums"
          />
        </div>
      </div>

      {/* Destino / Diluição do Over & Privacidade do Cliente */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-border/60 bg-muted/20 p-3">
        <div className="space-y-1">
          <Label className="text-xs text-foreground font-medium">
            Para onde vai o Over / Markup (Diluição)
          </Label>
          <select
            value={value.over_dilution_target ?? "proportional"}
            onChange={(e) =>
              recompute({ overDilutionTarget: e.target.value as OverDilutionTarget })
            }
            className="w-full h-11 rounded-md border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {Object.entries(OVER_DILUTION_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col justify-center gap-1">
          <label className="flex items-center gap-2 min-h-11 cursor-pointer text-xs font-medium text-foreground">
            <input
              type="checkbox"
              checked={Boolean(value.show_itemized_prices_to_client)}
              disabled={(value.over_dilution_target ?? "proportional") === "package_total"}
              onChange={(e) =>
                recompute({ showItemizedPricesToClient: e.target.checked })
              }
              className="size-4 rounded border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <span>Exibir preço de cada item ao cliente (com over diluído)</span>
          </label>
          <span className="text-2xs text-muted-foreground">
            O cliente vê apenas o preço final (ou itens diluídos). Markup, Net, Over e Comissão nunca são exibidos.
          </span>
        </div>
      </div>

      {/* Descontos Aplicados */}
      <div className="border-t border-border/60 pt-3 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-foreground">
            Descontos Aplicados ({value.discounts.length})
          </span>
          <span className="text-xs font-mono tabular-nums text-muted-foreground">
            Total descontado: <strong className="text-foreground">{formatMoney(value.total_discount_cents)}</strong>
          </span>
        </div>

        {value.discounts.length > 0 && (
          <div className="divide-y divide-border/60 rounded-lg border border-border">
            {value.discounts.map((d) => (
              <div
                key={d.id}
                className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="font-semibold text-foreground">{d.label}</div>
                  <div className="text-2xs text-muted-foreground">
                    {FUNDING_SOURCE_LABELS[d.funding_source]}
                    {d.reason ? ` · Motivo: ${d.reason}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold tabular-nums text-foreground">
                    -{formatMoney(d.computed_cents)}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => handleRemoveDiscount(d.id)}
                    aria-label="Remover desconto"
                    className="size-11 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Adicionar Novo Desconto */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
          <div className="sm:col-span-3 space-y-1">
            <Label className="text-2xs text-muted-foreground">Descrição</Label>
            <Input
              value={newDiscountLabel}
              onChange={(e) => setNewDiscountLabel(e.target.value)}
              placeholder="Ex: Cobrir concorrente"
              className="h-11 text-xs"
            />
          </div>
          <div className="sm:col-span-3 space-y-1">
            <Label className="text-2xs text-muted-foreground">Quem Absorve</Label>
            <select
              value={newDiscountSource}
              onChange={(e) => setNewDiscountSource(e.target.value as TravelDiscountFundingSource)}
              className="w-full h-11 rounded-md border border-input bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="agency_funded">Agência</option>
              <option value="agent_funded">Consultor</option>
              <option value="shared_split">50/50 Agência + Consultor</option>
              <option value="supplier_funded">Operadora / Campanha</option>
              <option value="supplier_pix">PIX Operadora</option>
            </select>
          </div>
          <div className="sm:col-span-2 space-y-1">
            <Label className="text-2xs text-muted-foreground">Valor</Label>
            <div className="flex gap-1">
              <select
                value={newDiscountType}
                onChange={(e) => setNewDiscountType(e.target.value as "fixed_cents" | "percent")}
                className="h-11 rounded-md border border-input bg-background px-2 text-xs text-foreground"
              >
                <option value="fixed_cents">R$</option>
                <option value="percent">%</option>
              </select>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={newDiscountValue}
                onChange={(e) => setNewDiscountValue(e.target.value)}
                className="h-11 text-xs font-mono tabular-nums"
              />
            </div>
          </div>
          <div className="sm:col-span-3 space-y-1">
            <Label className="text-2xs text-muted-foreground">Motivo</Label>
            <Input
              value={newDiscountReason}
              onChange={(e) => setNewDiscountReason(e.target.value)}
              placeholder="Obrigatório p/ auditoria"
              className="h-11 text-xs"
            />
          </div>
          <div className="sm:col-span-1">
            <Button
              type="button"
              variant="outline"
              onClick={handleAddDiscount}
              aria-label="Adicionar desconto"
              className="w-full h-11"
            >
              <Plus className="size-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Violações de Política Comercial */}
      {value.policy_violations.length > 0 && !isApprovedException && (
        <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-warning-strong flex items-center gap-2">
              <AlertTriangle className="size-4 shrink-0" />
              <span>Alertas de Política Comercial</span>
            </span>
            {isManagerOrOwner && (
              <Button
                type="button"
                variant="outline"
                onClick={handleApproveException}
                className="h-11 text-xs font-semibold"
              >
                <CheckCircle2 className="size-4 mr-2" />
                <span>Aprovar Exceção</span>
              </Button>
            )}
          </div>
          <ul className="list-disc pl-5 space-y-1 text-muted-foreground">
            {value.policy_violations.map((v, i) => (
              <li key={i}>{v}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Resumo Financeiro Final */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-border/60 text-xs">
        <div>
          <span className="text-2xs text-muted-foreground block">Comissão + Over + Fee</span>
          <span className="font-mono font-bold tabular-nums text-foreground">
            {formatMoney(
              value.embedded_commission_cents +
                value.agency_markup_over_cents +
                value.agency_service_fee_cents,
            )}
          </span>
        </div>
        <div>
          <span className="text-2xs text-muted-foreground block">Descontos (Agência / Cons.)</span>
          <span className="font-mono font-bold tabular-nums text-foreground">
            {formatMoney(value.agency_funded_discount_cents)} / {formatMoney(value.agent_funded_discount_cents)}
          </span>
        </div>
        {!hideAgencyNetFromSeller && (
          <div>
            <span className="text-2xs text-muted-foreground block">Margem Líquida Agência (DRE)</span>
            <span className="font-mono font-bold tabular-nums text-foreground">
              {formatMoney(value.net_agency_margin_cents)} ({value.net_agency_margin_pct.toFixed(1)}%)
            </span>
          </div>
        )}
        <div className="flex flex-col justify-between">
          <span className="text-2xs text-muted-foreground block">Preço Final ao Cliente (Auto)</span>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-bold tabular-nums text-foreground">
              {formatMoney(value.final_selling_price_cents)}
            </span>
            {onResetToItemsTotal && (
              <Button
                type="button"
                variant="outline"
                onClick={onResetToItemsTotal}
                className="h-11 px-3 text-xs font-semibold"
              >
                Recalcular dos Itens
              </Button>
            )}
          </div>
          {estimatedAgentCommissionCents !== undefined && (
            <span className="text-2xs text-muted-foreground font-mono mt-1">
              Premiação Vendedor Est.: {formatMoney(estimatedAgentCommissionCents)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
