import { useState, useMemo, useEffect } from "react";
import { toast } from "sonner";
import { Calculator, FileCheck, Building, User } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { updateLeadDetails } from "@/services/crm.functions";
import { getCommercialGovernanceConfigFn } from "@/services/commercial-policies.functions";
import { formatMoney, parseReaisToCents } from "@/lib/money";

interface LeadCommissionCalculatorSheetProps {
  isOpen: boolean;
  onClose: () => void;
  lead: {
    id: string;
    fullName?: string;
    estimated_value_cents?: number;
    notes?: string | null;
  } | null;
  onSuccess?: () => void;
}

export function LeadCommissionCalculatorSheet({
  isOpen,
  onClose,
  lead,
  onSuccess,
}: LeadCommissionCalculatorSheetProps) {
  const initialGrossCents = Math.max(0, Math.round(lead?.estimated_value_cents || 0));
  const [grossSaleInput, setGrossSaleInput] = useState<string>(
    initialGrossCents > 0 ? (initialGrossCents / 100).toFixed(2) : "",
  );
  const [operatorCostInput, setOperatorCostInput] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<"pix" | "credit_1x" | "credit_12x">("pix");
  const [commissionType, setCommissionType] = useState<"margin" | "gross">("margin");
  const [commissionPercent, setCommissionPercent] = useState<number>(0);
  const [policyCommissionsEnabled, setPolicyCommissionsEnabled] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState(false);

  // Hidrata valores reais do lead e taxa padrão da política comercial SSOT ao abrir
  useEffect(() => {
    if (!isOpen) return;
    const leadCents = Math.max(0, Math.round(lead?.estimated_value_cents || 0));
    setGrossSaleInput(leadCents > 0 ? (leadCents / 100).toFixed(2) : "");
    setOperatorCostInput("");
    let cancelled = false;
    getCommercialGovernanceConfigFn({ data: {} })
      .then((cfg) => {
        if (cancelled || !cfg?.policy) return;
        const enabled = cfg.policy.commissions_enabled && cfg.policy.seller_commission_enabled;
        setPolicyCommissionsEnabled(enabled);
        setCommissionPercent(enabled ? Number(cfg.policy.default_seller_commission_pct || 0) : 0);
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, [isOpen, lead?.id, lead?.estimated_value_cents]);

  // Taxas de Meios de Pagamento (referência operacional)
  const GATEWAY_RATES: Record<string, { label: string; bps: number }> = {
    pix: { label: "Pix Instantâneo (0.99%)", bps: 99 },
    credit_1x: { label: "Cartão à Vista (2.99%)", bps: 299 },
    credit_12x: { label: "Cartão 12x Sem Juros (5.40%)", bps: 540 },
  };

  const grossSaleCents = useMemo(() => parseReaisToCents(grossSaleInput) ?? 0, [grossSaleInput]);
  const operatorCostCents = useMemo(() => parseReaisToCents(operatorCostInput) ?? 0, [operatorCostInput]);

  const calculations = useMemo(() => {
    const gatewayFeeCents = Math.round((grossSaleCents * GATEWAY_RATES[paymentMethod].bps) / 10000);
    const grossMarginCents = Math.max(0, grossSaleCents - operatorCostCents - gatewayFeeCents);
    const effectivePct = policyCommissionsEnabled ? Math.max(0, Math.min(100, commissionPercent)) : 0;
    const sellerCommissionCents =
      commissionType === "margin"
        ? Math.round((grossMarginCents * effectivePct) / 100)
        : Math.round((grossSaleCents * effectivePct) / 100);
    const agencyNetProfitCents = grossMarginCents - sellerCommissionCents;
    const marginPercent = grossSaleCents > 0 ? (grossMarginCents / grossSaleCents) * 100 : 0;

    return {
      gatewayFeeCents,
      grossMarginCents,
      sellerCommissionCents,
      agencyNetProfitCents,
      marginPercent,
    };
  }, [grossSaleCents, operatorCostCents, paymentMethod, commissionType, commissionPercent, policyCommissionsEnabled]);

  const handleSaveToLead = async () => {
    if (!lead?.id) return;
    setIsSaving(true);
    try {
      const summaryNote = `\n[Cálculo Comercial] Venda: ${formatMoney(grossSaleCents)} | Custo Op: ${formatMoney(operatorCostCents)} | Taxa Gateway: ${formatMoney(calculations.gatewayFeeCents)} | Comissão Vendedor: ${formatMoney(calculations.sellerCommissionCents)} | Lucro Agência: ${formatMoney(calculations.agencyNetProfitCents)} (${calculations.marginPercent.toFixed(1)}%)`;
      const currentNotes = lead.notes || "";
      const updatedNotes = currentNotes + summaryNote;

      await updateLeadDetails({
        data: {
          leadId: lead.id,
          estimated_value_cents: grossSaleCents,
          notes: updatedNotes,
        },
      });

      toast.success("Régua de comissão calculada e anexada ao lead!");
      if (onSuccess) onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar cálculo no lead.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" size="wide" className="w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl xl:max-w-6xl bg-card border-l border-border p-6 overflow-y-auto overscroll-contain space-y-6 select-none">
        <SheetHeader className="space-y-1">
          <div className="flex items-center gap-2">
            <Calculator className="size-5 text-primary" />
            <SheetTitle className="text-base font-bold text-foreground">
              Calculadora de Comissão
            </SheetTitle>
          </div>
          <SheetDescription className="text-xs text-muted-foreground">
            {lead?.fullName ? `Oportunidade: ${lead.fullName}` : "Simulação financeira e margem líquida"}
          </SheetDescription>
        </SheetHeader>

        {/* ── Entradas de Valores ── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label className="text-xs font-semibold text-foreground">Preço Total de Venda (R$)</Label>
            <Input
              type="text"
              inputMode="decimal"
              placeholder="0,00"
              value={grossSaleInput}
              onChange={(e) => setGrossSaleInput(e.target.value)}
              className="h-11 rounded-lg font-mono text-base sm:text-sm font-bold min-h-11"
            />
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-semibold text-foreground">Custo Fornecedor / Operadora (R$)</Label>
            <Input
              type="text"
              inputMode="decimal"
              placeholder="0,00"
              value={operatorCostInput}
              onChange={(e) => setOperatorCostInput(e.target.value)}
              className="h-11 rounded-lg font-mono text-base sm:text-sm min-h-11"
            />
          </div>
        </div>

        {/* ── Forma de Pagamento & Taxa Gateway ── */}
        <div className="space-y-2">
          <Label className="text-xs font-semibold text-foreground">Meio de Pagamento Previsto</Label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(["pix", "credit_1x", "credit_12x"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setPaymentMethod(m)}
                className={`p-3 rounded-lg border text-xs font-bold text-left transition-colors duration-200 min-h-11 ${
                  paymentMethod === m
                    ? "bg-primary/10 border-primary text-primary"
                    : "bg-muted/40 border-border/80 text-muted-foreground hover:text-foreground"
                } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
              >
                <span className="block capitalize">{m.replace("_", " ")}</span>
                <span className="text-xs opacity-70">{(GATEWAY_RATES[m].bps / 100).toFixed(2)}% taxa</span>
              </button>
            ))}
          </div>
        </div>

        {/* ── Regra de Comissão do Consultor/Vendedor ── */}
        <div className="space-y-3 p-4 rounded-lg bg-muted/30 border border-border">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Switch
                id="lead-calc-comm-enabled"
                checked={policyCommissionsEnabled}
                onCheckedChange={setPolicyCommissionsEnabled}
              />
              <Label htmlFor="lead-calc-comm-enabled" className="text-xs font-bold text-foreground cursor-pointer">
                Comissão do Consultor {policyCommissionsEnabled ? "Ativa" : "Desativada"}
              </Label>
            </div>
            <div className="flex items-center gap-1 text-xs">
              <button
                type="button"
                onClick={() => setCommissionType("margin")}
                className={`px-3 py-1 rounded-md font-bold min-h-11 h-11 inline-flex items-center justify-center ${
                  commissionType === "margin" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
              >
                % da Margem
              </button>
              <button
                type="button"
                onClick={() => setCommissionType("gross")}
                className={`px-3 py-1 rounded-md font-bold min-h-11 h-11 inline-flex items-center justify-center ${
                  commissionType === "gross" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
              >
                % da Venda
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Input
              type="number"
              min={0}
              max={100}
              step="0.5"
              disabled={!policyCommissionsEnabled}
              value={commissionPercent}
              onChange={(e) => {
                const v = Number(e.target.value);
                setCommissionPercent(Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0);
              }}
              className="h-11 rounded-lg font-mono text-base sm:text-sm font-bold w-24 min-h-11"
            />
            <span className="text-xs text-muted-foreground">
              {commissionType === "margin"
                ? "% sobre a margem de contribuição líquida"
                : "% sobre o faturamento total da oportunidade"}
            </span>
          </div>
        </div>

        {/* ── Cartões de Resultado Financeiro ── */}
        <div className="grid grid-cols-2 gap-3 pt-2">
          <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Margem Bruta</span>
              <Badge variant="outline" className="text-xs font-mono">
                {calculations.marginPercent.toFixed(1)}%
              </Badge>
            </div>
            <p className="text-base font-black font-mono text-foreground">
              {formatMoney(calculations.grossMarginCents)}
            </p>
          </div>

          <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
            <span className="text-xs text-muted-foreground">Taxa do Gateway</span>
            <p className="text-base font-black font-mono text-muted-foreground">
              {formatMoney(calculations.gatewayFeeCents)}
            </p>
          </div>

          <div className="p-4 rounded-lg bg-warning/5 border border-warning/20 space-y-1">
            <div className="flex items-center gap-1 text-xs font-bold text-warning-strong ">
              <User className="size-3.5" />
              <span>Comissão Consultor</span>
            </div>
            <p className="text-base font-black font-mono text-warning-strong ">
              {formatMoney(calculations.sellerCommissionCents)}
            </p>
          </div>

          <div className="p-4 rounded-lg bg-emerald-500/5 border border-emerald-500/20 space-y-1">
            <div className="flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
              <Building className="size-3.5" />
              <span>Lucro Líquido Loja</span>
            </div>
            <p className="text-base font-black font-mono text-emerald-700 dark:text-emerald-300">
              {formatMoney(calculations.agencyNetProfitCents)}
            </p>
          </div>
        </div>

        <SheetFooter className="gap-2 sm:gap-0 pt-4 border-t border-border">
          <Button variant="outline" onClick={onClose} className="rounded-lg min-h-11">
            Fechar
          </Button>
          <Button
            onClick={handleSaveToLead}
            disabled={isSaving}
            className="rounded-lg min-h-11 gap-2 bg-primary text-primary-foreground font-bold"
          >
            <FileCheck className="size-4" />
            {isSaving ? "Gravando..." : "Anexar ao Histórico do Lead"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
