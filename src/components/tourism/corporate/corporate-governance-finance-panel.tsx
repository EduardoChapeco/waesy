import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, Copy, CreditCard, FileText, Link2, Loader2, Plus, Receipt, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/state/states";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  generateCorporateTravelerMagicLink,
  getCorporateCreditLine,
  listCompanyTravelers,
  listCorporateContracts,
  listCorporateTravelAdvances,
  listCorporateTravelBudgets,
  listCorporateTravelExpenses,
  requestCorporateTravelAdvance,
  saveCorporateContract,
  saveCorporateCreditLine,
  saveCorporateTravelBudget,
  saveCorporateTravelExpense,
  updateCorporateTravelAdvanceStatus,
} from "@/services/corporate-travel.functions";
import { formatMoney } from "@/lib/money";

export interface CorporateGovernanceFinancePanelProps {
  agencyId: string;
  accounts: Array<{ id: string; company_id: string; company_name?: string | null; company?: { name?: string | null } | null }>;
}

export function CorporateGovernanceFinancePanel({
  agencyId,
  accounts,
}: CorporateGovernanceFinancePanelProps) {
  const [selectedCompanyId, setSelectedCompanyId] = useState(accounts[0]?.company_id || "");
  const [subTab, setSubTab] = useState<"contracts" | "credit" | "budgets" | "advances" | "expenses" | "magic">("contracts");

  const [contractNumber, setContractNumber] = useState("");
  const [contractTitle, setContractTitle] = useState("");
  const [billingDays, setBillingDays] = useState(30);
  const [feePercent, setFeePercent] = useState(5);
  const [savingContract, setSavingContract] = useState(false);

  const [creditLimitReais, setCreditLimitReais] = useState("50000");
  const [creditTerms, setCreditTerms] = useState<"15" | "30" | "45" | "60" | "90">("30");
  const [savingCredit, setSavingCredit] = useState(false);

  const [budgetDept, setBudgetDept] = useState("Comercial");
  const [budgetReais, setBudgetReais] = useState("15000");
  const [savingBudget, setSavingBudget] = useState(false);

  const [selectedTravelerId, setSelectedTravelerId] = useState("");
  const [advanceReais, setAdvanceReais] = useState("500");
  const [advancePurpose, setAdvancePurpose] = useState("");
  const [savingAdvance, setSavingAdvance] = useState(false);

  const [expenseCategory, setExpenseCategory] = useState<"meal" | "transport" | "hotel_extras" | "fuel" | "toll" | "parking" | "other">("meal");
  const [expenseReais, setExpenseReais] = useState("120");
  const [expenseMerchant, setExpenseMerchant] = useState("");
  const [savingExpense, setSavingExpense] = useState(false);

  const [magicUrl, setMagicUrl] = useState<string | null>(null);
  const [generatingMagic, setGeneratingMagic] = useState(false);

  const { data: contracts = [], refetch: refetchContracts } = useQuery<any[]>({
    queryKey: ["corp-contracts", selectedCompanyId, agencyId],
    queryFn: () => listCorporateContracts({ data: { companyId: selectedCompanyId || undefined, agencyId: agencyId || undefined } }),
    enabled: Boolean(agencyId),
  });

  const { data: creditLine, refetch: refetchCredit } = useQuery<any>({
    queryKey: ["corp-credit-line", selectedCompanyId, agencyId],
    queryFn: () => getCorporateCreditLine({ data: { companyId: selectedCompanyId, agencyId: agencyId || undefined } }),
    enabled: Boolean(selectedCompanyId),
  });

  const { data: budgets = [], refetch: refetchBudgets } = useQuery<any[]>({
    queryKey: ["corp-budgets", selectedCompanyId],
    queryFn: () => listCorporateTravelBudgets({ data: { companyId: selectedCompanyId } }),
    enabled: Boolean(selectedCompanyId),
  });

  const { data: advances = [], refetch: refetchAdvances } = useQuery<any[]>({
    queryKey: ["corp-advances", selectedCompanyId],
    queryFn: () => listCorporateTravelAdvances({ data: { companyId: selectedCompanyId } }),
    enabled: Boolean(selectedCompanyId),
  });

  const { data: expenses = [], refetch: refetchExpenses } = useQuery<any[]>({
    queryKey: ["corp-expenses", selectedCompanyId],
    queryFn: () => listCorporateTravelExpenses({ data: { companyId: selectedCompanyId } }),
    enabled: Boolean(selectedCompanyId),
  });

  const { data: travelers = [] } = useQuery<any[]>({
    queryKey: ["corp-travelers", selectedCompanyId],
    queryFn: () => listCompanyTravelers({ data: { companyId: selectedCompanyId } }),
    enabled: Boolean(selectedCompanyId),
  });

  if (accounts.length === 0) {
    return (
      <EmptyState
        title="Nenhuma conta corporativa vinculada"
        description="Vincule uma empresa cliente na aba Empresas para gerenciar contratos, crédito, orçamentos e reembolsos."
      />
    );
  }

  const effectiveTravelerId = selectedTravelerId || travelers[0]?.id || "";

  const handleSaveContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompanyId || !agencyId || !contractNumber.trim() || !contractTitle.trim()) {
      toast.error("Informe empresa, número e título do contrato corporativo.");
      return;
    }
    setSavingContract(true);
    try {
      await saveCorporateContract({
        data: {
          companyId: selectedCompanyId,
          agencyId,
          contractNumber: contractNumber.trim(),
          title: contractTitle.trim(),
          billingTermsDays: billingDays,
          agencyFeePercent: feePercent,
          status: "active",
        },
      });
      setContractNumber("");
      setContractTitle("");
      toast.success("Contrato corporativo registrado.");
      await refetchContracts();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar contrato.");
    } finally {
      setSavingContract(false);
    }
  };

  const handleSaveCredit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompanyId || !agencyId) return;
    const limitCents = Math.max(0, Math.round((Number(creditLimitReais) || 0) * 100));
    setSavingCredit(true);
    try {
      await saveCorporateCreditLine({
        data: {
          id: creditLine?.id,
          companyId: selectedCompanyId,
          agencyId,
          creditLimitCents: limitCents,
          availableLimitCents: limitCents,
          reservedLimitCents: Number(creditLine?.reserved_limit_cents || 0),
          paymentTermsDays: creditTerms,
          billingCycle: "monthly",
          status: "active",
        },
      });
      toast.success("Linha de crédito corporativa atualizada.");
      await refetchCredit();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar linha de crédito.");
    } finally {
      setSavingCredit(false);
    }
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompanyId) return;
    setSavingBudget(true);
    try {
      await saveCorporateTravelBudget({
        data: {
          companyId: selectedCompanyId,
          fiscalYear: new Date().getFullYear(),
          department: budgetDept.trim() || "Geral",
          budgetCents: Math.max(0, Math.round((Number(budgetReais) || 0) * 100)),
        },
      });
      toast.success("Orçamento de viagem registrado.");
      await refetchBudgets();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar orçamento.");
    } finally {
      setSavingBudget(false);
    }
  };

  const handleRequestAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompanyId || !effectiveTravelerId || !advancePurpose.trim()) {
      toast.error("Selecione um viajante e informe a finalidade do adiantamento.");
      return;
    }
    setSavingAdvance(true);
    try {
      await requestCorporateTravelAdvance({
        data: {
          companyId: selectedCompanyId,
          travelerId: effectiveTravelerId,
          requestedAmountCents: Math.max(100, Math.round((Number(advanceReais) || 0) * 100)),
          purpose: advancePurpose.trim(),
        },
      });
      setAdvancePurpose("");
      toast.success("Adiantamento solicitado.");
      await refetchAdvances();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao solicitar adiantamento.");
    } finally {
      setSavingAdvance(false);
    }
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompanyId || !effectiveTravelerId) {
      toast.error("Cadastre/selecione um viajante corporativo para registrar despesa.");
      return;
    }
    setSavingExpense(true);
    try {
      await saveCorporateTravelExpense({
        data: {
          companyId: selectedCompanyId,
          travelerId: effectiveTravelerId,
          category: expenseCategory,
          amountCents: Math.max(100, Math.round((Number(expenseReais) || 0) * 100)),
          merchantName: expenseMerchant.trim() || null,
        },
      });
      setExpenseMerchant("");
      toast.success("Despesa registrada para prestação de contas.");
      await refetchExpenses();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar despesa.");
    } finally {
      setSavingExpense(false);
    }
  };

  const handleGenerateMagicLink = async () => {
    if (!selectedCompanyId || !effectiveTravelerId) {
      toast.error("Selecione um viajante corporativo.");
      return;
    }
    setGeneratingMagic(true);
    try {
      const res: any = await generateCorporateTravelerMagicLink({
        data: { travelerId: effectiveTravelerId, companyId: selectedCompanyId, expiresInDays: 7 },
      });
      const url = `${typeof window !== "undefined" ? window.location.origin : ""}/corporativo/viajante?token=${res.token}`;
      setMagicUrl(url);
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(url).catch(() => null);
      }
      toast.success("Magic Link gerado e copiado (validade 7 dias).");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar Magic Link.");
    } finally {
      setGeneratingMagic(false);
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3 pb-4 border-b border-border/60">
        <div className="space-y-1 min-w-56">
          <Label className="text-xs font-semibold flex items-center gap-1">
            <Building2 className="size-3.5 text-primary" />
            <span>Empresa Corporativa</span>
          </Label>
          <Select value={selectedCompanyId} onValueChange={setSelectedCompanyId}>
            <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg">
              <SelectValue placeholder="Selecione a empresa..." />
            </SelectTrigger>
            <SelectContent>
              {accounts.map((acc) => (
                <SelectItem key={acc.company_id} value={acc.company_id}>
                  {acc.company_name || acc.company?.name || acc.company_id.slice(0, 8)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: "contracts", label: "Contratos", icon: FileText },
              { id: "credit", label: "Crédito B2B", icon: CreditCard },
              { id: "budgets", label: "Orçamentos", icon: Wallet },
              { id: "advances", label: "Adiantamentos", icon: Plus },
              { id: "expenses", label: "Reembolsos", icon: Receipt },
              { id: "magic", label: "Magic Link", icon: Link2 },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <Button
                key={item.id}
                type="button"
                variant={subTab === item.id ? "secondary" : "outline"}
                onClick={() => setSubTab(item.id)}
                className="h-11 min-h-11 px-3 text-xs font-semibold gap-1 rounded-lg cursor-pointer"
              >
                <Icon className="size-3.5" />
                <span>{item.label}</span>
              </Button>
            );
          })}
        </div>
      </div>

      {subTab === "contracts" && (
        <div className="space-y-4">
          <form onSubmit={handleSaveContract} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Input value={contractNumber} onChange={(e) => setContractNumber(e.target.value)} placeholder="Nº Contrato (ex: B2B-2026-01)" className="h-11 text-xs font-mono rounded-lg" />
            <Input value={contractTitle} onChange={(e) => setContractTitle(e.target.value)} placeholder="Título / SLA Corporativo" className="h-11 text-xs rounded-lg sm:col-span-2" />
            <div className="flex gap-2">
              <Input type="number" min={0} value={billingDays} onChange={(e) => setBillingDays(Number(e.target.value) || 0)} placeholder="Prazo (d)" className="h-11 text-xs font-mono rounded-lg w-24" />
              <Input type="number" min={0} step={0.5} value={feePercent} onChange={(e) => setFeePercent(Number(e.target.value) || 0)} placeholder="Fee %" className="h-11 text-xs font-mono rounded-lg w-24" />
              <Button type="submit" disabled={savingContract} className="h-11 min-h-11 px-4 text-xs font-semibold rounded-lg shrink-0 cursor-pointer">
                {savingContract ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : "Salvar"}
              </Button>
            </div>
          </form>
          {contracts.length === 0 ? (
            <EmptyState title="Nenhum contrato corporativo" description="Cadastre acima o contrato SLA e prazo de faturamento." />
          ) : (
            <div className="divide-y divide-border/60 border-t border-border/60">
              {contracts.map((c: any) => (
                <div key={c.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-foreground">{c.title}</p>
                    <p className="text-muted-foreground font-mono">
                      {c.contract_number} · Faturamento {c.billing_terms_days}d · Fee {c.agency_fee_percent}%
                    </p>
                  </div>
                  <Badge variant="outline">{c.status}</Badge>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === "credit" && (
        <form onSubmit={handleSaveCredit} className="space-y-4 max-w-xl">
          <div className="flex items-center justify-between text-xs pb-2 border-b border-border/50">
            <span className="text-muted-foreground">Limite Disponível Atual:</span>
            <span className="font-mono font-bold text-foreground">
              {creditLine ? formatMoney(Number(creditLine.available_limit_cents || 0)) : "Não configurado"}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Limite Rotativo (R$)</Label>
              <Input type="number" min={0} value={creditLimitReais} onChange={(e) => setCreditLimitReais(e.target.value)} className="h-11 text-xs font-mono rounded-lg" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Prazo de Pagamento</Label>
              <Select value={creditTerms} onValueChange={(v) => setCreditTerms(v as any)}>
                <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="15">15 dias</SelectItem>
                  <SelectItem value="30">30 dias</SelectItem>
                  <SelectItem value="45">45 dias</SelectItem>
                  <SelectItem value="60">60 dias</SelectItem>
                  <SelectItem value="90">90 dias</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <Button type="submit" variant="secondary" disabled={savingCredit} className="h-11 min-h-11 px-5 text-xs font-semibold rounded-lg cursor-pointer">
            {savingCredit ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none mr-2" /> : null}
            Salvar Linha de Crédito
          </Button>
        </form>
      )}

      {subTab === "budgets" && (
        <div className="space-y-4">
          <form onSubmit={handleSaveBudget} className="flex flex-wrap items-center gap-3">
            <Input value={budgetDept} onChange={(e) => setBudgetDept(e.target.value)} placeholder="Departamento / Centro de Custo" className="h-11 text-xs rounded-lg flex-1 min-w-44" />
            <Input type="number" min={0} value={budgetReais} onChange={(e) => setBudgetReais(e.target.value)} placeholder="Orçamento Anual (R$)" className="h-11 text-xs font-mono rounded-lg w-40" />
            <Button type="submit" variant="secondary" disabled={savingBudget} className="h-11 min-h-11 px-4 text-xs font-semibold rounded-lg cursor-pointer">
              {savingBudget ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : "Salvar Orçamento"}
            </Button>
          </form>
          {budgets.length === 0 ? (
            <EmptyState title="Nenhum orçamento cadastrado" description="Defina tetos por centro de custo acima." />
          ) : (
            <div className="divide-y divide-border/60 border-t border-border/60">
              {budgets.map((b: any) => (
                <div key={b.id} className="py-3 flex items-center justify-between text-xs">
                  <span className="font-bold text-foreground">
                    {b.department || b.cost_center || "Geral"} ({b.fiscal_year})
                  </span>
                  <span className="font-mono text-primary font-bold">
                    {formatMoney(Number(b.budget_cents || 0))}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {(subTab === "advances" || subTab === "expenses" || subTab === "magic") && (
        <div className="space-y-4">
          <div className="space-y-1 max-w-md">
            <Label className="text-xs font-semibold">Viajante Corporativo</Label>
            <Select value={effectiveTravelerId} onValueChange={setSelectedTravelerId}>
              <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg">
                <SelectValue placeholder="Selecione o viajante..." />
              </SelectTrigger>
              <SelectContent>
                {travelers.map((t: any) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.full_name} ({t.document_number})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {subTab === "advances" && (
            <div className="space-y-4">
              <form onSubmit={handleRequestAdvance} className="flex flex-wrap items-center gap-3">
                <Input type="number" min={1} value={advanceReais} onChange={(e) => setAdvanceReais(e.target.value)} placeholder="Valor (R$)" className="h-11 text-xs font-mono rounded-lg w-32" />
                <Input value={advancePurpose} onChange={(e) => setAdvancePurpose(e.target.value)} placeholder="Finalidade do adiantamento..." className="h-11 text-xs rounded-lg flex-1 min-w-48" />
                <Button type="submit" variant="secondary" disabled={savingAdvance || !effectiveTravelerId} className="h-11 min-h-11 px-4 text-xs font-semibold rounded-lg cursor-pointer">
                  {savingAdvance ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : "Solicitar"}
                </Button>
              </form>
              {advances.length === 0 ? (
                <EmptyState title="Nenhum adiantamento" description="Solicite diárias ou adiantamentos acima." />
              ) : (
                <div className="divide-y divide-border/60 border-t border-border/60">
                  {advances.map((adv: any) => (
                    <div key={adv.id} className="py-3 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-bold text-foreground">{adv.purpose}</p>
                        <p className="text-muted-foreground font-mono">
                          {formatMoney(Number(adv.requested_amount_cents || 0))} · {adv.status}
                        </p>
                      </div>
                      {adv.status === "pending" && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={async () => {
                            await updateCorporateTravelAdvanceStatus({
                              data: { id: adv.id, status: "approved", approvedAmountCents: adv.requested_amount_cents },
                            });
                            toast.success("Adiantamento aprovado.");
                            void refetchAdvances();
                          }}
                          className="h-11 min-h-11 px-3 text-xs rounded-lg cursor-pointer"
                        >
                          Aprovar
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {subTab === "expenses" && (
            <div className="space-y-4">
              <form onSubmit={handleSaveExpense} className="flex flex-wrap items-center gap-3">
                <Select value={expenseCategory} onValueChange={(v) => setExpenseCategory(v as any)}>
                  <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="meal">Alimentação</SelectItem>
                    <SelectItem value="transport">Transporte</SelectItem>
                    <SelectItem value="hotel_extras">Extras Hotel</SelectItem>
                    <SelectItem value="fuel">Combustível</SelectItem>
                    <SelectItem value="toll">Pedágio</SelectItem>
                    <SelectItem value="parking">Estacionamento</SelectItem>
                    <SelectItem value="other">Outro</SelectItem>
                  </SelectContent>
                </Select>
                <Input type="number" min={1} value={expenseReais} onChange={(e) => setExpenseReais(e.target.value)} placeholder="Valor (R$)" className="h-11 text-xs font-mono rounded-lg w-32" />
                <Input value={expenseMerchant} onChange={(e) => setExpenseMerchant(e.target.value)} placeholder="Estabelecimento" className="h-11 text-xs rounded-lg flex-1 min-w-44" />
                <Button type="submit" variant="secondary" disabled={savingExpense || !effectiveTravelerId} className="h-11 min-h-11 px-4 text-xs font-semibold rounded-lg cursor-pointer">
                  {savingExpense ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : "Lançar"}
                </Button>
              </form>
              {expenses.length === 0 ? (
                <EmptyState title="Nenhuma despesa registrada" description="Lance notas de reembolso acima." />
              ) : (
                <div className="divide-y divide-border/60 border-t border-border/60">
                  {expenses.map((exp: any) => (
                    <div key={exp.id} className="py-3 flex items-center justify-between text-xs">
                      <span>
                        {exp.merchant_name || exp.category} · {exp.expense_date}
                      </span>
                      <span className="font-mono font-bold text-foreground">
                        {formatMoney(Number(exp.amount_cents || 0))}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {subTab === "magic" && (
            <div className="space-y-3">
              <Button
                type="button"
                variant="secondary"
                disabled={generatingMagic || !effectiveTravelerId}
                onClick={() => void handleGenerateMagicLink()}
                className="h-11 min-h-11 px-4 text-xs font-semibold gap-2 rounded-lg cursor-pointer"
              >
                {generatingMagic ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Link2 className="size-4" />}
                <span>Gerar Magic Link do Viajante (7 dias)</span>
              </Button>
              {magicUrl && (
                <div className="flex items-center gap-2">
                  <Input readOnly value={magicUrl} className="h-11 text-xs font-mono rounded-lg" />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard?.writeText(magicUrl);
                      toast.success("Link copiado.");
                    }}
                    className="h-11 min-h-11 px-3 text-xs rounded-lg shrink-0 cursor-pointer"
                  >
                    <Copy className="size-4" />
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
