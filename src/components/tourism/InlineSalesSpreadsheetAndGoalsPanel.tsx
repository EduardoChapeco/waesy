import { useState, useMemo, useEffect, useCallback } from "react";
import {
  Plus,
  Calculator,
  Archive,
  XCircle,
  Award,
  Copy,
  Settings2,
  Trash2,
  Save,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CurrencyField } from "@/components/ui/currency-field";
import { NumericField } from "@/components/ui/numeric-field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { formatMoney, parseReaisToCents } from "@/lib/money";
import { useWorkspaceStore } from "@/lib/store-context";
import {
  DEFAULT_STORE_COMMERCIAL_POLICY,
  type StoreCommercialPolicy,
} from "@/lib/commercial/commercial-policies";
import { getCommercialGovernanceConfigFn } from "@/services/commercial-policies.functions";
import {
  calculateInlineSaleSpreadsheetRow,
  simulateTripCancellationAndCredit,
  DEFAULT_OPERATOR_OVER_RETENTION_CONFIGS,
  getAgencySalesAndCommissionConfigFn,
  saveAgencySalesAndCommissionConfigFn,
  type AgentCommissionProfile,
  type InlineSaleSpreadsheetRowInput,
  type OperatorOverRetentionConfig,
  type AgencyCancellationPolicyConfig,
} from "@/services/travel-pre-boarding-and-commissions.functions";

const DEFAULT_AGENT_PROFILES: AgentCommissionProfile[] = [
  {
    agentId: "agent-default",
    agentName: "Consultor Responsável",
    goalEvaluationBasis: "gross_sale",
    commissionCalculationBasis: "net_sale_plus_over",
    baseCommissionPct: 0,
    defaultOverCommissionPct: 0,
    currentMonthAgencyRevenueCents: 0,
    tiers: [
      {
        tierName: "Faixa base",
        minMonthlyRevenueCents: 0,
        maxMonthlyRevenueCents: null,
        commissionPct: 0,
        overCommissionPct: 0,
        bonusFixedCents: 0,
      },
    ],
  },
];

const INITIAL_INLINE_ROWS: InlineSaleSpreadsheetRowInput[] = [];

export function InlineSalesSpreadsheetAndGoalsPanel() {
  const { currentStore } = useWorkspaceStore();
  const storeId = currentStore?.id || "default";

  const [rows, setRows] = useState<InlineSaleSpreadsheetRowInput[]>(INITIAL_INLINE_ROWS);
  const [agents, setAgents] = useState<AgentCommissionProfile[]>(DEFAULT_AGENT_PROFILES);
  const [operatorConfigs, setOperatorConfigs] = useState<OperatorOverRetentionConfig[]>(
    DEFAULT_OPERATOR_OVER_RETENTION_CONFIGS,
  );
  const [cancellationPolicies, setCancellationPolicies] = useState<AgencyCancellationPolicyConfig[]>([]);
  const [storePolicy, setStorePolicy] = useState<StoreCommercialPolicy>(
    DEFAULT_STORE_COMMERCIAL_POLICY,
  );
  const [isManagerOrOwner, setIsManagerOrOwner] = useState<boolean>(false);
  const [showArchived, setShowArchived] = useState(false);
  const [showOperatorSettings, setShowOperatorSettings] = useState(false);
  const [showAgentSettings, setShowAgentSettings] = useState(false);

  // Carrega configurações persistidas exclusivamente do servidor (multi-tenant + RBAC)
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getAgencySalesAndCommissionConfigFn({ data: { storeId } }).catch(() => null),
      getCommercialGovernanceConfigFn({ data: {} }).catch(() => null),
    ]).then(([res, gov]) => {
      if (cancelled) return;
      if (gov?.policy) {
        setStorePolicy(gov.policy);
      }
      if (!res) {
        setIsManagerOrOwner(false);
        return;
      }
      setIsManagerOrOwner(Boolean(res.isManagerOrOwner));
      if (Array.isArray(res.rows)) {
        setRows(res.rows);
      }
      if (Array.isArray(res.agents) && res.agents.length > 0) {
        setAgents(res.agents);
      }
      if (Array.isArray(res.operatorConfigs) && res.operatorConfigs.length > 0) {
        setOperatorConfigs(res.operatorConfigs);
      }
      if (Array.isArray(res.cancellationPolicies)) {
        setCancellationPolicies(res.cancellationPolicies);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [storeId]);

  // Salva alterações no banco (BFF + Supabase) com proteção estrita de papel gerencial
  const persistChanges = useCallback(
    (
      newRows?: InlineSaleSpreadsheetRowInput[],
      newAgents?: AgentCommissionProfile[],
      newOps?: OperatorOverRetentionConfig[],
      newPolicies?: AgencyCancellationPolicyConfig[],
    ) => {
      if (!isManagerOrOwner) return;
      saveAgencySalesAndCommissionConfigFn({
        data: {
          storeId,
          ...(newRows !== undefined ? { rows: newRows } : {}),
          ...(newAgents !== undefined ? { agents: newAgents } : {}),
          ...(newOps !== undefined ? { operatorConfigs: newOps } : {}),
          ...(newPolicies !== undefined ? { cancellationPolicies: newPolicies } : {}),
        },
      }).catch((err) => {
        toast.error(err instanceof Error ? err.message : "Erro ao sincronizar planilha com o servidor.");
      });
    },
    [storeId, isManagerOrOwner],
  );

  const handleManualSave = async () => {
    if (!isManagerOrOwner) {
      toast.error("Somente gestores ou financeiro podem salvar regras e planilha global.");
      return;
    }
    try {
      await saveAgencySalesAndCommissionConfigFn({
        data: { storeId, rows, agents, operatorConfigs, cancellationPolicies },
      });
      toast.success("Configurações e planilha sincronizadas no banco com sucesso!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao salvar planilha no servidor.");
    }
  };

  const handleRestoreDefaults = () => {
    if (!isManagerOrOwner) {
      toast.error("Permissão negada.");
      return;
    }
    setRows(INITIAL_INLINE_ROWS);
    setAgents(DEFAULT_AGENT_PROFILES);
    setOperatorConfigs(DEFAULT_OPERATOR_OVER_RETENTION_CONFIGS);
    saveAgencySalesAndCommissionConfigFn({
      data: {
        storeId,
        rows: INITIAL_INLINE_ROWS,
        agents: DEFAULT_AGENT_PROFILES,
        operatorConfigs: DEFAULT_OPERATOR_OVER_RETENTION_CONFIGS,
      },
    })
      .then(() => toast.info("Configurações restauradas e sincronizadas."))
      .catch((err) =>
        toast.error(err instanceof Error ? err.message : "Erro ao restaurar padrões."),
      );
  };

  // Estado do Simulador de Cancelamento / Multa / Carta de Crédito / Financiamento Ativo
  const [cancelTargetRowId, setCancelTargetRowId] = useState<string | null>(null);
  const [alreadyPaidReais, setAlreadyPaidReais] = useState("");
  const [remainingFinancedReais, setRemainingFinancedReais] = useState("");
  const [supplierNonRefundableReais, setSupplierNonRefundableReais] = useState("");
  const [agencyContractFinePct, setAgencyContractFinePct] = useState("");
  const [convertBalanceToCredit, setConvertBalanceToCredit] = useState(true);
  const [daysBeforeDeparture, setDaysBeforeDeparture] = useState("");

  const calculatedRows = useMemo(() => {
    return rows
      .filter((r) => (showArchived ? true : r.bookingStatus !== "arquivada"))
      .map((r) => {
        const agent = agents.find((a) => a.agentId === r.agentId) || agents[0];
        const effectiveRow: InlineSaleSpreadsheetRowInput = {
          ...r,
          commissionEnabled:
            storePolicy.commissions_enabled &&
            storePolicy.agency_commission_enabled &&
            r.commissionEnabled !== false,
          overEnabled:
            storePolicy.commissions_enabled &&
            storePolicy.over_commission_enabled &&
            r.overEnabled !== false,
          sellerCommissionEnabled:
            storePolicy.commissions_enabled &&
            storePolicy.seller_commission_enabled &&
            r.sellerCommissionEnabled !== false,
        };
        const effectiveAgent = agent
          ? {
              ...agent,
              tiersEnabled: storePolicy.tiered_goals_enabled && agent.tiersEnabled !== false,
            }
          : undefined;
        return calculateInlineSaleSpreadsheetRow(effectiveRow, effectiveAgent);
      });
  }, [rows, agents, showArchived, storePolicy]);

  const updateRowField = <K extends keyof InlineSaleSpreadsheetRowInput>(
    id: string,
    field: K,
    value: InlineSaleSpreadsheetRowInput[K],
  ) => {
    if (!isManagerOrOwner) return;
    setRows((prev) => {
      const next = prev.map((r) => (r.id === id ? { ...r, [field]: value } : r));
      persistChanges(next);
      return next;
    });
  };

  const handleOperatorChangeForRow = (rowId: string, newOperatorName: string) => {
    if (!isManagerOrOwner) return;
    const matchedOp = operatorConfigs.find(
      (op) => op.operatorName.toLowerCase() === newOperatorName.toLowerCase(),
    );
    setRows((prev) => {
      const next = prev.map((r) => {
        if (r.id !== rowId) return r;
        return {
          ...r,
          operatorName: newOperatorName,
          overRetentionFeePct: matchedOp
            ? matchedOp.defaultRetentionPctWhenFinanced
            : r.overRetentionFeePct,
          baseCommissionPct: matchedOp ? matchedOp.baseAgencyCommissionPct : r.baseCommissionPct,
          commissionEnabled: matchedOp ? matchedOp.commissionEnabled !== false : r.commissionEnabled,
          overEnabled: matchedOp ? matchedOp.overEnabled !== false : r.overEnabled,
        };
      });
      persistChanges(next);
      return next;
    });
  };

  const handleAddInlineRow = () => {
    if (!isManagerOrOwner) {
      toast.error("Somente gestores ou financeiro podem lançar linhas na planilha global.");
      return;
    }
    const defaultOp = operatorConfigs[0] || {
      operatorName: "",
      defaultRetentionPctWhenFinanced: 0,
      baseAgencyCommissionPct: 0,
    };
    const newRow: InlineSaleSpreadsheetRowInput = {
      id: `inline-row-${Date.now()}`,
      saleDate: new Date().toISOString().slice(0, 10),
      clientName: "",
      passengersCount: 1,
      operatorName: defaultOp.operatorName,
      operatorPackageCode: "",
      contractSigned: false,
      bookingStatus: "confirmada",
      grossSaleCents: 0,
      operatorTablePriceCents: 0,
      taxesAndFeesCents: 0,
      baseCommissionPct: defaultOp.baseAgencyCommissionPct,
      overRetentionFeePct: defaultOp.defaultRetentionPctWhenFinanced,
      paid100PctViaOperator: true,
      overPaymentMethod: "operadora_financiado",
      agentId: "",
      agentName: "",
      agentCommissionPctOverride: null,
      agentOverCommissionPctOverride: null,
      agentCommissionCentsOverride: null,
      commissionEnabled:
        storePolicy.commissions_enabled &&
        storePolicy.agency_commission_enabled &&
        (defaultOp as OperatorOverRetentionConfig).commissionEnabled !== false,
      overEnabled:
        storePolicy.commissions_enabled &&
        storePolicy.over_commission_enabled &&
        (defaultOp as OperatorOverRetentionConfig).overEnabled !== false,
      sellerCommissionEnabled:
        storePolicy.commissions_enabled && storePolicy.seller_commission_enabled,
      deductCommissionOnCancel: false,
      managerCommissionClawbackCents: null,
    };
    setRows((prev) => {
      const next = [newRow, ...prev];
      persistChanges(next);
      return next;
    });
    toast.success("Nova venda adicionada na planilha editável in-page!");
  };

  const activeCancelRow = useMemo(
    () => calculatedRows.find((r) => r.id === cancelTargetRowId) || null,
    [calculatedRows, cancelTargetRowId],
  );

  const cancelSimulation = useMemo(() => {
    if (!activeCancelRow) return null;
    return simulateTripCancellationAndCredit({
      clientName: activeCancelRow.clientName,
      operatorName: activeCancelRow.operatorName,
      locatorCode: activeCancelRow.operatorPackageCode,
      grossSaleCents: activeCancelRow.grossSaleCents,
      alreadyPaidByClientCents: parseReaisToCents(alreadyPaidReais, true) ?? 0,
      remainingFinancedBalanceCents: parseReaisToCents(remainingFinancedReais, true) ?? 0,
      supplierNonRefundableCents: parseReaisToCents(supplierNonRefundableReais, true) ?? 0,
      agencyContractFinePct: parseFloat(agencyContractFinePct) || 0,
      convertBalanceToOperatorCredit: convertBalanceToCredit,
      daysBeforeDeparture: parseInt(daysBeforeDeparture, 10) || 0,
    });
  }, [
    activeCancelRow,
    alreadyPaidReais,
    remainingFinancedReais,
    supplierNonRefundableReais,
    agencyContractFinePct,
    convertBalanceToCredit,
    daysBeforeDeparture,
  ]);

  return (
    <div className="space-y-6">
      {/* ── 1. PLANILHA EDITÁVEL IN-PAGE DE VENDAS, OVER DINÂMICO POR OPERADORA E COMISSÃO DO AGENTE ── */}
      <div className="p-5 rounded-lg border border-primary/30 bg-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="text-xs font-bold">
                {isManagerOrOwner ? "Modo Gerencial da Rede" : "Modo Somente Leitura"}
              </Badge>
              <Badge variant="outline" className="text-xs">
                Faixas Dinâmicas Server-Side • Base Líquida + Over Líquido (PIX 0% Retenção)
              </Badge>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-foreground">
              Planilha Direta de Vendas, Over por Operadora e Regras da Agência
            </h2>
            <p className="text-xs text-muted-foreground">
              Metas mensais somam o Faturamento Bruto confirmado no servidor. As faixas progressivas e percentuais de Over configurados por gestor calculam a premiação variável por desempenho comercial.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isManagerOrOwner && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleManualSave}
                  className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer text-primary border-primary/30 hover:bg-primary/10 focus-visible:ring-2"
                >
                  <Save className="size-4" />
                  <span>Salvar Planilha</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleRestoreDefaults}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-medium gap-1 cursor-pointer text-muted-foreground hover:text-foreground focus-visible:ring-2"
                  title="Restaurar padrão da agência"
                >
                  <RotateCcw className="size-3.5" />
                  <span>Restaurar</span>
                </Button>
              </>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowOperatorSettings((v) => !v)}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2"
            >
              <Settings2 className="size-4 text-primary" />
              <span>
                {showOperatorSettings
                  ? "Ocultar Taxas por Operadora"
                  : "Regras de Over por Operadora"}
              </span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowArchived((v) => !v)}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer focus-visible:ring-2"
            >
              {showArchived ? "Ocultar Arquivadas" : "Mostrar Arquivadas"}
            </Button>
            {isManagerOrOwner && (
              <Button
                type="button"
                variant="default"
                onClick={handleAddInlineRow}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:ring-2"
              >
                <Plus className="size-4" />
                <span>Adicionar Linha</span>
              </Button>
            )}
          </div>
        </div>

        {/* Painel Configurável de Taxas de Retenção de Over por Operadora */}
        {showOperatorSettings && (
          <div className="p-4 rounded-lg border border-border bg-muted/20 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">
                  Tabela de Retenção de Over e Comissão Padrão por Operadora (Personalizável pela Agência)
                </h3>
                <p className="text-xs text-muted-foreground">
                  Configure a retenção que cada operadora aplica quando o Over é financiado no boleto/cartão dela. Quando o Over é pago em Pix/Dinheiro direto para a agência, a retenção é automaticamente 0%.
                </p>
              </div>
              {isManagerOrOwner && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const nextOps: OperatorOverRetentionConfig[] = [
                      ...operatorConfigs,
                      {
                        operatorName: "",
                        defaultRetentionPctWhenFinanced: 0,
                        baseAgencyCommissionPct: 0,
                        maxBoletoInstallments: 1,
                        boletoRequiresDownpayment: false,
                        boletoDownpaymentPct: 0,
                        maxCardInstallments: 1,
                        pixDiscountPct: 0,
                        paymentChannelCode: "portal_operadora",
                        paymentGuidanceInstructions: "",
                        cancellationFinePct: 0,
                        cancellationFreeDaysBefore: 0,
                      },
                    ];
                    setOperatorConfigs(nextOps);
                    persistChanges(undefined, undefined, nextOps);
                  }}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  <span>Nova Operadora</span>
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {operatorConfigs.map((op, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-lg border border-border bg-card space-y-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Input
                      disabled={!isManagerOrOwner}
                      placeholder="Nome da Operadora / Consolidadora"
                      value={op.operatorName}
                      onChange={(e) => {
                        const next = operatorConfigs.map((item, i) =>
                          i === idx ? { ...item, operatorName: e.target.value } : item,
                        );
                        setOperatorConfigs(next);
                        persistChanges(undefined, undefined, next);
                      }}
                      className="h-11 text-xs font-bold rounded-md px-2 flex-1"
                    />
                    {isManagerOrOwner && (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          const next = operatorConfigs.filter((_, i) => i !== idx);
                          setOperatorConfigs(next);
                          persistChanges(undefined, undefined, next);
                        }}
                        className="size-11 min-h-11 min-w-11 p-0 text-destructive cursor-pointer"
                        title="Remover operadora"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 py-2 border-y border-border/50">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-2xs text-muted-foreground">Comissão</span>
                      <Switch
                        disabled={!isManagerOrOwner}
                        checked={op.commissionEnabled !== false}
                        onCheckedChange={(checked) => {
                          const next = operatorConfigs.map((item, i) =>
                            i === idx ? { ...item, commissionEnabled: checked } : item,
                          );
                          setOperatorConfigs(next);
                          persistChanges(undefined, undefined, next);
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-2xs text-muted-foreground">Over</span>
                      <Switch
                        disabled={!isManagerOrOwner}
                        checked={op.overEnabled !== false}
                        onCheckedChange={(checked) => {
                          const next = operatorConfigs.map((item, i) =>
                            i === idx ? { ...item, overEnabled: checked } : item,
                          );
                          setOperatorConfigs(next);
                          persistChanges(undefined, undefined, next);
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-2xs text-muted-foreground">Vendas Sincr.</span>
                      <Switch
                        disabled={!isManagerOrOwner}
                        checked={op.autoSyncFinancialsEnabled !== false}
                        onCheckedChange={(checked) => {
                          const next = operatorConfigs.map((item, i) =>
                            i === idx ? { ...item, autoSyncFinancialsEnabled: checked } : item,
                          );
                          setOperatorConfigs(next);
                          persistChanges(undefined, undefined, next);
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-2xs text-muted-foreground">Comissões Sincr.</span>
                      <Switch
                        disabled={!isManagerOrOwner}
                        checked={op.autoSyncCommissionsEnabled !== false}
                        onCheckedChange={(checked) => {
                          const next = operatorConfigs.map((item, i) =>
                            i === idx ? { ...item, autoSyncCommissionsEnabled: checked } : item,
                          );
                          setOperatorConfigs(next);
                          persistChanges(undefined, undefined, next);
                        }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="space-y-1">
                      <span className="text-muted-foreground block text-2xs">Comissão Agência (%)</span>
                      <Input
                        type="number"
                        step="0.5"
                        disabled={!isManagerOrOwner}
                        value={op.baseAgencyCommissionPct}
                        onChange={(e) => {
                          const next = operatorConfigs.map((item, i) =>
                            i === idx
                              ? { ...item, baseAgencyCommissionPct: parseFloat(e.target.value) || 0 }
                              : item,
                          );
                          setOperatorConfigs(next);
                          persistChanges(undefined, undefined, next);
                        }}
                        className="h-11 text-xs font-mono text-right rounded-md px-2"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-muted-foreground block text-2xs">Retenção Over (%)</span>
                      <Input
                        type="number"
                        step="0.5"
                        disabled={!isManagerOrOwner}
                        value={op.defaultRetentionPctWhenFinanced}
                        onChange={(e) => {
                          const next = operatorConfigs.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  defaultRetentionPctWhenFinanced: parseFloat(e.target.value) || 0,
                                }
                              : item,
                          );
                          setOperatorConfigs(next);
                          persistChanges(undefined, undefined, next);
                        }}
                        className="h-11 text-xs font-mono text-right rounded-md px-2"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-muted-foreground block text-2xs">Boleto Máx. (x)</span>
                      <NumericField
                        min={1}
                        fallbackValue={1}
                        disabled={!isManagerOrOwner}
                        value={op.maxBoletoInstallments ?? 1}
                        onChange={(val) => {
                          const next = operatorConfigs.map((item, i) =>
                            i === idx
                              ? { ...item, maxBoletoInstallments: val }
                              : item,
                          );
                          setOperatorConfigs(next);
                          persistChanges(undefined, undefined, next);
                        }}
                        className="h-11 text-xs font-mono text-right rounded-md px-2"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-muted-foreground block text-2xs">Cartão Máx. (x)</span>
                      <NumericField
                        min={1}
                        fallbackValue={1}
                        disabled={!isManagerOrOwner}
                        value={op.maxCardInstallments ?? 1}
                        onChange={(val) => {
                          const next = operatorConfigs.map((item, i) =>
                            i === idx
                              ? { ...item, maxCardInstallments: val }
                              : item,
                          );
                          setOperatorConfigs(next);
                          persistChanges(undefined, undefined, next);
                        }}
                        className="h-11 text-xs font-mono text-right rounded-md px-2"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <span className="text-muted-foreground block text-2xs">Desconto Pix (%)</span>
                      <Input
                        type="number"
                        step="0.5"
                        disabled={!isManagerOrOwner}
                        value={op.pixDiscountPct ?? 0}
                        onChange={(e) => {
                          const next = operatorConfigs.map((item, i) =>
                            i === idx ? { ...item, pixDiscountPct: parseFloat(e.target.value) || 0 } : item,
                          );
                          setOperatorConfigs(next);
                          persistChanges(undefined, undefined, next);
                        }}
                        className="h-11 text-xs font-mono text-right rounded-md px-2"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-muted-foreground block text-2xs">Multa Cancelamento (%)</span>
                      <Input
                        type="number"
                        step="0.5"
                        disabled={!isManagerOrOwner}
                        value={op.cancellationFinePct ?? 0}
                        onChange={(e) => {
                          const next = operatorConfigs.map((item, i) =>
                            i === idx ? { ...item, cancellationFinePct: parseFloat(e.target.value) || 0 } : item,
                          );
                          setOperatorConfigs(next);
                          persistChanges(undefined, undefined, next);
                        }}
                        className="h-11 text-xs font-mono text-right rounded-md px-2"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-muted-foreground block text-2xs">Instrução de Pagamento</span>
                      <Input
                        disabled={!isManagerOrOwner}
                        placeholder="Ex: Portal Operadora / Link"
                        value={op.paymentGuidanceInstructions ?? ""}
                        onChange={(e) => {
                          const next = operatorConfigs.map((item, i) =>
                            i === idx ? { ...item, paymentGuidanceInstructions: e.target.value } : item,
                          );
                          setOperatorConfigs(next);
                          persistChanges(undefined, undefined, next);
                        }}
                        className="h-11 text-xs rounded-md px-2"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="overflow-x-auto table rounded-lg border border-border">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/40 font-bold text-muted-foreground">
                <th className="py-3 px-3">Data / Status</th>
                <th className="py-3 px-3">Cliente & Pax</th>
                <th className="py-3 px-3">Operadora / ID / Contrato</th>
                <th className="py-3 px-3 text-right">Venda Bruta (Meta)</th>
                <th className="py-3 px-3 text-right">Tabela Op. (R$)</th>
                <th className="py-3 px-3 text-right">Taxas → Valor Líquido</th>
                <th className="py-3 px-3 text-right">Comissão Base Ag.</th>
                <th className="py-3 px-3 text-right">Over (Pix 0% vs Op. %)</th>
                <th className="py-3 px-3 text-right">Receita Agência</th>
                <th className="py-3 px-3">Vendedor (% s/ Líq + % s/ Over Líq)</th>
                <th className="py-3 px-3 text-right">Lucro Agência</th>
                <th className="py-3 px-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {calculatedRows.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-12 text-center text-muted-foreground">
                    <div className="max-w-md mx-auto space-y-3">
                      <Calculator className="size-8 mx-auto text-muted-foreground/60" />
                      <p className="text-sm font-semibold text-foreground">Nenhuma operação financeira registrada na planilha</p>
                      <p className="text-xs text-muted-foreground">
                        Adicione uma venda abaixo para calcular faturamento bruto, taxas não comissionáveis, comissão da agência, over e repasse do vendedor.
                      </p>
                      {isManagerOrOwner && (
                        <Button size="sm" onClick={handleAddInlineRow} className="h-11 min-h-11 px-4 text-xs font-bold gap-2 cursor-pointer focus-visible:ring-2">
                          <Plus className="size-4" />
                          <span>Lançar Primeira Venda</span>
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                calculatedRows.map((row) => {
                  const isDirectPix =
                    row.overPaymentMethod === "pix_direto_agencia" || !row.paid100PctViaOperator;
                  return (
                    <tr
                      key={row.id}
                      className={`hover:bg-muted/20 transition-colors ${
                        row.bookingStatus === "cancelada" ? "bg-destructive/5" : ""
                      }`}
                    >
                    {/* Data & Status */}
                    <td className="py-3 px-3 space-y-1">
                      <Input
                        type="date"
                        value={row.saleDate}
                        onChange={(e) => updateRowField(row.id, "saleDate", e.target.value)}
                        className="h-11 w-36 text-xs font-mono rounded-md px-2"
                      />
                      <div className="flex flex-col gap-1">
                        <Badge
                          variant={
                            row.bookingStatus === "cancelada"
                              ? "destructive"
                              : row.bookingStatus === "emitida"
                                ? "secondary"
                                : "outline"
                          }
                          className="text-xs w-fit"
                        >
                          {row.bookingStatus.toUpperCase()}
                        </Badge>
                        {row.bookingStatus === "cancelada" && !row.deductCommissionOnCancel && (
                          <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                            Comissão mantida (Sem estorno)
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Cliente & Pax */}
                    <td className="py-3 px-3 space-y-1">
                      <Input
                        value={row.clientName}
                        onChange={(e) => updateRowField(row.id, "clientName", e.target.value)}
                        className="h-11 w-48 text-xs font-bold rounded-md px-2"
                      />
                      <div className="flex items-center gap-1 text-muted-foreground">
                        <span>Viajantes:</span>
                        <Input
                          type="number"
                          min={1}
                          value={row.passengersCount}
                          onChange={(e) =>
                            updateRowField(
                              row.id,
                              "passengersCount",
                              Math.max(1, parseInt(e.target.value, 10) || 1),
                            )
                          }
                          className="h-11 w-16 text-xs font-mono rounded-md px-2"
                        />
                      </div>
                    </td>

                    {/* Operadora, ID Pacote & Contrato Assinado */}
                    <td className="py-3 px-3 space-y-1">
                      <div className="flex items-center gap-1">
                        <input
                          list={`operators-list-${row.id}`}
                          value={row.operatorName}
                          onChange={(e) => handleOperatorChangeForRow(row.id, e.target.value)}
                          className="h-11 w-28 rounded-md border border-input bg-background px-2 text-xs font-semibold"
                        />
                        <datalist id={`operators-list-${row.id}`}>
                          {operatorConfigs.map((op) => (
                            <option key={op.operatorName} value={op.operatorName} />
                          ))}
                        </datalist>
                        <Input
                          value={row.operatorPackageCode}
                          onChange={(e) =>
                            updateRowField(row.id, "operatorPackageCode", e.target.value)
                          }
                          className="h-11 w-28 text-xs font-mono rounded-md px-2"
                        />
                      </div>
                      <label className="flex items-center gap-2 text-xs font-medium cursor-pointer pt-1">
                        <input
                          type="checkbox"
                          checked={row.contractSigned}
                          onChange={(e) =>
                            updateRowField(row.id, "contractSigned", e.target.checked)
                          }
                          className="size-4 rounded"
                        />
                        <span>Contrato Assinado</span>
                      </label>
                    </td>

                    {/* Venda Bruta Total (Base para Meta Bruta) */}
                    <td className="py-3 px-3 text-right">
                      <CurrencyField
                        entryMode="free"
                        value={row.grossSaleCents}
                        onChange={(val) =>
                          updateRowField(row.id, "grossSaleCents", val ?? 0)
                        }
                        className="h-11 w-32 text-xs font-mono font-bold text-right rounded-md ml-auto"
                      />
                      <span className="block text-muted-foreground text-xs mt-1">
                        Soma p/ Meta Bruta
                      </span>
                    </td>

                    {/* Valor Tabela Operadora */}
                    <td className="py-3 px-3 text-right">
                      <CurrencyField
                        entryMode="free"
                        value={row.operatorTablePriceCents}
                        onChange={(val) =>
                          updateRowField(row.id, "operatorTablePriceCents", val ?? 0)
                        }
                        className="h-11 w-32 text-xs font-mono text-right rounded-md ml-auto"
                      />
                    </td>

                    {/* Taxas Não Comissionáveis & Valor Líquido (Base de Pagamento da Comissão) */}
                    <td className="py-3 px-3 text-right">
                      <CurrencyField
                        entryMode="free"
                        value={row.taxesAndFeesCents}
                        onChange={(val) =>
                          updateRowField(row.id, "taxesAndFeesCents", val ?? 0)
                        }
                        className="h-11 w-28 text-xs font-mono text-right rounded-md ml-auto"
                      />
                      <strong className="block text-primary font-mono mt-1">
                        Valor Líq: {formatMoney(row.netCommissionableBaseCents)}
                      </strong>
                    </td>

                    {/* Comissão Base da Agência junto à Operadora (% e R$) */}
                    <td className="py-3 px-3 text-right space-y-1">
                      <div className="flex items-center justify-end gap-2">
                        <span className="text-2xs text-muted-foreground">
                          {row.commissionEnabled === false ? "Desativada" : "Ativa"}
                        </span>
                        <Switch
                          aria-label={`Ativar comissão agência para ${row.clientName || "venda"}`}
                          disabled={!isManagerOrOwner}
                          checked={row.commissionEnabled !== false}
                          onCheckedChange={(checked) =>
                            updateRowField(row.id, "commissionEnabled", checked)
                          }
                        />
                      </div>
                      <div className={`flex items-center justify-end gap-1 ${row.commissionEnabled === false ? "opacity-60" : ""}`}>
                        <Input
                          type="number"
                          step="0.5"
                          disabled={!isManagerOrOwner || row.commissionEnabled === false}
                          value={row.baseCommissionPct}
                          onChange={(e) =>
                            updateRowField(
                              row.id,
                              "baseCommissionPct",
                              parseFloat(e.target.value) || 0,
                            )
                          }
                          className="h-11 w-16 text-xs font-mono text-right rounded-md px-2"
                        />
                        <span>%</span>
                      </div>
                      <strong className="block font-mono text-foreground mt-1">
                        {formatMoney(row.baseCommissionGrossCents)}
                      </strong>
                    </td>

                    {/* Over Bruto, Forma de Pagamento (Pix Direto 0% vs Operadora Financiado %) e Over Líquido */}
                    <td className="py-3 px-3 text-right font-mono space-y-1">
                      <div className="flex items-center justify-end gap-2 font-sans">
                        <span className="text-2xs text-muted-foreground">
                          Over {row.overEnabled === false ? "Desativado" : "Ativo"}
                        </span>
                        <Switch
                          aria-label={`Ativar over para ${row.clientName || "venda"}`}
                          disabled={!isManagerOrOwner}
                          checked={row.overEnabled !== false}
                          onCheckedChange={(checked) =>
                            updateRowField(row.id, "overEnabled", checked)
                          }
                        />
                      </div>
                      <div className={`text-muted-foreground ${row.overEnabled === false ? "opacity-60" : ""}`}>
                        Over Bruto:{" "}
                        <strong className="text-foreground">
                          {formatMoney(row.overGrossCents)}
                        </strong>
                      </div>

                      <select
                        value={isDirectPix ? "pix_direto_agencia" : "operadora_financiado"}
                        onChange={(e) => {
                          const mode = e.target.value as
                            | "pix_direto_agencia"
                            | "operadora_financiado";
                          updateRowField(row.id, "overPaymentMethod", mode);
                          updateRowField(
                            row.id,
                            "paid100PctViaOperator",
                            mode === "operadora_financiado",
                          );
                        }}
                        className="h-11 w-48 rounded-md border border-input bg-background px-2 text-xs font-sans font-semibold ml-auto block"
                      >
                        <option value="operadora_financiado">
                          Over na Operadora (Retém %)
                        </option>
                        <option value="pix_direto_agencia">
                          Over Pix / Dinheiro (0% Retenção)
                        </option>
                      </select>

                      {!isDirectPix ? (
                        <div className="flex items-center justify-end gap-1 pt-1">
                          <span className="text-muted-foreground">Ret. Op:</span>
                          <Input
                            type="number"
                            step="0.5"
                            value={row.overRetentionFeePct}
                            onChange={(e) =>
                              updateRowField(
                                row.id,
                                "overRetentionFeePct",
                                parseFloat(e.target.value) || 0,
                              )
                            }
                            className="h-11 w-16 text-xs font-mono text-right rounded-md px-2"
                          />
                          <span>% (-{formatMoney(row.overRetentionDeductionCents)})</span>
                        </div>
                      ) : (
                        <div className="text-xs text-emerald-600 dark:text-emerald-400">
                          Isento de retenção (0%)
                        </div>
                      )}

                      <div className="font-bold text-emerald-600 dark:text-emerald-400">
                        Over Líq: {formatMoney(row.overNetCents)}
                      </div>
                    </td>

                    {/* Receita Total Líquida da Agência */}
                    <td className="py-3 px-3 text-right font-mono">
                      <span className="px-2 py-1 rounded-md bg-primary/10 text-primary font-bold text-sm inline-block">
                        {formatMoney(row.totalAgencyNetCommissionCents)}
                      </span>
                    </td>

                    {/* Vendedor: % sobre Valor Líquido + % sobre Over Líquido */}
                    <td className="py-3 px-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-2xs text-muted-foreground">
                          Comissão Equipe {row.sellerCommissionEnabled === false ? "Desativada" : "Ativa"}
                        </span>
                        <Switch
                          aria-label={`Ativar comissão equipe para ${row.clientName || "venda"}`}
                          disabled={!isManagerOrOwner}
                          checked={row.sellerCommissionEnabled !== false}
                          onCheckedChange={(checked) =>
                            updateRowField(row.id, "sellerCommissionEnabled", checked)
                          }
                        />
                      </div>
                      <select
                        disabled={!isManagerOrOwner}
                        value={row.agentId}
                        onChange={(e) => {
                          if (!isManagerOrOwner) return;
                          const ag = agents.find((a) => a.agentId === e.target.value);
                          if (ag) {
                            updateRowField(row.id, "agentId", ag.agentId);
                            updateRowField(row.id, "agentName", ag.agentName);
                          }
                        }}
                        className="h-11 w-52 rounded-md border border-input bg-background px-2 text-xs font-semibold disabled:opacity-75"
                      >
                        {!row.agentId && <option value="">Selecionar vendedor</option>}
                        {agents.map((ag) => (
                          <option key={ag.agentId} value={ag.agentId}>
                            {ag.agentName}
                          </option>
                        ))}
                      </select>

                      <Badge variant="outline" className="text-xs block w-fit">
                        {row.appliedAgentTierName}
                      </Badge>

                      {/* Linha 1: % sobre o Valor Líquido (1% ou 1.5%) */}
                      <div className="flex items-center gap-1 text-xs">
                        <span className="text-muted-foreground w-20">% s/ Líquido:</span>
                        <Input
                          type="number"
                          step="0.1"
                          disabled={!isManagerOrOwner}
                          value={row.effectiveAgentCommissionPct}
                          onChange={(e) => {
                            if (!isManagerOrOwner) return;
                            updateRowField(
                              row.id,
                              "agentCommissionPctOverride",
                              parseFloat(e.target.value) || 0,
                            );
                          }}
                          className="h-11 w-20 text-xs font-mono text-right rounded-md px-2 disabled:opacity-75"
                        />
                        <span className="font-mono">
                          % = {formatMoney(row.agentBaseCommissionCents)}
                        </span>
                      </div>

                      {/* Linha 2: % própria sobre o Over Líquido */}
                      <div className="flex items-center gap-1 text-xs">
                        <span className="text-muted-foreground w-20">% s/ Over Líq:</span>
                        <Input
                          type="number"
                          step="1"
                          disabled={!isManagerOrOwner}
                          value={row.effectiveAgentOverCommissionPct}
                          onChange={(e) => {
                            if (!isManagerOrOwner) return;
                            updateRowField(
                              row.id,
                              "agentOverCommissionPctOverride",
                              parseFloat(e.target.value) || 0,
                            );
                          }}
                          className="h-11 w-20 text-xs font-mono text-right rounded-md px-2 disabled:opacity-75"
                        />
                        <span className="font-mono">
                          % = {formatMoney(row.agentOverCommissionCents)}
                        </span>
                      </div>

                      <div className="pt-1 border-t border-border/50 flex items-center justify-between font-mono font-bold text-primary">
                        <span>Total Vendedor:</span>
                        <span>{formatMoney(row.agentCommissionTotalCents)}</span>
                      </div>
                    </td>

                    {/* Lucro Líquido da Agência (após Vendedor) */}
                    <td className="py-3 px-3 text-right font-mono">
                      <strong className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                        {formatMoney(row.agencyNetProfitAfterAgentCents)}
                      </strong>
                    </td>

                    {/* Ações Inline (Cancelar/Multa/Carta de Crédito e Arquivar) */}
                    <td className="py-3 px-3 text-right">
                      <div className="flex flex-col gap-1 items-end">
                        {isManagerOrOwner && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setCancelTargetRowId(row.id)}
                              className="h-11 min-h-11 px-3 rounded-md text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2"
                            >
                              <Calculator className="size-3.5 text-warning-strong" />
                              <span>Multa / Crédito / Cancelar</span>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                updateRowField(row.id, "bookingStatus", "arquivada");
                                toast.success("Venda arquivada na planilha.");
                              }}
                              className="h-11 min-h-11 px-3 rounded-md text-xs text-muted-foreground cursor-pointer focus-visible:ring-2"
                            >
                              <Archive className="size-3.5 mr-1" />
                              <span>Arquivar</span>
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              }))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── 2. SIMULADOR DE CANCELAMENTO, MULTA CONTRATUAL, CARTA DE CRÉDITO & PROTEÇÃO DE COMISSÃO ── */}
      {activeCancelRow && cancelSimulation && (
        <div className="p-5 rounded-lg border border-warning/40 bg-warning/5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Badge variant="secondary" className="text-xs font-bold">
                Apuração Contratual de Cancelamento, Carta de Crédito & Financiamento
              </Badge>
              <h3 className="text-base font-bold text-foreground mt-1">
                Reserva #{activeCancelRow.operatorPackageCode} — {activeCancelRow.clientName} ({activeCancelRow.operatorName})
              </h3>
              <p className="text-xs text-muted-foreground">
                Por padrão, multas e cancelamentos não descontam a comissão nem a venda do consultor, a menos que o administrador marque a opção de desconto manual abaixo.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCancelTargetRowId(null)}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Fechar Simulador
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Valor Já Pago à Vista/Entrada (R$)</Label>
              <Input
                type="number"
                value={alreadyPaidReais}
                onChange={(e) => setAlreadyPaidReais(e.target.value)}
                className="h-11 text-xs font-mono rounded-lg bg-background"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Saldo Financiado em Boletos (R$)</Label>
              <Input
                type="number"
                value={remainingFinancedReais}
                onChange={(e) => setRemainingFinancedReais(e.target.value)}
                className="h-11 text-xs font-mono rounded-lg bg-background"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Tarifa Não-Reembolsável Cia/Hotel (R$)</Label>
              <Input
                type="number"
                value={supplierNonRefundableReais}
                onChange={(e) => setSupplierNonRefundableReais(e.target.value)}
                className="h-11 text-xs font-mono rounded-lg bg-background"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Multa Contratual Agência (%)</Label>
              <Input
                type="number"
                value={agencyContractFinePct}
                onChange={(e) => setAgencyContractFinePct(e.target.value)}
                className="h-11 text-xs font-mono rounded-lg bg-background"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Dias Antes do Embarque</Label>
              <Input
                type="number"
                value={daysBeforeDeparture}
                onChange={(e) => setDaysBeforeDeparture(e.target.value)}
                className="h-11 text-xs font-mono rounded-lg bg-background"
              />
            </div>
          </div>

          {/* Controle Explícito do Administrador: Descontar ou Manter Comissão do Vendedor */}
          <div className="p-4 rounded-lg bg-card border border-border flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs font-bold text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(activeCancelRow.deductCommissionOnCancel)}
                onChange={(e) =>
                  updateRowField(
                    activeCancelRow.id,
                    "deductCommissionOnCancel",
                    e.target.checked,
                  )
                }
                className="size-4 rounded"
              />
              <span>
                Descontar / Estornar Comissão do Consultor neste Cancelamento (Exclusivo Administrador)
              </span>
            </label>

            {activeCancelRow.deductCommissionOnCancel ? (
              <div className="flex items-center gap-2 text-xs">
                <span>Valor a descontar da comissão (R$):</span>
                <CurrencyField
                  entryMode="free"
                  allowZero={false}
                  placeholder="Total ou parcial"
                  value={activeCancelRow.managerCommissionClawbackCents ?? undefined}
                  onChange={(val) => {
                    updateRowField(
                      activeCancelRow.id,
                      "managerCommissionClawbackCents",
                      val ?? null,
                    );
                  }}
                  className="h-11 w-36 text-xs font-mono rounded-md"
                />
              </div>
            ) : (
              <Badge variant="secondary" className="text-xs">
                Regra Padrão Ativa: Cancelamento/Multa NÃO afeta a comissão do consultor ({formatMoney(activeCancelRow.agentCommissionTotalCents)})
              </Badge>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-card border border-border">
              <span className="text-xs text-muted-foreground block">Total Retenções + Multas</span>
              <strong className="text-base font-black text-destructive font-mono">
                {formatMoney(cancelSimulation.totalPenaltiesAndRetentionsCents)}
              </strong>
            </div>
            <div className="p-3 rounded-lg bg-card border border-border">
              <span className="text-xs text-muted-foreground block">Carta de Crédito na Operadora</span>
              <strong className="text-base font-bold text-primary font-mono">
                {formatMoney(cancelSimulation.operatorCreditLetterCents)}
              </strong>
            </div>
            <div className="p-3 rounded-lg bg-card border border-border">
              <span className="text-xs text-muted-foreground block">Reembolso em Espécie</span>
              <strong className="text-base font-bold text-foreground font-mono">
                {formatMoney(cancelSimulation.netCashRefundToClientCents)}
              </strong>
            </div>
            <div className="p-3 rounded-lg bg-card border border-border">
              <span className="text-xs text-muted-foreground block">Status do Financiamento</span>
              <strong className="text-xs font-bold text-warning-strong  block mt-1">
                {cancelSimulation.clientMustKeepPayingFinancing
                  ? "OBRIGAÇÃO ATIVA: Cliente continua pagando o financiamento"
                  : "Quitado / Conciliado"}
              </strong>
            </div>
          </div>

          <div className="p-4 rounded-lg bg-card border border-border space-y-3">
            <pre className="text-xs font-mono whitespace-pre-wrap text-foreground leading-relaxed">
              {cancelSimulation.formalStatementPt}
            </pre>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  navigator.clipboard?.writeText(cancelSimulation.formalStatementPt);
                  toast.success("Extrato formal de cancelamento/crédito copiado!");
                }}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
              >
                <Copy className="size-4" />
                <span>Copiar Extrato para Enviar ao Cliente</span>
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  updateRowField(activeCancelRow.id, "bookingStatus", "cancelada");
                  toast.success(
                    activeCancelRow.deductCommissionOnCancel
                      ? "Venda marcada como Cancelada com desconto manual aplicado na comissão."
                      : "Venda marcada como Cancelada (comissão do consultor preservada integralmente)!",
                  );
                }}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 cursor-pointer"
              >
                <XCircle className="size-4" />
                <span>Confirmar Cancelamento / Emitir Carta de Crédito</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── 3. CONFIGURADOR EDITÁVEL DE FAIXAS DE META POR AGENTE (META NO BRUTO -> PAGA NO LÍQUIDO + % OVER) ── */}
      <div className="p-5 rounded-lg border border-border bg-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Award className="size-4 text-primary" />
              <h3 className="text-sm font-bold text-foreground">
                Metas Escalonadas Personalizáveis por Consultor (Meta por Faturamento Bruto → Paga sobre o Valor Líquido + % Over Líquido)
              </h3>
            </div>
            <p className="text-xs text-muted-foreground">
              Edite livremente os limites de cada faixa (ex.: até R$ 99.999,99 Bruto = 1% sobre o Líquido; R$ 100.000,00+ Bruto = 1,5% sobre o Líquido) e o percentual do Over Líquido (padrão 30%).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {agents.map((ag, agIdx) => (
            <div key={ag.agentId} className="p-4 rounded-lg border border-border bg-muted/15 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-foreground">{ag.agentName}</h4>
                  <p className="text-xs text-muted-foreground">
                    Faturamento Bruto Acumulado no Mês (Base da Meta):{" "}
                    <strong className="text-primary font-mono">
                      {formatMoney(ag.currentMonthAgencyRevenueCents)}
                    </strong>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Base Apurada (Servidor):</span>
                  <Badge variant="outline" className="font-mono text-xs tabular-nums">
                    {formatMoney(ag.currentMonthAgencyRevenueCents)}
                  </Badge>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 py-2 border-y border-border/50">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-2xs text-muted-foreground">Comissão</span>
                  <Switch
                    disabled={!isManagerOrOwner}
                    checked={ag.isCommissionEnabled !== false}
                    onCheckedChange={(checked) => {
                      const next = agents.map((item, idx) =>
                        idx === agIdx ? { ...item, isCommissionEnabled: checked } : item,
                      );
                      setAgents(next);
                      persistChanges(undefined, next);
                    }}
                  />
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-2xs text-muted-foreground">Base</span>
                  <Switch
                    disabled={!isManagerOrOwner || ag.isCommissionEnabled === false}
                    checked={ag.isCommissionEnabled !== false && ag.baseCommissionEnabled !== false}
                    onCheckedChange={(checked) => {
                      const next = agents.map((item, idx) =>
                        idx === agIdx ? { ...item, baseCommissionEnabled: checked } : item,
                      );
                      setAgents(next);
                      persistChanges(undefined, next);
                    }}
                  />
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-2xs text-muted-foreground">Over</span>
                  <Switch
                    disabled={!isManagerOrOwner || ag.isCommissionEnabled === false}
                    checked={ag.isCommissionEnabled !== false && ag.overCommissionEnabled !== false}
                    onCheckedChange={(checked) => {
                      const next = agents.map((item, idx) =>
                        idx === agIdx ? { ...item, overCommissionEnabled: checked } : item,
                      );
                      setAgents(next);
                      persistChanges(undefined, next);
                    }}
                  />
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-2xs text-muted-foreground">Faixas</span>
                  <Switch
                    disabled={!isManagerOrOwner || ag.isCommissionEnabled === false}
                    checked={ag.isCommissionEnabled !== false && ag.tiersEnabled !== false}
                    onCheckedChange={(checked) => {
                      const next = agents.map((item, idx) =>
                        idx === agIdx ? { ...item, tiersEnabled: checked } : item,
                      );
                      setAgents(next);
                      persistChanges(undefined, next);
                    }}
                  />
                </div>
              </div>

              <div className="space-y-2">
                {ag.tiers.map((tier, tIdx) => {
                  const isCurrent =
                    ag.currentMonthAgencyRevenueCents >= tier.minMonthlyRevenueCents &&
                    (tier.maxMonthlyRevenueCents == null ||
                      ag.currentMonthAgencyRevenueCents <= tier.maxMonthlyRevenueCents);
                  return (
                    <div
                      key={tIdx}
                      className={`p-3 rounded-lg border space-y-2 text-xs ${
                        isCurrent
                          ? "border-primary bg-primary/10"
                          : "border-border/60 bg-card"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Switch
                          aria-label={`Ativar faixa ${tier.tierName}`}
                          disabled={!isManagerOrOwner || ag.isCommissionEnabled === false}
                          checked={tier.isActive !== false}
                          onCheckedChange={(checked) => {
                            if (!isManagerOrOwner) return;
                            const next = agents.map((item, idx) =>
                              idx === agIdx
                                ? {
                                    ...item,
                                    tiers: item.tiers.map((t, i) =>
                                      i === tIdx ? { ...t, isActive: checked } : t,
                                    ),
                                  }
                                : item,
                            );
                            setAgents(next);
                            persistChanges(undefined, next);
                          }}
                        />
                        <Input
                          disabled={!isManagerOrOwner}
                          value={tier.tierName}
                          onChange={(e) => {
                            if (!isManagerOrOwner) return;
                            setAgents((prev) =>
                              prev.map((item, idx) =>
                                idx === agIdx
                                  ? {
                                      ...item,
                                      tiers: item.tiers.map((t, i) =>
                                        i === tIdx ? { ...t, tierName: e.target.value } : t,
                                      ),
                                    }
                                  : item,
                              ),
                            );
                          }}
                          className="h-11 flex-1 min-w-44 text-xs font-bold rounded-md px-2 bg-background disabled:opacity-75"
                        />
                        {isCurrent && (
                          <Badge variant="secondary" className="text-xs font-bold">
                            Faixa Ativa no Mês
                          </Badge>
                        )}
                        {isManagerOrOwner && ag.tiers.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() =>
                              setAgents((prev) =>
                                prev.map((item, idx) =>
                                  idx === agIdx
                                    ? {
                                        ...item,
                                        tiers: item.tiers.filter((_, i) => i !== tIdx),
                                      }
                                    : item,
                                ),
                              )
                            }
                            className="size-11 min-h-11 min-w-11 p-0 text-destructive cursor-pointer focus-visible:ring-2"
                            title="Remover faixa"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        )}
                      </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">De Bruto (R$)</Label>
                          <CurrencyField
                            entryMode="free"
                            disabled={!isManagerOrOwner}
                            value={tier.minMonthlyRevenueCents}
                            onChange={(val) => {
                              if (!isManagerOrOwner) return;
                              const cents = val ?? 0;
                              setAgents((prev) =>
                                prev.map((item, idx) =>
                                  idx === agIdx
                                    ? {
                                        ...item,
                                        tiers: item.tiers.map((t, i) =>
                                          i === tIdx ? { ...t, minMonthlyRevenueCents: cents } : t,
                                        ),
                                      }
                                    : item,
                                ),
                              );
                            }}
                            className="h-11 text-xs font-mono rounded-md bg-background disabled:opacity-75"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">Até Bruto (R$)</Label>
                          <CurrencyField
                            entryMode="free"
                            allowZero={false}
                            disabled={!isManagerOrOwner}
                            placeholder="Sem teto"
                            value={tier.maxMonthlyRevenueCents ?? undefined}
                            onChange={(val) => {
                              if (!isManagerOrOwner) return;
                              const cents = val ?? null;
                              setAgents((prev) =>
                                prev.map((item, idx) =>
                                  idx === agIdx
                                    ? {
                                        ...item,
                                        tiers: item.tiers.map((t, i) =>
                                          i === tIdx ? { ...t, maxMonthlyRevenueCents: cents } : t,
                                        ),
                                      }
                                    : item,
                                ),
                              );
                            }}
                            className="h-11 text-xs font-mono rounded-md bg-background disabled:opacity-75"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">% s/ Líquido</Label>
                          <Input
                            type="number"
                            step="0.1"
                            disabled={!isManagerOrOwner}
                            value={tier.commissionPct}
                            onChange={(e) => {
                              if (!isManagerOrOwner) return;
                              const pct = parseFloat(e.target.value) || 0;
                              setAgents((prev) =>
                                prev.map((item, idx) =>
                                  idx === agIdx
                                    ? {
                                        ...item,
                                        tiers: item.tiers.map((t, i) =>
                                          i === tIdx ? { ...t, commissionPct: pct } : t,
                                        ),
                                      }
                                    : item,
                                ),
                              );
                            }}
                            className="h-11 text-xs font-mono font-bold rounded-md px-2 bg-background disabled:opacity-75"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">% s/ Over Líq.</Label>
                          <Input
                            type="number"
                            step="1"
                            disabled={!isManagerOrOwner}
                            value={tier.overCommissionPct ?? 30}
                            onChange={(e) => {
                              if (!isManagerOrOwner) return;
                              const overPct = parseFloat(e.target.value) || 0;
                              setAgents((prev) =>
                                prev.map((item, idx) =>
                                  idx === agIdx
                                    ? {
                                        ...item,
                                        tiers: item.tiers.map((t, i) =>
                                          i === tIdx ? { ...t, overCommissionPct: overPct } : t,
                                        ),
                                      }
                                    : item,
                                ),
                              );
                            }}
                            className="h-11 text-xs font-mono font-bold rounded-md px-2 bg-background disabled:opacity-75"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}

                {isManagerOrOwner && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      const next = agents.map((item, idx) =>
                        idx === agIdx
                          ? {
                              ...item,
                              tiers: [
                                ...item.tiers,
                                {
                                  tierName: `Faixa ${item.tiers.length + 1}`,
                                  minMonthlyRevenueCents: 0,
                                  maxMonthlyRevenueCents: null,
                                  commissionPct: 0,
                                  overCommissionPct: 0,
                                  bonusFixedCents: 0,
                                },
                              ],
                            }
                          : item,
                      );
                      setAgents(next);
                      persistChanges(undefined, next);
                    }}
                    className="h-11 min-h-11 w-full rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                  >
                    <Plus className="size-4" />
                    <span>Adicionar Nova Faixa de Meta para {ag.agentName}</span>
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <section className="pt-4 border-t border-border/60 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">
            Políticas de Cancelamento
          </h3>
          {isManagerOrOwner && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const nextPolicies: AgencyCancellationPolicyConfig[] = [
                  ...cancellationPolicies,
                  {
                    policyName: `Política ${cancellationPolicies.length + 1}`,
                    isDefault: cancellationPolicies.length === 0,
                    freeCancellationWindowDays: 7,
                    anacRegretHours: 24,
                    anacMinAdvanceDays: 7,
                    defaultFinePct: 0,
                    fineTiers: [],
                    allowOperatorCreditConversion: true,
                    creditValidityMonths: 12,
                    contractClausesTemplate: "",
                    reschedulingPolicyText: "",
                  },
                ];
                setCancellationPolicies(nextPolicies);
                persistChanges(undefined, undefined, undefined, nextPolicies);
              }}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="size-4" />
              <span>Nova Política</span>
            </Button>
          )}
        </div>

        {cancellationPolicies.length === 0 ? (
          <div className="p-6 rounded-lg border border-dashed border-border text-center text-xs text-muted-foreground">
            Nenhuma política de cancelamento cadastrada.
          </div>
        ) : (
          <div className="space-y-4">
            {cancellationPolicies.map((pol, pIdx) => (
              <div key={pIdx} className="p-4 rounded-lg border border-border bg-muted/15 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Input
                    disabled={!isManagerOrOwner}
                    value={pol.policyName}
                    placeholder="Nome da Política (ex.: Nacional Terrestre / Internacional Aéreo)"
                    onChange={(e) => {
                      const next = cancellationPolicies.map((item, idx) =>
                        idx === pIdx ? { ...item, policyName: e.target.value } : item,
                      );
                      setCancellationPolicies(next);
                      persistChanges(undefined, undefined, undefined, next);
                    }}
                    className="h-11 flex-1 min-w-52 text-xs font-bold rounded-md px-3 bg-background"
                  />
                  {isManagerOrOwner && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        const next = cancellationPolicies.filter((_, idx) => idx !== pIdx);
                        setCancellationPolicies(next);
                        persistChanges(undefined, undefined, undefined, next);
                      }}
                      className="size-11 min-h-11 min-w-11 p-0 text-destructive cursor-pointer"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <Label className="text-2xs text-muted-foreground">Multa Padrão (%)</Label>
                    <Input
                      type="number"
                      step="0.5"
                      disabled={!isManagerOrOwner}
                      value={pol.defaultFinePct}
                      onChange={(e) => {
                        const next = cancellationPolicies.map((item, idx) =>
                          idx === pIdx ? { ...item, defaultFinePct: parseFloat(e.target.value) || 0 } : item,
                        );
                        setCancellationPolicies(next);
                        persistChanges(undefined, undefined, undefined, next);
                      }}
                      className="h-11 text-xs font-mono rounded-md px-2 bg-background"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-2xs text-muted-foreground">Prazo Livre CDC (Dias)</Label>
                    <Input
                      type="number"
                      disabled={!isManagerOrOwner}
                      value={pol.freeCancellationWindowDays}
                      onChange={(e) => {
                        const next = cancellationPolicies.map((item, idx) =>
                          idx === pIdx
                            ? { ...item, freeCancellationWindowDays: parseInt(e.target.value, 10) || 0 }
                            : item,
                        );
                        setCancellationPolicies(next);
                        persistChanges(undefined, undefined, undefined, next);
                      }}
                      className="h-11 text-xs font-mono rounded-md px-2 bg-background"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-2xs text-muted-foreground">Validade Crédito (Meses)</Label>
                    <Input
                      type="number"
                      disabled={!isManagerOrOwner}
                      value={pol.creditValidityMonths}
                      onChange={(e) => {
                        const next = cancellationPolicies.map((item, idx) =>
                          idx === pIdx ? { ...item, creditValidityMonths: parseInt(e.target.value, 10) || 0 } : item,
                        );
                        setCancellationPolicies(next);
                        persistChanges(undefined, undefined, undefined, next);
                      }}
                      className="h-11 text-xs font-mono rounded-md px-2 bg-background"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-2xs text-muted-foreground">Regra ANAC (Horas)</Label>
                    <Input
                      type="number"
                      disabled={!isManagerOrOwner}
                      value={pol.anacRegretHours}
                      onChange={(e) => {
                        const next = cancellationPolicies.map((item, idx) =>
                          idx === pIdx ? { ...item, anacRegretHours: parseInt(e.target.value, 10) || 0 } : item,
                        );
                        setCancellationPolicies(next);
                        persistChanges(undefined, undefined, undefined, next);
                      }}
                      className="h-11 text-xs font-mono rounded-md px-2 bg-background"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-2xs text-muted-foreground">
                    Cláusulas Contratuais de Cancelamento / Remarcação (Editável pela Agência)
                  </Label>
                  <Textarea
                    rows={3}
                    disabled={!isManagerOrOwner}
                    placeholder="Digite as cláusulas contratuais personalizadas da agência para cancelamento, no-show, retenção tarifária e carta de crédito..."
                    value={pol.contractClausesTemplate}
                    onChange={(e) => {
                      const next = cancellationPolicies.map((item, idx) =>
                        idx === pIdx ? { ...item, contractClausesTemplate: e.target.value } : item,
                      );
                      setCancellationPolicies(next);
                      persistChanges(undefined, undefined, undefined, next);
                    }}
                    className="text-xs rounded-lg bg-background"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
