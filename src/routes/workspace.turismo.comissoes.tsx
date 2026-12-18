import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";
import { formatMoney, parseReaisToCents } from "@/lib/money";
import { CurrencyField } from "@/components/ui/currency-field";
import {
  CANONICAL_TRAVEL_OPERATORS,
  NON_COMMISSIONABLE_FEE_TYPES,
  OVER_DEDUCTION_TYPES,
  INTERNAL_COST_TYPES,
  SUPPLIER_ITEM_CATEGORIES,
  SETTLEMENT_METHODS,
  RECEIVABLE_STATUSES,
  INVOICE_STATUSES,
  calculateSaleFinancials,
  type NonCommissionableFeeItem,
  type OverDeductionItem,
  type InternalCostItem,
  type SupplierBreakdownItem,
} from "@/lib/travel/sale-financial-calculator";
import {
  listTravelSaleFinancialSheets,
  upsertTravelSaleFinancialSheet,
} from "@/services/travel-financials.functions";
import { reconcileOperatorReceivableFn } from "@/services/travel-operator-billing.functions";
import {
  getAgencySalesAnalyticsDashboardFn,
  listStoreSalesAgentsFn,
  recalculateMonthCommissionsFn,
} from "@/services/travel-commissions-unified.functions";
import { createOffPayrollAwardReceiptFn } from "@/services/travel-commission-payouts.functions";
import {
  listTaxShieldEntries,
  listMonthlyClosings,
  closeMonthlyCompetence,
  recordTaxShieldEntry,
} from "@/services/travel-continuous-flow.functions";
import { InlineSalesSpreadsheetAndGoalsPanel } from "@/components/tourism/InlineSalesSpreadsheetAndGoalsPanel";
import { OperatorBillingPanel } from "@/components/tourism/OperatorBillingPanel";
import {
  CommissionAwardReceiptModal,
  type OffPayrollReceiptRecord,
} from "@/components/tourism/CommissionAwardReceiptModal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  DollarSign,
  TrendingUp,
  Clock,
  CheckCircle2,
  Building2,
  FileText,
  Plus,
  Trash2,
  Calculator,
  Receipt,
  ShieldCheck,
  Search,
  AlertCircle,
  SlidersHorizontal,
  X,
  Layers,
  Percent,
  Wallet,
  History,
  Edit3,
  RefreshCw,
  BarChart3,
} from "lucide-react";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { CommercialPoliciesPanel } from "@/components/commercial/commercial-governance-drawer";
import {
  DEFAULT_STORE_COMMERCIAL_POLICY,
  type StoreCommercialPolicy,
} from "@/lib/commercial/commercial-policies";
import { getCommercialGovernanceConfigFn } from "@/services/commercial-policies.functions";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";

export const Route = createFileRoute("/workspace/turismo/comissoes")({
  staleTime: 60_000,
  gcTime: 300_000,
  loader: async () => {
    try {
      const sheets = await listTravelSaleFinancialSheets({ data: {} });
      return { initialSheets: sheets };
    } catch (error) {
      console.error("[loader:/workspace/turismo/comissoes]", error);
      throw error;
    }
  },
  component: () => (
    <NicheOperationalGuard
      targetNiche="tourism"
      toolTitle="Comissões & Fichas Financeiras"
      toolDescription="O módulo de comissões, over e repasses de operadoras é exclusivo para agências de turismo."
    >
      <TravelSalesFinancialCompositionPage />
    </NicheOperationalGuard>
  ),
  errorComponent: FinancialSheetsError,
});

function FinancialSheetsError({ reset }: { reset: () => void }) {
  const router = useRouter();
  return (
    <div className="p-4 space-y-4" role="alert">
      <p className="text-sm text-foreground">Não foi possível carregar as comissões.</p>
      <Button className="h-11 min-h-11 focus-visible:ring-2" onClick={() => {
        void router.invalidate().then(reset).catch(() => toast.error("Não foi possível atualizar as comissões."));
      }}>Tentar novamente</Button>
    </div>
  );
}

interface SaleFinancialRecord {
  id: string;
  internal_code: string;
  client_name: string;
  client_document?: string;
  seller_name: string;
  agency_unit: string;
  primary_operator: string;
  locator_code: string;
  destination: string;
  sale_date: string;
  departure_date?: string;
  return_date?: string;
  booking_status: "rascunho" | "confirmada" | "emitida" | "em_viagem" | "concluida" | "cancelada";

  gross_sale_cents: number;
  non_commissionable_cents: number;
  net_sale_cents: number;
  non_commissionable_fees: NonCommissionableFeeItem[];

  commission_mode: "amount" | "percentage";
  commission_base_type: "net_sale" | "gross_sale" | "custom";
  commission_custom_base_cents: number;
  commission_percentage: number;
  commission_calculated_cents: number;
  commission_override_cents: number | null;
  commission_final_cents: number;
  commission_notes?: string;

  over_mode: "amount" | "percentage";
  over_percentage: number;
  over_gross_cents: number;
  over_deductions_cents: number;
  over_deductions: OverDeductionItem[];
  over_net_calculated_cents: number;
  over_net_override_cents: number | null;
  over_net_final_cents: number;

  agency_revenue_cents: number;
  internal_costs_cents: number;
  internal_costs: InternalCostItem[];
  net_result_cents: number;
  margin_on_sale_pct: number;
  margin_on_revenue_pct: number;
  discount_from_table_cents?: number;
  supplier_funded_discount_cents?: number;
  agency_funded_discount_cents?: number;
  agent_funded_discount_cents?: number;
  fare_pricing_mode?: string;
  pricing_source?: string;
  commercial_policy_status?: string;

  settlement_method:
    | "fatura_abatida"
    | "comissao_balcao_a_vista"
    | "abatimento_saldo_devedor"
    | "deposito_bancario"
    | "pix"
    | "credito_operadora"
    | "cartao_virtual"
    | "misto";
  expected_receipt_cents: number;
  received_cents: number;
  expected_receipt_date?: string;
  actual_receipt_date?: string;
  receivable_status: "a_receber" | "parcialmente_recebido" | "recebido" | "divergencia" | "cancelado";
  supplier_items: SupplierBreakdownItem[];

  invoice_status: "nao_necessaria" | "pendente" | "solicitar" | "solicitada" | "emitida" | "recebida";
  invoice_number?: string;
  invoice_amount_cents?: number | null;
  invoice_issue_date?: string;
  invoice_issuer?: string;
  invoice_recipient?: string;
  invoice_notes?: string;

  general_notes?: string;
  audit_logs?: Array<{
    id: string;
    actor_name: string;
    action_type: string;
    new_value: string;
    reason?: string;
    created_at: string;
  }>;
}

function TravelSalesFinancialCompositionPage() {
  const { initialSheets } = (Route.useLoaderData?.() as any) || {};
  const [sheets, setSheets] = useState<SaleFinancialRecord[]>(
    Array.isArray(initialSheets) ? initialSheets : []
  );
  const [activeTab, setActiveTab] = useState("operacoes");
  const [competenceMonth, setCompetenceMonth] = useState(
    () => `${new Date().getUTCFullYear()}-${String(new Date().getUTCMonth() + 1).padStart(2, "0")}`,
  );
  const [agencyAnalytics, setAgencyAnalytics] = useState<Awaited<
    ReturnType<typeof getAgencySalesAnalyticsDashboardFn>
  > | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<OffPayrollReceiptRecord | null>(null);

  // REG-07: Blindagem Tributária (Tax Shield) & Fechamento Mensal
  const [taxShieldEntries, setTaxShieldEntries] = useState<any[]>([]);
  const [monthlyClosings, setMonthlyClosings] = useState<any[]>([]);
  const [loadingTaxShield, setLoadingTaxShield] = useState(false);
  const [taxShieldLoaded, setTaxShieldLoaded] = useState(false);
  const [isClosingMonth, setIsClosingMonth] = useState(false);
  const [taxShieldModalOpen, setTaxShieldModalOpen] = useState(false);
  const [isSavingTaxShield, setIsSavingTaxShield] = useState(false);
  const [tsForm, setTsForm] = useState({
    entryCode: "",
    operatorName: "",
    operatorLocator: "",
    clientName: "",
    grossBrl: "",
    operatorCostBrl: "",
    taxRatePct: "6",
  });

  const loadTaxShieldAndClosings = async () => {
    setLoadingTaxShield(true);
    try {
      const [entriesRes, closingsRes] = await Promise.all([
        listTaxShieldEntries({ data: {} }),
        listMonthlyClosings(),
      ]);
      setTaxShieldEntries(Array.isArray(entriesRes) ? entriesRes : []);
      setMonthlyClosings(Array.isArray(closingsRes) ? closingsRes : []);
      setTaxShieldLoaded(true);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao carregar blindagem tributária.");
    } finally {
      setLoadingTaxShield(false);
    }
  };

  const handleCloseCompetenceMonth = async () => {
    const normalized = `${competenceMonth}-01`;
    setIsClosingMonth(true);
    try {
      await closeMonthlyCompetence({ data: { competenceMonth: normalized } });
      toast.success(`Competência ${competenceMonth} fechada com sucesso.`);
      await loadTaxShieldAndClosings();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao travar competência.");
    } finally {
      setIsClosingMonth(false);
    }
  };

  const handleRecordTaxShieldEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const grossCents = parseReaisToCents(tsForm.grossBrl, true) ?? 0;
    const costCents = parseReaisToCents(tsForm.operatorCostBrl, true) ?? 0;
    const takeRateCents = Math.max(0, grossCents - costCents);
    const parsedTaxRate = Number(tsForm.taxRatePct.replace(",", "."));
    const taxRate = Number.isFinite(parsedTaxRate) && parsedTaxRate >= 0 ? parsedTaxRate : 0;
    if (!tsForm.entryCode.trim() || !tsForm.operatorName.trim() || !tsForm.operatorLocator.trim() || !tsForm.clientName.trim()) {
      toast.error("Preencha código, operadora, localizador e cliente.");
      return;
    }
    setIsSavingTaxShield(true);
    try {
      await recordTaxShieldEntry({
        data: {
          entryCode: tsForm.entryCode.trim(),
          operatorName: tsForm.operatorName.trim(),
          operatorLocator: tsForm.operatorLocator.trim(),
          clientName: tsForm.clientName.trim(),
          grossOperatorVolumeCents: grossCents,
          operatorCostCents: costCents,
          agencyGrossTakeRateCents: takeRateCents,
          taxableServiceBaseCents: takeRateCents,
          projectedTaxRatePct: taxRate,
          invoiceStatus: "pending",
        },
      });
      toast.success("Lançamento de blindagem fiscal registrado.");
      setTaxShieldModalOpen(false);
      setTsForm({ entryCode: "", operatorName: "", operatorLocator: "", clientName: "", grossBrl: "", operatorCostBrl: "", taxRatePct: "6" });
      await loadTaxShieldAndClosings();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao registrar lançamento fiscal.");
    } finally {
      setIsSavingTaxShield(false);
    }
  };

  // Filtros Gerenciais
  const [competenceFilter, setCompetenceFilter] = useState<string>("");
  const [operatorFilter, setOperatorFilter] = useState<string>("ALL");
  const [receivableFilter, setReceivableFilter] = useState<string>("ALL");
  const [invoiceFilter, setInvoiceFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Modal de Edição / Criação dos 8 Blocos
  const [isSheetModalOpen, setIsSheetModalOpen] = useState(false);
  const [editingSheetId, setEditingSheetId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [storePolicy, setStorePolicy] = useState<StoreCommercialPolicy>(
    DEFAULT_STORE_COMMERCIAL_POLICY,
  );

  useEffect(() => {
    let cancelled = false;
    getCommercialGovernanceConfigFn({ data: {} })
      .then((res) => {
        if (!cancelled && res?.policy) setStorePolicy(res.policy);
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, []);

  // Estado dos 8 Blocos no Formulário
  const [internalCode, setInternalCode] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientDocument, setClientDocument] = useState("");
  const [sellerProfileId, setSellerProfileId] = useState<string>("");
  const [sellerName, setSellerName] = useState("");
  const [leadOriginChannel, setLeadOriginChannel] = useState<string>("whatsapp");
  const [salesAgents, setSalesAgents] = useState<Array<{ profileId: string; name: string; role: string }>>([]);
  const [agencyUnit, setAgencyUnit] = useState("Matriz");
  const [primaryOperator, setPrimaryOperator] = useState("");
  const [locatorCode, setLocatorCode] = useState("");
  const [destination, setDestination] = useState("");
  const [saleDate, setSaleDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [departureDate, setDepartureDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [bookingStatus, setBookingStatus] = useState<SaleFinancialRecord["booking_status"]>("confirmada");

  // Bloco 1: Composição da Venda
  const [grossSaleReais, setGrossSaleReais] = useState("");
  const [operatorTablePriceReais, setOperatorTablePriceReais] = useState("");
  const [supplierFundedDiscountReais, setSupplierFundedDiscountReais] = useState("0");
  const [agencyFundedDiscountReais, setAgencyFundedDiscountReais] = useState("0");
  const [agentFundedDiscountReais, setAgentFundedDiscountReais] = useState("0");
  const [nonCommissionableDirectReais, setNonCommissionableDirectReais] = useState("0");
  const [nonCommissionableFees, setNonCommissionableFees] = useState<NonCommissionableFeeItem[]>([]);

  // Bloco 2: Comissão
  const [commissionEnabled, setCommissionEnabled] = useState(true);
  const [overEnabled, setOverEnabled] = useState(true);
  const [sellerCommissionEnabled, setSellerCommissionEnabled] = useState(true);
  const [lockManualEdits, setLockManualEdits] = useState(true);
  const [commissionMode, setCommissionMode] = useState<"percentage" | "amount">("percentage");
  const [commissionBaseType, setCommissionBaseType] = useState<"net_sale" | "gross_sale" | "custom">("net_sale");
  const [commissionCustomBaseReais, setCommissionCustomBaseReais] = useState("0");
  const [commissionPercentage, setCommissionPercentage] = useState("0");
  const [commissionAmountReais, setCommissionAmountReais] = useState("0");
  const [commissionOverrideReais, setCommissionOverrideReais] = useState("");
  const [commissionNotes, setCommissionNotes] = useState("");

  // Bloco 3: Over
  const [overMode, setOverMode] = useState<"amount" | "percentage">("amount");
  const [overPercentage, setOverPercentage] = useState("0");
  const [overGrossReais, setOverGrossReais] = useState("0");
  const [overDeductions, setOverDeductions] = useState<OverDeductionItem[]>([]);
  const [overNetOverrideReais, setOverNetOverrideReais] = useState("");

  // Bloco 5: Custos Internos
  const [internalCosts, setInternalCosts] = useState<InternalCostItem[]>([]);

  // Bloco 7: Recebimento e Múltiplos Fornecedores
  const [settlementMethod, setSettlementMethod] = useState<SaleFinancialRecord["settlement_method"]>("fatura_abatida");
  const [receivedReais, setReceivedReais] = useState("0");
  const [expectedReceiptDate, setExpectedReceiptDate] = useState("");
  const [actualReceiptDate, setActualReceiptDate] = useState("");
  const [receivableStatus, setReceivableStatus] = useState<SaleFinancialRecord["receivable_status"]>("a_receber");
  const [supplierItems, setSupplierItems] = useState<SupplierBreakdownItem[]>([]);

  // Bloco 8: Nota Fiscal e Auditoria
  const [invoiceStatus, setInvoiceStatus] = useState<SaleFinancialRecord["invoice_status"]>("solicitar");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceRecipient, setInvoiceRecipient] = useState("");
  const [invoiceIssueDate, setInvoiceIssueDate] = useState("");
  const [invoiceNotes, setInvoiceNotes] = useState("");
  const [generalNotes, setGeneralNotes] = useState("");
  const [auditReason, setAuditReason] = useState("");

  // Cálculo em Tempo Real no Editor dos 8 Blocos
  const liveCalc = useMemo(() => {
    const grossCents = parseReaisToCents(grossSaleReais, true) ?? 0;
    const directFeeCents = parseReaisToCents(nonCommissionableDirectReais, true) ?? 0;
    const customBaseCents = parseReaisToCents(commissionCustomBaseReais, true) ?? 0;
    const commAmountCents = parseReaisToCents(commissionAmountReais, true) ?? 0;
    const commOverride =
      commissionOverrideReais.trim() !== ""
        ? (parseReaisToCents(commissionOverrideReais, true) ?? 0)
        : null;

    const overGrossCents = parseReaisToCents(overGrossReais, true) ?? 0;
    const overOverride =
      overNetOverrideReais.trim() !== ""
        ? (parseReaisToCents(overNetOverrideReais, true) ?? 0)
        : null;

    return calculateSaleFinancials({
      gross_sale_cents: grossCents,
      non_commissionable_cents_direct: directFeeCents,
      non_commissionable_fees: nonCommissionableFees,
      commission_mode: commissionMode,
      commission_base_type: commissionBaseType,
      commission_custom_base_cents: customBaseCents,
      commission_percentage: commissionEnabled ? (parseFloat(commissionPercentage.replace(",", ".")) || 0) : 0,
      commission_amount_cents: commissionEnabled ? commAmountCents : 0,
      commission_override_cents: commissionEnabled ? commOverride : null,
      over_mode: overMode,
      over_percentage: overEnabled ? (parseFloat(overPercentage.replace(",", ".")) || 0) : 0,
      over_gross_cents: overEnabled ? overGrossCents : 0,
      over_deductions: overEnabled ? overDeductions : [],
      over_net_override_cents: overEnabled ? overOverride : null,
      internal_costs: internalCosts,
    });
  }, [
    grossSaleReais,
    nonCommissionableDirectReais,
    nonCommissionableFees,
    commissionEnabled,
    overEnabled,
    commissionMode,
    commissionBaseType,
    commissionCustomBaseReais,
    commissionPercentage,
    commissionAmountReais,
    commissionOverrideReais,
    overMode,
    overPercentage,
    overGrossReais,
    overDeductions,
    overNetOverrideReais,
    internalCosts,
  ]);

  const filteredSheets = useMemo(() => {
    return sheets.filter((s) => {
      if (competenceFilter && String(s.sale_date || "").slice(0, 7) !== competenceFilter) return false;
      if (operatorFilter !== "ALL" && s.primary_operator !== operatorFilter) return false;
      if (receivableFilter !== "ALL" && s.receivable_status !== receivableFilter) return false;
      if (invoiceFilter !== "ALL" && s.invoice_status !== invoiceFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          s.client_name.toLowerCase().includes(q) ||
          s.locator_code.toLowerCase().includes(q) ||
          s.internal_code.toLowerCase().includes(q) ||
          s.destination.toLowerCase().includes(q) ||
          s.seller_name.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [sheets, competenceFilter, operatorFilter, receivableFilter, invoiceFilter, searchQuery]);

  // Totais Executivos Consolidados
  const totals = useMemo(() => {
    return filteredSheets.reduce(
      (acc, s) => {
        acc.grossSale += s.gross_sale_cents || 0;
        acc.nonCommissionable += s.non_commissionable_cents || 0;
        acc.netSale += s.net_sale_cents || 0;
        acc.commission += s.commission_final_cents || 0;
        acc.overNet += s.over_net_final_cents || 0;
        acc.agencyRevenue += s.agency_revenue_cents || 0;
        acc.internalCosts += s.internal_costs_cents || 0;
        acc.netResult += s.net_result_cents || 0;
        acc.expectedReceipt += s.expected_receipt_cents || 0;
        acc.received += s.received_cents || 0;
        return acc;
      },
      {
        grossSale: 0,
        nonCommissionable: 0,
        netSale: 0,
        commission: 0,
        overNet: 0,
        agencyRevenue: 0,
        internalCosts: 0,
        netResult: 0,
        expectedReceipt: 0,
        received: 0,
      }
    );
  }, [filteredSheets]);

  const handleOpenNewSheet = () => {
    setEditingSheetId(null);
    setInternalCode(`OP-${Date.now().toString().slice(-6)}`);
    setClientName("");
    setClientDocument("");
    setSellerProfileId("");
    setSellerName("");
    setLeadOriginChannel("whatsapp");
    if (salesAgents.length === 0) {
      listStoreSalesAgentsFn()
        .then((res) => setSalesAgents(res?.agents || []))
        .catch(() => {});
    }
    setAgencyUnit("Matriz");
    setPrimaryOperator("");
    setLocatorCode("");
    setDestination("");
    setSaleDate(new Date().toISOString().slice(0, 10));
    setDepartureDate("");
    setReturnDate("");
    setBookingStatus("confirmada");
    setGrossSaleReais("");
    setOperatorTablePriceReais("");
    setSupplierFundedDiscountReais("0");
    setAgencyFundedDiscountReais("0");
    setAgentFundedDiscountReais("0");
    setNonCommissionableDirectReais("0");
    setNonCommissionableFees([]);
    setCommissionEnabled(
      storePolicy.commissions_enabled && storePolicy.agency_commission_enabled,
    );
    setOverEnabled(
      storePolicy.commissions_enabled && storePolicy.over_commission_enabled,
    );
    setSellerCommissionEnabled(
      storePolicy.commissions_enabled && storePolicy.seller_commission_enabled,
    );
    setLockManualEdits(storePolicy.conflict_resolution_mode !== "api_wins");
    setCommissionMode("percentage");
    setCommissionBaseType("net_sale");
    setCommissionPercentage(
      storePolicy.default_agency_commission_pct > 0
        ? String(storePolicy.default_agency_commission_pct)
        : "",
    );
    setCommissionOverrideReais("");
    setOverMode("amount");
    setOverGrossReais("0");
    setOverDeductions([]);
    setOverNetOverrideReais("");
    setInternalCosts([]);
    setSettlementMethod("fatura_abatida");
    setReceivedReais("0");
    setReceivableStatus("a_receber");
    setSupplierItems([]);
    setInvoiceStatus("solicitar");
    setInvoiceNumber("");
    setInvoiceRecipient("");
    setAuditReason("");
    setIsSheetModalOpen(true);
  };

  const handleOpenEditSheet = (sheet: SaleFinancialRecord) => {
    setEditingSheetId(sheet.id);
    setInternalCode(sheet.internal_code);
    setClientName(sheet.client_name);
    setClientDocument(sheet.client_document || "");
    setSellerProfileId(String((sheet as any).seller_profile_id || ""));
    setSellerName(sheet.seller_name);
    setLeadOriginChannel(String((sheet as any).lead_origin_channel || "whatsapp"));
    if (salesAgents.length === 0) {
      listStoreSalesAgentsFn()
        .then((res) => setSalesAgents(res?.agents || []))
        .catch(() => {});
    }
    setAgencyUnit(sheet.agency_unit);
    setPrimaryOperator(sheet.primary_operator);
    setLocatorCode(sheet.locator_code);
    setDestination(sheet.destination);
    setSaleDate(sheet.sale_date);
    setDepartureDate(sheet.departure_date || "");
    setReturnDate(sheet.return_date || "");
    setBookingStatus(sheet.booking_status);
    setGrossSaleReais((sheet.gross_sale_cents / 100).toFixed(2));
    setOperatorTablePriceReais(
      Number((sheet as any).operator_table_price_cents || 0) > 0
        ? (Number((sheet as any).operator_table_price_cents) / 100).toFixed(2)
        : "",
    );
    setSupplierFundedDiscountReais(
      ((Number(sheet.supplier_funded_discount_cents || 0)) / 100).toFixed(2),
    );
    setAgencyFundedDiscountReais(
      ((Number(sheet.agency_funded_discount_cents || 0)) / 100).toFixed(2),
    );
    setAgentFundedDiscountReais(
      ((Number(sheet.agent_funded_discount_cents || 0)) / 100).toFixed(2),
    );
    setNonCommissionableDirectReais((sheet.non_commissionable_cents / 100).toFixed(2));
    setNonCommissionableFees(sheet.non_commissionable_fees || []);
    setCommissionEnabled((sheet as any).commission_enabled !== false);
    setOverEnabled((sheet as any).over_enabled !== false);
    setSellerCommissionEnabled((sheet as any).seller_commission_enabled !== false);
    setLockManualEdits(
      Array.isArray((sheet as any).manual_locked_fields)
        ? (sheet as any).manual_locked_fields.length > 0
        : true,
    );
    setCommissionMode(sheet.commission_mode);
    setCommissionBaseType(sheet.commission_base_type);
    setCommissionPercentage(String(sheet.commission_percentage));
    setCommissionAmountReais((sheet.commission_calculated_cents / 100).toFixed(2));
    setCommissionOverrideReais(
      sheet.commission_override_cents != null
        ? (sheet.commission_override_cents / 100).toFixed(2)
        : ""
    );
    setOverMode(sheet.over_mode);
    setOverPercentage(String(sheet.over_percentage));
    setOverGrossReais((sheet.over_gross_cents / 100).toFixed(2));
    setOverDeductions(sheet.over_deductions || []);
    setOverNetOverrideReais(
      sheet.over_net_override_cents != null
        ? (sheet.over_net_override_cents / 100).toFixed(2)
        : ""
    );
    setInternalCosts(sheet.internal_costs || []);
    setSettlementMethod(sheet.settlement_method);
    setReceivedReais((sheet.received_cents / 100).toFixed(2));
    setExpectedReceiptDate(sheet.expected_receipt_date || "");
    setActualReceiptDate(sheet.actual_receipt_date || "");
    setReceivableStatus(sheet.receivable_status);
    setSupplierItems(sheet.supplier_items || []);
    setInvoiceStatus(sheet.invoice_status);
    setInvoiceNumber(sheet.invoice_number || "");
    setInvoiceRecipient(sheet.invoice_recipient || sheet.primary_operator);
    setInvoiceIssueDate(sheet.invoice_issue_date || "");
    setInvoiceNotes(sheet.invoice_notes || "");
    setGeneralNotes(sheet.general_notes || "");
    setAuditReason("");
    setIsSheetModalOpen(true);
  };

  const handleSaveSheet = async () => {
    if (!clientName.trim() || !locatorCode.trim() || !destination.trim()) {
      toast.error("Preencha Cliente, Localizador e Destino da reserva.");
      return;
    }

    setIsSaving(true);
    const receivedCents = parseReaisToCents(receivedReais, true) ?? 0;

    const newRecord: SaleFinancialRecord = {
      id: editingSheetId || "",
      internal_code: internalCode.trim().toUpperCase(),
      client_name: clientName.trim(),
      client_document: clientDocument.trim() || undefined,
      seller_name: sellerName.trim(),
      agency_unit: agencyUnit.trim(),
      primary_operator: primaryOperator,
      locator_code: locatorCode.trim().toUpperCase(),
      destination: destination.trim(),
      sale_date: saleDate,
      departure_date: departureDate || undefined,
      return_date: returnDate || undefined,
      booking_status: bookingStatus,
      gross_sale_cents: liveCalc.gross_sale_cents,
      non_commissionable_cents: liveCalc.non_commissionable_cents,
      net_sale_cents: liveCalc.net_sale_cents,
      non_commissionable_fees: nonCommissionableFees,
      commission_mode: commissionMode,
      commission_base_type: commissionBaseType,
      commission_custom_base_cents: liveCalc.commission_base_cents,
      commission_percentage: parseFloat(commissionPercentage.replace(",", ".")) || 0,
      commission_calculated_cents: liveCalc.commission_calculated_cents,
      commission_override_cents: liveCalc.is_commission_overridden
        ? liveCalc.commission_final_cents
        : null,
      commission_final_cents: liveCalc.commission_final_cents,
      commission_notes: commissionNotes || undefined,
      over_mode: overMode,
      over_percentage: parseFloat(overPercentage.replace(",", ".")) || 0,
      over_gross_cents: liveCalc.over_gross_cents,
      over_deductions_cents: liveCalc.over_deductions_cents,
      over_deductions: liveCalc.over_deductions_resolved,
      over_net_calculated_cents: liveCalc.over_net_calculated_cents,
      over_net_override_cents: liveCalc.is_over_overridden ? liveCalc.over_net_final_cents : null,
      over_net_final_cents: liveCalc.over_net_final_cents,
      agency_revenue_cents: liveCalc.agency_revenue_cents,
      internal_costs_cents: liveCalc.internal_costs_cents,
      internal_costs: liveCalc.internal_costs_resolved,
      net_result_cents: liveCalc.net_result_cents,
      margin_on_sale_pct: liveCalc.margin_on_sale_pct,
      margin_on_revenue_pct: liveCalc.margin_on_revenue_pct,
      settlement_method: settlementMethod,
      expected_receipt_cents: liveCalc.agency_revenue_cents,
      received_cents: receivedCents,
      expected_receipt_date: expectedReceiptDate || undefined,
      actual_receipt_date: actualReceiptDate || undefined,
      receivable_status: receivableStatus,
      supplier_items: supplierItems,
      invoice_status: invoiceStatus,
      invoice_number: invoiceNumber || undefined,
      invoice_amount_cents: liveCalc.agency_revenue_cents,
      invoice_issue_date: invoiceIssueDate || undefined,
      invoice_recipient: invoiceRecipient || primaryOperator,
      invoice_notes: invoiceNotes || undefined,
      general_notes: generalNotes || undefined,
      audit_logs: [
        {
          id: `audit-${Date.now()}`,
          actor_name: sellerName || "Operador Financeiro",
          action_type: editingSheetId ? "ATUALIZACAO_FINANCEIRA" : "CRIACAO_FICHA_FINANCEIRA",
          new_value: `Venda: ${formatMoney(liveCalc.gross_sale_cents)} | Receita Agência: ${formatMoney(liveCalc.agency_revenue_cents)} | Resultado: ${formatMoney(liveCalc.net_result_cents)}`,
          reason: auditReason || "Composição financeira auditada",
          created_at: new Date().toISOString(),
        },
      ],
    };

    try {
      const result = await upsertTravelSaleFinancialSheet({
        data: {
          ...(editingSheetId && editingSheetId.length === 36 ? { id: editingSheetId } : {}),
          internal_code: newRecord.internal_code,
          client_name: newRecord.client_name,
          client_document: newRecord.client_document,
          seller_profile_id: sellerProfileId || null,
          seller_name: newRecord.seller_name,
          lead_origin_channel: leadOriginChannel || null,
          agency_unit: newRecord.agency_unit,
          primary_operator: newRecord.primary_operator,
          locator_code: newRecord.locator_code,
          destination: newRecord.destination,
          sale_date: newRecord.sale_date,
          departure_date: newRecord.departure_date,
          return_date: newRecord.return_date,
          booking_status: newRecord.booking_status,
          gross_sale_cents: newRecord.gross_sale_cents,
          operator_table_price_cents:
            parseReaisToCents(operatorTablePriceReais) || undefined,
          supplier_funded_discount_cents:
            parseReaisToCents(supplierFundedDiscountReais, true) ?? 0,
          agency_funded_discount_cents:
            parseReaisToCents(agencyFundedDiscountReais, true) ?? 0,
          agent_funded_discount_cents:
            parseReaisToCents(agentFundedDiscountReais, true) ?? 0,
          non_commissionable_cents_direct: newRecord.non_commissionable_cents,
          non_commissionable_fees: newRecord.non_commissionable_fees,
          commission_enabled: commissionEnabled,
          over_enabled: overEnabled,
          seller_commission_enabled: sellerCommissionEnabled,
          lock_manual_edits: lockManualEdits,
          commission_mode: newRecord.commission_mode,
          commission_base_type: newRecord.commission_base_type,
          commission_custom_base_cents: newRecord.commission_custom_base_cents,
          commission_percentage: newRecord.commission_percentage,
          commission_amount_cents: newRecord.commission_calculated_cents,
          commission_override_cents: newRecord.commission_override_cents,
          commission_notes: newRecord.commission_notes,
          over_mode: newRecord.over_mode,
          over_percentage: newRecord.over_percentage,
          over_gross_cents: newRecord.over_gross_cents,
          over_deductions: newRecord.over_deductions,
          over_net_override_cents: newRecord.over_net_override_cents,
          internal_costs: newRecord.internal_costs,
          settlement_method: newRecord.settlement_method,
          expected_receipt_cents: newRecord.expected_receipt_cents,
          received_cents: newRecord.received_cents,
          expected_receipt_date: newRecord.expected_receipt_date,
          actual_receipt_date: newRecord.actual_receipt_date,
          receivable_status: newRecord.receivable_status,
          supplier_items: newRecord.supplier_items,
          invoice_status: newRecord.invoice_status,
          invoice_number: newRecord.invoice_number,
          invoice_amount_cents: newRecord.invoice_amount_cents,
          invoice_issue_date: newRecord.invoice_issue_date,
          invoice_recipient: newRecord.invoice_recipient,
          invoice_notes: newRecord.invoice_notes,
          general_notes: newRecord.general_notes,
          audit_reason: auditReason,
        },
      });

      if (!result?.success || !result.sheet?.id) {
        throw new Error("A gravação não retornou uma ficha confirmada.");
      }
      const persistedSheets = await listTravelSaleFinancialSheets({ data: {} });
      const savedRecord = persistedSheets.find((sheet) => sheet.id === result.sheet.id) as SaleFinancialRecord | undefined;
      if (!savedRecord) throw new Error("A ficha foi enviada, mas não foi possível confirmar sua leitura. Atualize antes de reenviar.");

      setSheets((prev) => {
        if (editingSheetId) {
          return prev.map((s) => (s.id === editingSheetId ? savedRecord : s));
        }
        return [savedRecord, ...prev];
      });

      toast.success("Ficha salva.");
      setIsSheetModalOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar a ficha.");
    } finally {
      setIsSaving(false);
    }
  };

  const loadAgencyAnalytics = async (month = competenceMonth) => {
    setLoadingAnalytics(true);
    try {
      const res = await getAgencySalesAnalyticsDashboardFn({ data: { competenceMonth: month } });
      setAgencyAnalytics(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao carregar painel de premiações.");
    } finally {
      setLoadingAnalytics(false);
    }
  };

  const handleMarkReceived = async (sheet: SaleFinancialRecord) => {
    try {
      const res = await reconcileOperatorReceivableFn({
        data: {
          sheetId: sheet.id,
          receivedCents: sheet.expected_receipt_cents || sheet.agency_revenue_cents || 0,
          actualReceiptDate: new Date().toISOString().slice(0, 10),
        },
      });
      if (res?.sheet) {
        const persistedSheets = await listTravelSaleFinancialSheets({ data: {} });
        setSheets(persistedSheets as SaleFinancialRecord[]);
      }
      toast.success("Baixa real registrada no DRE e na operadora.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao baixar recebimento da operadora.");
    }
  };

  const handleRecalculateTiers = async () => {
    try {
      const res = await recalculateMonthCommissionsFn({ data: { competenceMonth } });
      const persistedSheets = await listTravelSaleFinancialSheets({ data: {} });
      setSheets(persistedSheets as SaleFinancialRecord[]);
      await loadAgencyAnalytics(competenceMonth);
      toast.success(
        `${res.recalculatedCount} venda(s) recalculada(s) pelas faixas oficiais de ${competenceMonth}.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao recalcular faixas mensais.");
    }
  };

  const handlePayAgentOffPayroll = async (agent: any) => {
    if (!agent?.unpaidEligibleSheetIds?.length) {
      toast.error("Nenhuma venda liberada para emitir recibo a este agente.");
      return;
    }
    try {
      const res = await createOffPayrollAwardReceiptFn({
        data: {
          beneficiaryProfileId: agent.profileId || null,
          beneficiaryEmployeeId: agent.employeeId || null,
          beneficiaryName: agent.agentName,
          competenceMonth,
          sheetIds: agent.unpaidEligibleSheetIds,
          payoutNature: "premiacao_variavel_por_fora",
          payoutChannel: "off_payroll_award",
          paymentMethod: "pix",
          markPaidImmediately: true,
        },
      });
      toast.success(`Recibo ${res.receipt.receipt_code} gerado para premiação comercial.`);
      await loadAgencyAnalytics(competenceMonth);
      const persistedSheets = await listTravelSaleFinancialSheets({ data: {} });
      setSheets(persistedSheets as SaleFinancialRecord[]);
      setActiveReceipt(res.receipt);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar recibo de premiação.");
    }
  };

  return (
    <div className="px-0 sm:px-6 py-4 sm:py-6 w-full space-y-6">
      <WorkspaceCanonicalToolbar
        title="Comissões"
        tabs={[
          { id: "operacoes", label: "Operações" },
          { id: "cobranca", label: "Operadoras" },
          { id: "premiacoes", label: "Premiações" },
          { id: "regras", label: "Regras" },
          { id: "tributario", label: "Blindagem Fiscal" },
          { id: "dashboard", label: "Visão Geral", icon: BarChart3 },
        ]}
        activeTab={activeTab}
        onTabChange={(next) => {
          setActiveTab(next);
          if (next === "premiacoes" && !agencyAnalytics) {
            void loadAgencyAnalytics(competenceMonth);
          }
          if (next === "tributario" && !taxShieldLoaded) {
            void loadTaxShieldAndClosings();
          }
        }}
        searchPlaceholder="Buscar cliente, localizador, código..."
        searchValue={activeTab === "operacoes" ? searchQuery : undefined}
        onSearchChange={activeTab === "operacoes" ? setSearchQuery : undefined}
        filterSlot={
          <Input
            type="month"
            aria-label="Competência mensal"
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 w-40 rounded-lg tabular-nums text-xs"
            value={competenceMonth}
            onChange={(e) => {
              const nextMonth = e.target.value;
              setCompetenceMonth(nextMonth);
              if (activeTab === "premiacoes") {
                void loadAgencyAnalytics(nextMonth);
              }
            }}
          />
        }
        secondaryActions={[
          {
            label: "Recalcular Faixas",
            icon: RefreshCw,
            onClick: handleRecalculateTiers,
          },
        ]}
        primaryAction={{
          label: "Nova Composição",
          icon: Plus,
          onClick: handleOpenNewSheet,
        }}
      />

      <Tabs
        value={activeTab}
        onValueChange={(next) => {
          setActiveTab(next);
          if (next === "premiacoes" && !agencyAnalytics) {
            void loadAgencyAnalytics(competenceMonth);
          }
          if (next === "tributario" && !taxShieldLoaded) {
            void loadTaxShieldAndClosings();
          }
        }}
        className="space-y-4 motion-reduce:transition-none"
      >
        <TabsContent value="dashboard" className="space-y-4">
          {/* Faixa de Resumo Contábil (Linear/Stripe) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-border/60 divide-y sm:divide-y-0 sm:divide-x divide-border/50">
            <div className="py-4 px-3 sm:px-4 space-y-1">
              <p className="text-xs text-muted-foreground">Venda bruta</p>
              <p className="text-xl font-semibold text-foreground tabular-nums">
                {formatMoney(totals.grossSale)}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                Líquida: {formatMoney(totals.netSale)}
              </p>
            </div>

            <div className="py-4 px-3 sm:px-4 space-y-1">
              <p className="text-xs text-muted-foreground">Receita agência</p>
              <p
                className={
                  totals.agencyRevenue > 0
                    ? "text-xl font-semibold text-primary tabular-nums"
                    : "text-xl font-semibold text-foreground tabular-nums"
                }
              >
                {formatMoney(totals.agencyRevenue)}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                Comissão {formatMoney(totals.commission)} · Over {formatMoney(totals.overNet)}
              </p>
            </div>

            <div className="py-4 px-3 sm:px-4 space-y-1">
              <p className="text-xs text-muted-foreground">Resultado líquido</p>
              <p
                className={
                  totals.netResult > 0
                    ? "text-xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums"
                    : totals.netResult < 0
                      ? "text-xl font-semibold text-destructive tabular-nums"
                      : "text-xl font-semibold text-foreground tabular-nums"
                }
              >
                {formatMoney(totals.netResult)}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                Custos {formatMoney(totals.internalCosts)}
                {totals.grossSale > 0
                  ? ` · ${((totals.netResult / totals.grossSale) * 100).toFixed(1)}%`
                  : ""}
              </p>
            </div>

            <div className="py-4 px-3 sm:px-4 space-y-1">
              <p className="text-xs text-muted-foreground">A receber</p>
              <p
                className={
                  Math.max(0, totals.expectedReceipt - totals.received) > 0
                    ? "text-xl font-semibold text-warning-strong tabular-nums"
                    : "text-xl font-semibold text-foreground tabular-nums"
                }
              >
                {formatMoney(Math.max(0, totals.expectedReceipt - totals.received))}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                Recebido: {formatMoney(totals.received)}
              </p>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="operacoes" className="space-y-4">

      {/* ── Barra Enxuta de Filtros Consolidados (Operadora, Recebimento, Nota Fiscal) ── */}
      {(() => {
        const activeCommissionFiltersCount =
          (operatorFilter !== "ALL" ? 1 : 0) +
          (receivableFilter !== "ALL" ? 1 : 0) +
          (invoiceFilter !== "ALL" ? 1 : 0);
        const receivableLabel =
          RECEIVABLE_STATUSES.find((st) => st.id === receivableFilter)?.label || receivableFilter;
        const invoiceLabel =
          INVOICE_STATUSES.find((nf) => nf.id === invoiceFilter)?.label || invoiceFilter;
        return (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant={activeCommissionFiltersCount > 0 ? "secondary" : "outline"}
                    size="sm"
                    className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium border-border/70 gap-2 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <SlidersHorizontal className="size-3.5 text-muted-foreground" />
                    <span>Filtros</span>
                    {activeCommissionFiltersCount > 0 && (
                      <span className="px-1 h-5 min-w-5 inline-flex items-center justify-center rounded-md bg-primary text-primary-foreground text-3xs font-mono font-bold tabular-nums">
                        {activeCommissionFiltersCount}
                      </span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-80 p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-border/60 pb-2">
                    <span className="text-xs font-semibold text-foreground">Filtros</span>
                    {activeCommissionFiltersCount > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setOperatorFilter("ALL");
                          setReceivableFilter("ALL");
                          setInvoiceFilter("ALL");
                        }}
                        className="h-11 min-h-11 sm:h-8 sm:min-h-8 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        Limpar
                      </Button>
                    )}
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-1">
                      <span className="text-2xs font-medium text-muted-foreground">Operadora</span>
                      <Select value={operatorFilter} onValueChange={setOperatorFilter}>
                        <SelectTrigger
                          aria-label="Filtrar por operadora"
                          className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 text-xs rounded-lg bg-card border-border/70 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <SelectValue placeholder="Todas as Operadoras" />
                        </SelectTrigger>
                        <SelectContent className="rounded-lg">
                          <SelectItem value="ALL" className="text-xs">Todas as Operadoras</SelectItem>
                          {CANONICAL_TRAVEL_OPERATORS.map((op) => (
                            <SelectItem key={op} value={op} className="text-xs">
                              {op}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <span className="text-2xs font-medium text-muted-foreground">Recebimento</span>
                      <Select value={receivableFilter} onValueChange={setReceivableFilter}>
                        <SelectTrigger
                          aria-label="Filtrar por status de recebimento"
                          className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 text-xs rounded-lg bg-card border-border/70 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <SelectValue placeholder="Todos" />
                        </SelectTrigger>
                        <SelectContent className="rounded-lg">
                          <SelectItem value="ALL" className="text-xs">Todos</SelectItem>
                          {RECEIVABLE_STATUSES.map((st) => (
                            <SelectItem key={st.id} value={st.id} className="text-xs">
                              {st.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <span className="text-2xs font-medium text-muted-foreground">Nota Fiscal</span>
                      <Select value={invoiceFilter} onValueChange={setInvoiceFilter}>
                        <SelectTrigger
                          aria-label="Filtrar por nota fiscal"
                          className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 text-xs rounded-lg bg-card border-border/70 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <SelectValue placeholder="Todos" />
                        </SelectTrigger>
                        <SelectContent className="rounded-lg">
                          <SelectItem value="ALL" className="text-xs">Todos</SelectItem>
                          {INVOICE_STATUSES.map((nf) => (
                            <SelectItem key={nf.id} value={nf.id} className="text-xs">
                              {nf.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <span className="text-2xs font-medium text-muted-foreground">Competência</span>
                      <Input
                        type="month"
                        aria-label="Filtrar por competência"
                        value={competenceFilter}
                        onChange={(e) => setCompetenceFilter(e.target.value)}
                        className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 text-xs rounded-lg bg-card border-border/70 font-mono"
                      />
                    </div>
                  </div>
                </PopoverContent>
              </Popover>
            </div>

            {activeCommissionFiltersCount > 0 && (
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                {operatorFilter !== "ALL" && (
                  <button
                    type="button"
                    onClick={() => setOperatorFilter("ALL")}
                    aria-label={`Remover filtro Operadora: ${operatorFilter}`}
                    className="inline-flex items-center gap-1 h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 rounded-full border border-border/80 bg-muted/50 hover:bg-muted text-xs font-medium text-foreground transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>Operadora: {operatorFilter}</span>
                    <X className="size-3 text-muted-foreground" />
                  </button>
                )}
                {receivableFilter !== "ALL" && (
                  <button
                    type="button"
                    onClick={() => setReceivableFilter("ALL")}
                    aria-label={`Remover filtro Recebimento: ${receivableLabel}`}
                    className="inline-flex items-center gap-1 h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 rounded-full border border-border/80 bg-muted/50 hover:bg-muted text-xs font-medium text-foreground transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>Recebimento: {receivableLabel}</span>
                    <X className="size-3 text-muted-foreground" />
                  </button>
                )}
                {invoiceFilter !== "ALL" && (
                  <button
                    type="button"
                    onClick={() => setInvoiceFilter("ALL")}
                    aria-label={`Remover filtro NF: ${invoiceLabel}`}
                    className="inline-flex items-center gap-1 h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 rounded-full border border-border/80 bg-muted/50 hover:bg-muted text-xs font-medium text-foreground transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>NF: {invoiceLabel}</span>
                    <X className="size-3 text-muted-foreground" />
                  </button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setOperatorFilter("ALL");
                    setReceivableFilter("ALL");
                    setInvoiceFilter("ALL");
                  }}
                  className="h-11 min-h-11 sm:h-8 sm:min-h-8 px-2 rounded-lg text-xs text-muted-foreground hover:text-foreground gap-1 cursor-pointer"
                >
                  <X className="size-3.5" />
                  <span>Limpar filtros</span>
                </Button>
              </div>
            )}
          </div>
        );
      })()}

      {/* ── Tabela / Cards de Reservas e Composição Financeira ── */}
      <div className="rounded-lg border border-border/70 bg-card overflow-hidden">
        <div className="overflow-x-auto carousel">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border/60 bg-muted/40 text-xs font-bold uppercase text-muted-foreground">
                <th className="py-4 px-4">Reserva / Cliente</th>
                <th className="py-4 px-4">Operadora / Loc</th>
                <th className="py-4 px-4 text-right">Venda Bruta / Líq</th>
                <th className="py-4 px-4 text-right">Comissão + Over Líq</th>
                <th className="py-4 px-4 text-right">Receita Agência</th>
                <th className="py-4 px-4 text-right">Custos / Resultado</th>
                <th className="py-4 px-4 text-center">Recebimento & NF</th>
                <th className="py-4 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50 text-xs">
              {filteredSheets.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-muted-foreground">
                    <div className="max-w-md mx-auto space-y-3">
                      <Receipt className="size-8 mx-auto text-muted-foreground/60" />
                      <p className="text-sm font-semibold text-foreground">Nenhuma operação lançada nesta visualização</p>
                      <p className="text-xs text-muted-foreground">
                        Utilize o botão "Nova Operação" acima para lançar uma venda ou ajuste os filtros selecionados.
                      </p>
                      <Button size="sm" onClick={handleOpenNewSheet} className="h-11 min-h-11 px-4 text-xs font-bold gap-2 cursor-pointer">
                        <Plus className="size-4" />
                        <span>Nova Operação</span>
                      </Button>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredSheets.map((sheet) => {
                const invBadge = INVOICE_STATUSES.find((i) => i.id === sheet.invoice_status);
                const recBadge = RECEIVABLE_STATUSES.find((r) => r.id === sheet.receivable_status);

                return (
                  <tr key={sheet.id} className="hover:bg-muted/20 transition-colors">
                    <td className="py-4 px-4">
                      <div className="font-bold text-foreground flex items-center gap-2">
                        <span className="font-mono text-primary">{sheet.internal_code}</span>
                        <span>• {sheet.client_name}</span>
                      </div>
                      <div className="text-muted-foreground truncate max-w-60">
                        {sheet.destination}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Vendedor: <strong className="text-foreground">{sheet.seller_name}</strong>
                      </div>
                    </td>

                    <td className="py-4 px-4">
                      <div className="font-bold text-foreground flex items-center gap-2">
                        <Building2 className="size-3.5 text-primary" />
                        <span>{sheet.primary_operator}</span>
                      </div>
                      <span className="font-mono text-xs px-2 py-1 rounded-md bg-muted border border-border/50 inline-block mt-1">
                        Loc: {sheet.locator_code}
                      </span>
                      {sheet.supplier_items?.length > 1 && (
                        <span className="block text-xs text-primary font-semibold mt-1">
                          +{sheet.supplier_items.length} fornecedores na venda
                        </span>
                      )}
                    </td>

                    <td className="py-4 px-4 text-right font-mono">
                      <div className="font-bold text-foreground">
                        {formatMoney(sheet.gross_sale_cents)}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Taxas: -{formatMoney(sheet.non_commissionable_cents)}
                      </div>
                      <div className="text-xs font-semibold text-foreground">
                        Líq: {formatMoney(sheet.net_sale_cents)}
                      </div>
                    </td>

                    <td className="py-4 px-4 text-right font-mono">
                      <div className="text-foreground flex items-center justify-end gap-2">
                        {sheet.fare_pricing_mode && (
                          <span className="text-3xs px-2 py-1 rounded bg-muted text-muted-foreground uppercase">
                            {sheet.fare_pricing_mode === "gross_plus_over"
                              ? "GROSS+OVER"
                              : sheet.fare_pricing_mode}
                          </span>
                        )}
                        <span>
                          Comissão ({sheet.commission_percentage}%):{" "}
                          <strong>{formatMoney(sheet.commission_final_cents)}</strong>
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Over Bruto: {formatMoney(sheet.over_gross_cents)} (-
                        {formatMoney(sheet.over_deductions_cents)})
                      </div>
                      <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        Over Líq: {formatMoney(sheet.over_net_final_cents)}
                      </div>
                      {((sheet as any).commission_enabled === false ||
                        (sheet as any).over_enabled === false ||
                        (sheet as any).seller_commission_enabled === false ||
                        (Array.isArray((sheet as any).manual_locked_fields) &&
                          (sheet as any).manual_locked_fields.length > 0)) && (
                        <div className="flex flex-wrap justify-end gap-1 pt-1">
                          {(sheet as any).commission_enabled === false && (
                            <Badge variant="outline" className="text-2xs">
                              Sem Com. Ag.
                            </Badge>
                          )}
                          {(sheet as any).seller_commission_enabled === false && (
                            <Badge variant="outline" className="text-2xs">
                              Sem Com. Equipe
                            </Badge>
                          )}
                          {Array.isArray((sheet as any).manual_locked_fields) &&
                            (sheet as any).manual_locked_fields.length > 0 && (
                              <Badge variant="secondary" className="text-2xs">
                                Manual Travado
                              </Badge>
                            )}
                        </div>
                      )}
                    </td>

                    <td className="py-4 px-4 text-right font-mono">
                      <span className="px-2 py-1 rounded-lg bg-primary/10 text-primary font-bold text-sm inline-block">
                        {formatMoney(sheet.agency_revenue_cents)}
                      </span>
                      {Number(sheet.discount_from_table_cents || 0) > 0 && (
                        <div className="text-2xs text-muted-foreground mt-1">
                          Desc. Tabela: -{formatMoney(Number(sheet.discount_from_table_cents || 0))}
                          {Number(sheet.agency_funded_discount_cents || 0) > 0
                            ? ` (Ag: -${formatMoney(Number(sheet.agency_funded_discount_cents))})`
                            : ""}
                        </div>
                      )}
                    </td>

                    <td className="py-4 px-4 text-right font-mono">
                      <div className="text-xs text-muted-foreground">
                        Custos: -{formatMoney(sheet.internal_costs_cents)}
                      </div>
                      <div className="font-bold text-sm text-emerald-700 dark:text-emerald-400">
                        {formatMoney(sheet.net_result_cents)}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {sheet.margin_on_sale_pct}% venda | {sheet.margin_on_revenue_pct}% rec.
                      </div>
                    </td>

                    <td className="py-4 px-4 text-center space-y-1">
                      <div>
                        <Badge
                          variant={sheet.receivable_status === "recebido" ? "default" : "outline"}
                          className="text-xs"
                        >
                          {recBadge?.label || sheet.receivable_status}
                        </Badge>
                      </div>
                      <div>
                        <span className="text-xs text-muted-foreground font-semibold">
                          NF: {invBadge?.label || sheet.invoice_status}
                        </span>
                      </div>
                    </td>

                    <td className="py-4 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenEditSheet(sheet)}
                          className="h-11 px-3 rounded-lg text-xs font-bold gap-1 cursor-pointer focus-visible:ring-2"
                        >
                          <Edit3 className="size-3.5" />
                          <span>Abrir 8 Blocos</span>
                        </Button>
                        {sheet.receivable_status !== "recebido" && (
                          <Button
                            size="sm"
                            onClick={() => handleMarkReceived(sheet)}
                            className="h-11 px-3 rounded-lg text-xs font-bold cursor-pointer focus-visible:ring-2"
                          >
                            Baixar
                          </Button>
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
        </TabsContent>

        <TabsContent value="cobranca" className="space-y-4">
          <OperatorBillingPanel
            competenceMonth={competenceMonth}
            onReconciled={async () => {
              const refreshed = await listTravelSaleFinancialSheets({ data: {} });
              setSheets(refreshed as SaleFinancialRecord[]);
            }}
          />
        </TabsContent>

        <TabsContent value="premiacoes" className="space-y-4">
          <div className="p-4 rounded-xl border border-border bg-card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  Premiações Variáveis por Desempenho Comercial — {competenceMonth}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Liquide as vendas elegíveis gerando Recibo Automático e lançamento em Premiação Comercial no Financeiro.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="h-11 min-h-11 focus-visible:ring-2"
                onClick={() => loadAgencyAnalytics(competenceMonth)}
              >
                <RefreshCw className="size-4 mr-2" />
                Atualizar Painel
              </Button>
            </div>

            {loadingAnalytics ? (
              <div className="h-40 rounded-lg bg-muted animate-pulse motion-reduce:animate-none" />
            ) : !agencyAnalytics ? (
              <div className="py-10 text-center text-xs text-muted-foreground border-t border-border/60">
                Sem dados carregados para esta competência.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="overflow-x-auto table-container">
                  <table className="w-full text-sm border-collapse">
                    <thead className="border-b border-border/60 text-xs text-muted-foreground">
                      <tr>
                        <th className="text-left px-3 py-3 font-medium">Consultor</th>
                        <th className="text-left px-3 py-3 font-medium">Faixa</th>
                        <th className="text-right px-3 py-3 font-medium">Vendas</th>
                        <th className="text-right px-3 py-3 font-medium">Var.</th>
                        <th className="text-right px-3 py-3 font-medium">Liberado</th>
                        <th className="text-right px-3 py-3 font-medium">Pago</th>
                        <th className="text-right px-3 py-3 font-medium">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {agencyAnalytics.agentsBreakdown.map((ag: any) => {
                        const hasDelta = Number(ag.prevMonthGrowthPct || 0) !== 0;
                        return (
                          <tr key={ag.profileId || ag.agentName} className="hover:bg-muted/30 transition-colors">
                            <td className="px-3 py-3 font-medium text-foreground">
                              <div>{ag.agentName}</div>
                              <div className="text-xs text-muted-foreground tabular-nums">{ag.salesCount} reserva(s)</div>
                            </td>
                            <td className="px-3 py-3">
                              <Badge variant="outline" className="font-normal">{ag.activeTierName}</Badge>
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums text-foreground">
                              {formatMoney(ag.grossSalesCents)}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums text-xs">
                              {hasDelta ? (
                                <span
                                  className={
                                    ag.prevMonthGrowthPct > 0
                                      ? "text-emerald-700 dark:text-emerald-400 font-medium"
                                      : "text-destructive font-medium"
                                  }
                                >
                                  {ag.prevMonthGrowthPct > 0 ? "+" : ""}
                                  {ag.prevMonthGrowthPct.toFixed(1)}%
                                </span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                            <td
                              className={
                                (ag.awardEligibleCents || 0) > 0
                                  ? "px-3 py-3 text-right tabular-nums font-medium text-primary"
                                  : "px-3 py-3 text-right tabular-nums text-muted-foreground"
                              }
                            >
                              {formatMoney(ag.awardEligibleCents)}
                            </td>
                            <td
                              className={
                                (ag.awardPaidCents || 0) > 0
                                  ? "px-3 py-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400"
                                  : "px-3 py-3 text-right tabular-nums text-muted-foreground"
                              }
                            >
                              {formatMoney(ag.awardPaidCents)}
                            </td>
                            <td className="px-3 py-3 text-right">
                              {ag.unpaidEligibleSheetIds.length > 0 ? (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  className="h-11 min-h-11 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  onClick={() => handlePayAgentOffPayroll(ag)}
                                >
                                  <Receipt className="size-4 mr-2" />
                                  Pagar
                                </Button>
                              ) : (
                                <Button
                                  asChild
                                  variant="outline"
                                  className="h-11 min-h-11 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <Link to="/workspace/turismo/minhas-vendas">Regras</Link>
                                </Button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {agencyAnalytics.receipts.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <h3 className="text-sm font-semibold text-foreground">
                      Recibos Emitidos
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {agencyAnalytics.receipts.map((rec: any) => (
                        <div
                          key={rec.id}
                          className="p-3 rounded-xl border border-border bg-background flex items-center justify-between gap-3"
                        >
                          <div>
                            <p className="text-sm font-semibold text-foreground">
                              {rec.receipt_code} — {rec.beneficiary_name}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {rec.sales_count} venda(s) • Líquido {formatMoney(rec.net_paid_cents)}
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            className="h-11 min-h-11 focus-visible:ring-2"
                            onClick={() => setActiveReceipt(rec)}
                          >
                            Abrir Recibo
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="regras" className="space-y-6">
          <CommercialPoliciesPanel
            title="Políticas de Comissão e Sincronização"
            description="Ative ou desative comissões globais, over, faixas progressivas e sincronizações automáticas com operadoras e APIs."
            sections={["comissoes", "sincronizacao"]}
            defaultTab="comissoes"
            initialPolicy={storePolicy}
            onSaved={async (savedPolicy) => {
              setStorePolicy(savedPolicy);
              const refreshed = await listTravelSaleFinancialSheets({ data: {} }).catch(() => null);
              if (refreshed) setSheets(refreshed as SaleFinancialRecord[]);
              if (agencyAnalytics) {
                await loadAgencyAnalytics(competenceMonth);
              }
            }}
          />
          <InlineSalesSpreadsheetAndGoalsPanel />
        </TabsContent>

        {/* REG-07: Blindagem Tributária (Tax Shield) & Fechamento Mensal */}
        <TabsContent value="tributario" className="space-y-4">
          <div className="p-5 rounded-lg border border-border/60 bg-card space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-border/40">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Blindagem Tributária e Fechamento</h3>
                <p className="text-xs text-muted-foreground">
                  Separação da base tributável de intermediação e trava de competência mensal.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="month"
                  value={competenceMonth}
                  onChange={(e) => setCompetenceMonth(e.target.value)}
                  className="h-11 min-h-11 text-xs rounded-lg w-40"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setTaxShieldModalOpen(true)}
                  className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold focus-visible:ring-2"
                >
                  Novo Lançamento
                </Button>
                <Button
                  type="button"
                  disabled={isClosingMonth}
                  onClick={handleCloseCompetenceMonth}
                  className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold focus-visible:ring-2"
                >
                  {isClosingMonth ? "Fechando..." : "Fechar Competência"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={loadingTaxShield}
                  onClick={loadTaxShieldAndClosings}
                  aria-label="Atualizar blindagem tributária"
                  className="h-11 min-h-11 px-3 rounded-lg text-xs focus-visible:ring-2"
                >
                  <RefreshCw className={loadingTaxShield ? "size-4 animate-spin" : "size-4"} />
                </Button>
              </div>
            </div>

            {monthlyClosings.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {monthlyClosings.slice(0, 6).map((c) => (
                  <Badge key={c.id || c.competence_month} variant="outline" className="text-xs font-mono py-2 px-3">
                    {String(c.competence_month).slice(0, 7)} · {c.status === "closed" ? "Fechada" : c.status}
                  </Badge>
                ))}
              </div>
            )}

            {loadingTaxShield && taxShieldEntries.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground">Carregando livro-razão fiscal...</div>
            ) : taxShieldEntries.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground border border-dashed border-border/70 rounded-lg">
                Nenhum lançamento de blindagem tributária registrado ainda.
              </div>
            ) : (
              <div className="scroll-area-table overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border/60 text-muted-foreground">
                      <th className="py-2 px-3 font-semibold">Código</th>
                      <th className="py-2 px-3 font-semibold">Cliente</th>
                      <th className="py-2 px-3 font-semibold">Operadora</th>
                      <th className="py-2 px-3 font-semibold">Base Tributável</th>
                      <th className="py-2 px-3 font-semibold">Imposto Projetado</th>
                      <th className="py-2 px-3 font-semibold">NF</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {taxShieldEntries.slice(0, 30).map((entry) => (
                      <tr key={entry.id} className="hover:bg-muted/30">
                        <td className="py-2 px-3 font-mono">{entry.entry_code}</td>
                        <td className="py-2 px-3 font-medium text-foreground">{entry.client_name}</td>
                        <td className="py-2 px-3">{entry.operator_name}</td>
                        <td className="py-2 px-3 font-mono">{formatMoney(entry.taxable_service_base_cents || 0)}</td>
                        <td className="py-2 px-3 font-mono">{formatMoney(entry.projected_tax_cents || 0)}</td>
                        <td className="py-2 px-3">
                          <Badge variant="outline" className="text-xs">
                            {entry.invoice_status || "pendente"}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>

      <CommissionAwardReceiptModal
        receipt={activeReceipt}
        open={Boolean(activeReceipt)}
        onOpenChange={(open) => !open && setActiveReceipt(null)}
        canMarkPaid
        onUpdated={async () => {
          await loadAgencyAnalytics(competenceMonth);
          const refreshed = await listTravelSaleFinancialSheets({ data: {} });
          setSheets(refreshed as SaleFinancialRecord[]);
        }}
      />

      {/* ── Modal Completo: Composição Financeira da Reserva (Os 8 Blocos) ── */}
      <Dialog open={isSheetModalOpen} onOpenChange={setIsSheetModalOpen}>
        <DialogContent className="sm:max-w-4xl p-5 sm:p-6 rounded-lg max-h-screen overflow-y-auto space-y-6 pt-safe-modal">
          <DialogHeader className="border-b border-border/50 pb-4">
            <div className="flex items-center gap-2">
              <Badge className="bg-primary/10 text-primary border border-primary/25 text-xs font-bold">
                Composição Financeira da Reserva
              </Badge>
              <span className="text-xs font-mono text-muted-foreground">{internalCode}</span>
            </div>
            <DialogTitle className="text-lg sm:text-xl font-bold text-foreground flex items-center gap-2">
              <Calculator className="size-5 text-primary" />
              <span>Financeiro da Venda — 8 Blocos Auditáveis</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Separação contábil estrita entre Venda Bruta, Taxas Não Comissionáveis, Venda Líquida, Comissão, Over Líquido, Receita da Agência, Custos Internos e Resultado Final.
            </DialogDescription>
          </DialogHeader>

          {/* Identificação da Venda */}
          <div className="p-4 rounded-lg border border-border/60 bg-muted/20 space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-2">
              <FileText className="size-4 text-primary" />
              <span>Identificação da Venda e Operadora Principal</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Código Interno *</Label>
                <Input
                  value={internalCode}
                  onChange={(e) => setInternalCode(e.target.value)}
                  className="h-11 rounded-lg text-xs font-mono bg-background"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Cliente / Passageiro Titular *</Label>
                <Input
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Ex: Carlos Eduardo & Família"
                  className="h-11 rounded-lg text-xs bg-background"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Vendedor Responsável</Label>
                {salesAgents.length > 0 ? (
                  <select
                    value={sellerProfileId}
                    onChange={(e) => {
                      const pid = e.target.value;
                      setSellerProfileId(pid);
                      const found = salesAgents.find((a) => a.profileId === pid);
                      if (found) setSellerName(found.name);
                    }}
                    className="w-full h-11 rounded-lg border border-border bg-background px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">{sellerName || "Selecionar consultor..."}</option>
                    {salesAgents.map((ag) => (
                      <option key={ag.profileId} value={ag.profileId}>
                        {ag.name} ({ag.role})
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    value={sellerName}
                    onChange={(e) => setSellerName(e.target.value)}
                    className="h-11 rounded-lg text-xs bg-background"
                  />
                )}
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Canal / Origem do Lead</Label>
                <select
                  value={leadOriginChannel}
                  onChange={(e) => setLeadOriginChannel(e.target.value)}
                  className="w-full h-11 rounded-lg border border-border bg-background px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="whatsapp">WhatsApp / Atendimento Direto</option>
                  <option value="meta_ads">Meta Ads (Instagram / Facebook)</option>
                  <option value="google_ads">Google Ads / Pesquisa</option>
                  <option value="balcao_presencial">Balcão / Loja Física</option>
                  <option value="indicacao">Indicação / Recorrência</option>
                  <option value="vitrine_online">Vitrine Online / Site</option>
                  <option value="corporativo">Corporativo / B2B</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Operadora Principal *</Label>
                <select
                  value={primaryOperator}
                  onChange={(e) => setPrimaryOperator(e.target.value)}
                  className="w-full h-11 rounded-lg border border-border bg-background px-3 text-xs font-bold"
                >
                  {CANONICAL_TRAVEL_OPERATORS.map((op) => (
                    <option key={op} value={op}>
                      {op}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Localizador (PNR / Reserva) *</Label>
                <Input
                  value={locatorCode}
                  onChange={(e) => setLocatorCode(e.target.value)}
                  placeholder="Ex: ORN-98421B"
                  className="h-11 rounded-lg text-xs font-mono uppercase bg-background"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Destino / Pacote *</Label>
                <Input
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="Ex: Porto Seguro • Resort All Inclusive"
                  className="h-11 rounded-lg text-xs bg-background"
                />
              </div>
            </div>
          </div>

          {/* BLOCO 1: Composição da Venda (Bruto - Taxas = Venda Líquida) */}
          <div className="p-4 rounded-lg border border-border/60 bg-card space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs sm:text-sm font-black text-foreground flex items-center gap-2">
                <span className="size-6 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-mono text-xs">
                  1
                </span>
                <span>Bloco 1 — Composição da Venda (Cálculo da Venda Líquida)</span>
              </h3>
              <Badge variant="outline" className="font-mono text-xs">
                Venda Líquida = {formatMoney(liveCalc.net_sale_cents)}
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Valor Total da Venda (R$)</Label>
                <Input
                  value={grossSaleReais}
                  onChange={(e) => setGrossSaleReais(e.target.value)}
                  className="h-11 rounded-lg text-sm font-mono font-bold bg-background"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">
                  Total de Taxas Não Comissionáveis (R$)
                </Label>
                <div className="h-11 rounded-lg border border-border/60 bg-muted/40 px-3 flex items-center font-mono text-sm font-bold text-foreground">
                  {formatMoney(liveCalc.non_commissionable_cents)}
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-primary">
                  Venda Líquida Comissionável (R$)
                </Label>
                <div className="h-11 rounded-lg border border-primary/40 bg-primary/10 px-3 flex items-center font-mono text-sm font-black text-primary">
                  {formatMoney(liveCalc.net_sale_cents)}
                </div>
              </div>
            </div>

            {/* Descontos & Tabela Operadora (Auditoria por Fonte Pagadora) */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-border/40">
              <div className="space-y-1">
                <Label className="text-2xs text-muted-foreground">Tarifa Tabela Operadora (R$)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={operatorTablePriceReais}
                  onChange={(e) => setOperatorTablePriceReais(e.target.value)}
                  placeholder="Opcional"
                  className="h-11 rounded-lg text-xs font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-2xs text-muted-foreground">Desc. Operadora / PIX (R$)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={supplierFundedDiscountReais}
                  onChange={(e) => setSupplierFundedDiscountReais(e.target.value)}
                  className="h-11 rounded-lg text-xs font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-2xs text-muted-foreground">Desc. Agência (R$)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={agencyFundedDiscountReais}
                  onChange={(e) => setAgencyFundedDiscountReais(e.target.value)}
                  className="h-11 rounded-lg text-xs font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-2xs text-muted-foreground">Desc. Consultor (R$)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={agentFundedDiscountReais}
                  onChange={(e) => setAgentFundedDiscountReais(e.target.value)}
                  className="h-11 rounded-lg text-xs font-mono tabular-nums"
                />
              </div>
            </div>

            {/* Lista Detalhada de Taxas Não Comissionáveis */}
            <div className="space-y-2 pt-2 border-t border-border/40">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">
                  Detalhamento de Taxas de Embarque e Valores Não Comissionáveis:
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setNonCommissionableFees((prev) => [
                      ...prev,
                      { fee_type: "taxa_embarque", description: "Taxa de embarque", amount_cents: 0 },
                    ])
                  }
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-1 cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  <span>Adicionar Taxa</span>
                </Button>
              </div>

              {nonCommissionableFees.map((fee, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <select
                    value={fee.fee_type}
                    onChange={(e) =>
                      setNonCommissionableFees((prev) =>
                        prev.map((it, i) =>
                          i === idx ? { ...it, fee_type: e.target.value as any } : it
                        )
                      )
                    }
                    className="col-span-4 h-11 rounded-lg border border-border bg-background px-2 text-xs"
                  >
                    {NON_COMMISSIONABLE_FEE_TYPES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <Input
                    value={fee.description}
                    onChange={(e) =>
                      setNonCommissionableFees((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it))
                      )
                    }
                    placeholder="Descrição da taxa"
                    className="col-span-5 h-11 rounded-lg text-xs bg-background"
                  />
                  <div className="col-span-2">
                    <CurrencyField
                      value={fee.amount_cents}
                      onChange={(cents) =>
                        setNonCommissionableFees((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, amount_cents: cents ?? 0 } : it))
                        )
                      }
                      className="h-11 rounded-lg text-xs bg-background"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setNonCommissionableFees((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="col-span-1 size-11 rounded-lg border border-border/60 hover:bg-destructive/10 text-destructive flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* BLOCO 2: Comissão */}
          <div className="p-4 rounded-lg border border-border/60 bg-card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs sm:text-sm font-black text-foreground flex items-center gap-2">
                <span className="size-6 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-mono text-xs">
                  2
                </span>
                <span>Bloco 2 — Comissão da Agência</span>
              </h3>
              <Badge className="bg-primary/10 text-primary border border-primary/25 font-mono text-xs">
                {commissionEnabled
                  ? `Comissão Final = ${formatMoney(liveCalc.commission_final_cents)}`
                  : "Comissão Desativada"}
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 py-2 border-y border-border/50">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="sheet-comm-enabled" className="text-xs font-medium">
                  Comissão Agência
                </Label>
                <Switch
                  id="sheet-comm-enabled"
                  checked={commissionEnabled}
                  onCheckedChange={setCommissionEnabled}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="sheet-over-enabled" className="text-xs font-medium">
                  Over Ativo
                </Label>
                <Switch
                  id="sheet-over-enabled"
                  checked={overEnabled}
                  onCheckedChange={setOverEnabled}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="sheet-seller-comm-enabled" className="text-xs font-medium">
                  Comissão Equipe
                </Label>
                <Switch
                  id="sheet-seller-comm-enabled"
                  checked={sellerCommissionEnabled}
                  onCheckedChange={setSellerCommissionEnabled}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="sheet-lock-manual" className="text-xs font-medium">
                  Travar p/ API
                </Label>
                <Switch
                  id="sheet-lock-manual"
                  checked={lockManualEdits}
                  onCheckedChange={setLockManualEdits}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Modo de Cálculo</Label>
                <select
                  value={commissionMode}
                  onChange={(e) => setCommissionMode(e.target.value as any)}
                  className="w-full h-11 rounded-lg border border-border bg-background px-3 text-xs font-bold"
                >
                  <option value="percentage">Percentual (%)</option>
                  <option value="amount">Valor fixo em R$</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Base da Comissão</Label>
                <select
                  value={commissionBaseType}
                  onChange={(e) => setCommissionBaseType(e.target.value as any)}
                  className="w-full h-11 rounded-lg border border-border bg-background px-3 text-xs font-bold"
                >
                  <option value="net_sale">Sobre Venda Líquida (Padrão)</option>
                  <option value="gross_sale">Sobre Valor Total da Venda</option>
                </select>
              </div>

              {commissionMode === "percentage" ? (
                <div className="space-y-1">
                  <Label className="text-xs">Percentual de Comissão (%)</Label>
                  <Input
                    value={commissionPercentage}
                    onChange={(e) => setCommissionPercentage(e.target.value)}
                    className="h-11 rounded-lg text-xs font-mono font-bold bg-background"
                  />
                </div>
              ) : (
                <div className="space-y-1">
                  <Label className="text-xs">Comissão Informada (R$)</Label>
                  <Input
                    value={commissionAmountReais}
                    onChange={(e) => setCommissionAmountReais(e.target.value)}
                    className="h-11 rounded-lg text-xs font-mono font-bold bg-background"
                  />
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs">Ajuste Manual (Opcional R$)</Label>
                <Input
                  value={commissionOverrideReais}
                  onChange={(e) => setCommissionOverrideReais(e.target.value)}
                  placeholder="Automático"
                  className="h-11 rounded-lg text-xs font-mono bg-background"
                />
              </div>
            </div>
          </div>

          {/* BLOCO 3: Over (Over Bruto - Deduções = Over Líquido) */}
          <div className="p-4 rounded-lg border border-border/60 bg-card space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs sm:text-sm font-black text-foreground flex items-center gap-2">
                <span className="size-6 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-mono text-xs">
                  3
                </span>
                <span>Bloco 3 — Over (Over Bruto, Retenções/Impostos e Over Líquido)</span>
              </h3>
              <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 font-mono text-xs">
                Over Líquido = {formatMoney(liveCalc.over_net_final_cents)}
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Over Bruto (R$)</Label>
                <Input
                  value={overGrossReais}
                  onChange={(e) => setOverGrossReais(e.target.value)}
                  className="h-11 rounded-lg text-sm font-mono font-bold bg-background"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">
                  (-) Total de Deduções sobre o Over
                </Label>
                <div className="h-11 rounded-lg border border-border/60 bg-muted/40 px-3 flex items-center font-mono text-sm font-bold text-destructive">
                  -{formatMoney(liveCalc.over_deductions_cents)}
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  (=) Over Líquido Real (R$)
                </Label>
                <div className="h-11 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 flex items-center font-mono text-sm font-black text-emerald-700 dark:text-emerald-400">
                  {formatMoney(liveCalc.over_net_final_cents)}
                </div>
              </div>
            </div>

            {/* Deduções sobre o Over */}
            <div className="space-y-2 pt-2 border-t border-border/40">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">
                  Deduções sobre o Over (Imposto NF, Retenção, Taxa da Operadora):
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setOverDeductions((prev) => [
                      ...prev,
                      {
                        deduction_type: "imposto",
                        calc_mode: "percentage",
                        percentage: 6,
                        amount_cents: 0,
                        notes: "Imposto sobre Over",
                      },
                    ])
                  }
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-1 cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  <span>Adicionar Dedução do Over</span>
                </Button>
              </div>

              {liveCalc.over_deductions_resolved.map((ded, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <select
                    value={ded.deduction_type}
                    onChange={(e) =>
                      setOverDeductions((prev) =>
                        prev.map((it, i) =>
                          i === idx ? { ...it, deduction_type: e.target.value as any } : it
                        )
                      )
                    }
                    className="col-span-4 h-11 rounded-lg border border-border bg-background px-2 text-xs"
                  >
                    {OVER_DEDUCTION_TYPES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={ded.calc_mode}
                    onChange={(e) =>
                      setOverDeductions((prev) =>
                        prev.map((it, i) =>
                          i === idx ? { ...it, calc_mode: e.target.value as any } : it
                        )
                      )
                    }
                    className="col-span-2 h-11 rounded-lg border border-border bg-background px-2 text-xs font-bold"
                  >
                    <option value="percentage">% do Over</option>
                    <option value="amount">Valor R$</option>
                  </select>
                  {ded.calc_mode === "percentage" ? (
                    <Input
                      type="number"
                      step="0.1"
                      value={ded.percentage}
                      onChange={(e) => {
                        const pct = parseFloat(e.target.value) || 0;
                        setOverDeductions((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, percentage: pct } : it))
                        );
                      }}
                      className="col-span-2 h-11 rounded-lg text-xs font-mono bg-background"
                    />
                  ) : (
                    <div className="col-span-2">
                      <CurrencyField
                        value={ded.amount_cents}
                        onChange={(cents) =>
                          setOverDeductions((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, amount_cents: cents ?? 0 } : it))
                          )
                        }
                        className="h-11 rounded-lg text-xs bg-background"
                      />
                    </div>
                  )}
                  <div className="col-span-3 h-11 rounded-lg bg-muted/40 border border-border/50 px-3 flex items-center justify-between text-xs font-mono">
                    <span className="text-muted-foreground">Deduzido:</span>
                    <strong className="text-destructive">-{formatMoney(ded.resolved_cents)}</strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOverDeductions((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 size-11 rounded-lg border border-border/60 hover:bg-destructive/10 text-destructive flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* BLOCO 4: Receita da Agência (Destaque Visual) */}
          <div className="p-5 rounded-lg border-2 border-primary/40 bg-primary/5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-xs font-black uppercase tracking-wider text-primary">
                Bloco 4 — Receita Bruta da Agência na Reserva
              </span>
              <p className="text-xs text-muted-foreground">
                Soma exata de <strong>Comissão Final ({formatMoney(liveCalc.commission_final_cents)})</strong> +{" "}
                <strong>Over Líquido ({formatMoney(liveCalc.over_net_final_cents)})</strong>
              </p>
            </div>
            <div className="text-right font-mono">
              <span className="text-2xl sm:text-3xl font-black text-primary">
                {formatMoney(liveCalc.agency_revenue_cents)}
              </span>
            </div>
          </div>

          {/* BLOCO 5: Custos Internos da Venda */}
          <div className="p-4 rounded-lg border border-border/60 bg-card space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs sm:text-sm font-black text-foreground flex items-center gap-2">
                <span className="size-6 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-mono text-xs">
                  5
                </span>
                <span>Bloco 5 — Custos Internos da Venda (Comissão Vendedor, Brindes, Taxas)</span>
              </h3>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setInternalCosts((prev) => [
                    ...prev,
                    {
                      cost_type: "comissao_vendedor",
                      description: "Comissão vendedor",
                      calc_mode: "amount",
                      percentage: 0,
                      amount_cents: 0,
                      beneficiary_name: "",
                      payment_status: "previsto",
                    },
                  ])
                }
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-1 cursor-pointer"
              >
                <Plus className="size-3.5" />
                <span>Adicionar Custo Interno</span>
              </Button>
            </div>

            {liveCalc.internal_costs_resolved.map((cost, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <select
                  value={cost.cost_type}
                  onChange={(e) =>
                    setInternalCosts((prev) =>
                      prev.map((it, i) =>
                        i === idx ? { ...it, cost_type: e.target.value as any } : it
                      )
                    )
                  }
                  className="col-span-3 h-11 rounded-lg border border-border bg-background px-2 text-xs"
                >
                  {INTERNAL_COST_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <Input
                  value={cost.description}
                  onChange={(e) =>
                    setInternalCosts((prev) =>
                      prev.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it))
                    )
                  }
                  placeholder="Descrição / Beneficiário"
                  className="col-span-4 h-11 rounded-lg text-xs bg-background"
                />
                <div className="col-span-2">
                  <CurrencyField
                    value={cost.amount_cents}
                    onChange={(cents) =>
                      setInternalCosts((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, amount_cents: cents ?? 0 } : it))
                      )
                    }
                    className="h-11 rounded-lg text-xs bg-background"
                  />
                </div>
                <select
                  value={cost.payment_status}
                  onChange={(e) =>
                    setInternalCosts((prev) =>
                      prev.map((it, i) =>
                        i === idx ? { ...it, payment_status: e.target.value as any } : it
                      )
                    )
                  }
                  className="col-span-2 h-11 rounded-lg border border-border bg-background px-2 text-xs font-semibold"
                >
                  <option value="previsto">Previsto</option>
                  <option value="pago">Pago</option>
                  <option value="cancelado">Cancelado</option>
                </select>
                <button
                  type="button"
                  onClick={() => setInternalCosts((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 size-11 rounded-lg border border-border/60 hover:bg-destructive/10 text-destructive flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </div>

          {/* BLOCO 6: Resultado da Venda e Margens */}
          <div className="p-5 rounded-lg border-2 border-emerald-500/40 bg-emerald-500/5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                Bloco 6 — Resultado Líquido Final da Venda (Lucro Real da Agência)
              </h3>
              <div className="flex items-center gap-2 font-mono text-xs font-bold">
                <Badge variant="outline" className="border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
                  Margem s/ Venda: {liveCalc.margin_on_sale_pct}%
                </Badge>
                <Badge variant="outline" className="border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
                  Margem s/ Receita: {liveCalc.margin_on_revenue_pct}%
                </Badge>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono pt-1">
              <div className="p-3 rounded-lg bg-background/80 border border-border/50">
                <span className="text-muted-foreground block">Venda Líquida</span>
                <strong className="text-sm text-foreground">{formatMoney(liveCalc.net_sale_cents)}</strong>
              </div>
              <div className="p-3 rounded-lg bg-background/80 border border-border/50">
                <span className="text-muted-foreground block">Receita Agência</span>
                <strong className="text-sm text-primary">{formatMoney(liveCalc.agency_revenue_cents)}</strong>
              </div>
              <div className="p-3 rounded-lg bg-background/80 border border-border/50">
                <span className="text-muted-foreground block">(-) Custos Internos</span>
                <strong className="text-sm text-destructive">-{formatMoney(liveCalc.internal_costs_cents)}</strong>
              </div>
              <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/40">
                <span className="text-emerald-800 dark:text-emerald-300 font-bold block">(=) Resultado Final</span>
                <strong className="text-base font-black text-emerald-700 dark:text-emerald-300">
                  {formatMoney(liveCalc.net_result_cents)}
                </strong>
              </div>
            </div>
          </div>

          {/* BLOCO 7 & 8: Recebimento da Operadora e Documento Fiscal (NF) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Bloco 7 */}
            <div className="p-4 rounded-lg border border-border/60 bg-card space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-2">
                <Building2 className="size-4 text-primary" />
                <span>Bloco 7 — Recebimento & Conciliação</span>
              </h3>
              <div className="space-y-2">
                <Label className="text-xs">Forma de Liquidação</Label>
                <select
                  value={settlementMethod}
                  onChange={(e) => setSettlementMethod(e.target.value as any)}
                  className="w-full h-11 rounded-lg border border-border bg-background px-3 text-xs font-semibold"
                >
                  {SETTLEMENT_METHODS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Status do Recebimento</Label>
                  <select
                    value={receivableStatus}
                    onChange={(e) => setReceivableStatus(e.target.value as any)}
                    className="w-full h-11 rounded-lg border border-border bg-background px-2 text-xs font-bold"
                  >
                    {RECEIVABLE_STATUSES.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Valor Já Recebido (R$)</Label>
                  <Input
                    value={receivedReais}
                    onChange={(e) => setReceivedReais(e.target.value)}
                    className="h-11 rounded-lg text-xs font-mono bg-background"
                  />
                </div>
              </div>
            </div>

            {/* Bloco 8 */}
            <div className="p-4 rounded-lg border border-border/60 bg-card space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                <Receipt className="size-4 text-primary" />
                <span>Bloco 8 — Documento Fiscal / Nota Fiscal</span>
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Status da Nota Fiscal</Label>
                  <select
                    value={invoiceStatus}
                    onChange={(e) => setInvoiceStatus(e.target.value as any)}
                    className="w-full h-11 rounded-lg border border-border bg-background px-2 text-xs font-bold"
                  >
                    {INVOICE_STATUSES.map((nf) => (
                      <option key={nf.id} value={nf.id}>
                        {nf.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Nº da Nota Fiscal</Label>
                  <Input
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder="Ex: NF-e 00412"
                    className="h-11 rounded-lg text-xs font-mono bg-background"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Motivo / Justificativa para o Log de Auditoria</Label>
                <Input
                  value={auditReason}
                  onChange={(e) => setAuditReason(e.target.value)}
                  placeholder="Ex: Conciliação fatura Orinter quinzena 1"
                  className="h-11 rounded-lg text-xs bg-background"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-border/50">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsSheetModalOpen(false)}
              className="h-11 px-4 rounded-lg text-xs font-bold cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={isSaving}
              onClick={handleSaveSheet}
              className="h-11 px-6 rounded-lg text-xs font-bold gap-2 cursor-pointer"
            >
              <ShieldCheck className="size-4" />
              <span>{isSaving ? "Salvando..." : "Salvar Composição Financeira"}</span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={taxShieldModalOpen} onOpenChange={setTaxShieldModalOpen}>
        <DialogContent className="max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Novo Lançamento Tributário</DialogTitle>
            <DialogDescription className="text-xs">
              Registre a base tributável real (take rate da agência) no livro-razão fiscal.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRecordTaxShieldEntry} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Código</Label>
                <Input
                  value={tsForm.entryCode}
                  onChange={(e) => setTsForm((p) => ({ ...p, entryCode: e.target.value }))}
                  placeholder="TS-2026-001"
                  className="h-11 rounded-lg text-xs"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Localizador</Label>
                <Input
                  value={tsForm.operatorLocator}
                  onChange={(e) => setTsForm((p) => ({ ...p, operatorLocator: e.target.value }))}
                  placeholder="LOC-9942"
                  className="h-11 rounded-lg text-xs"
                  required
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Operadora</Label>
                <Input
                  value={tsForm.operatorName}
                  onChange={(e) => setTsForm((p) => ({ ...p, operatorName: e.target.value }))}
                  placeholder="Orinter / CVC"
                  className="h-11 rounded-lg text-xs"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Cliente</Label>
                <Input
                  value={tsForm.clientName}
                  onChange={(e) => setTsForm((p) => ({ ...p, clientName: e.target.value }))}
                  placeholder="Nome do passageiro"
                  className="h-11 rounded-lg text-xs"
                  required
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Bruto (R$)</Label>
                <Input
                  value={tsForm.grossBrl}
                  onChange={(e) => setTsForm((p) => ({ ...p, grossBrl: e.target.value }))}
                  placeholder="5000.00"
                  className="h-11 rounded-lg text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Custo Op. (R$)</Label>
                <Input
                  value={tsForm.operatorCostBrl}
                  onChange={(e) => setTsForm((p) => ({ ...p, operatorCostBrl: e.target.value }))}
                  placeholder="4400.00"
                  className="h-11 rounded-lg text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Alíquota (%)</Label>
                <Input
                  value={tsForm.taxRatePct}
                  onChange={(e) => setTsForm((p) => ({ ...p, taxRatePct: e.target.value }))}
                  placeholder="6"
                  className="h-11 rounded-lg text-xs font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setTaxShieldModalOpen(false)} className="h-11 rounded-lg text-xs">
                Cancelar
              </Button>
              <Button type="submit" disabled={isSavingTaxShield} className="h-11 rounded-lg text-xs font-semibold">
                {isSavingTaxShield ? "Salvando..." : "Registrar"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
