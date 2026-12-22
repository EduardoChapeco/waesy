import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { DollarSign, CheckCircle, Users, Percent, Edit2, FileSpreadsheet, TrendingUp, Clock, CheckCircle2, Wallet, ArrowDownLeft, Loader2, ShieldCheck, Award, BarChart3, SlidersHorizontal, Scale } from "lucide-react";
import { toast } from "sonner";
import { useState, useMemo, useEffect } from "react";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { CommercialPoliciesPanel } from "@/components/commercial/commercial-governance-drawer";
import { PartnerLawAgreementDialog } from "@/components/booking/partner-law-agreement-dialog";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { EmptyState } from "@/components/state/states";
import { Input } from "@/components/ui/input";
import { listCommissions, payCommission, payAllPendingCommissionsForSeller, listSellers, updateSellerCommissionRate, toggleSellerCommissionEnabled } from "@/services/commission.functions";
import { listCommissionRules, saveCommissionRule } from "@/services/growth.functions";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/datetime";
import { playCashRegisterSound } from "@/lib/audio-chimes";

export const Route = createFileRoute("/workspace/financeiro/comissoes")({
  head: () => ({ meta: [{ title: "Comissões" }] }),
  loader: async () => {
    try {
      const [commissions, sellers, dynamicRules] = await Promise.all([
        listCommissions(),
        listSellers(),
        listCommissionRules().catch(() => []),
      ]);
      return {
        commissions: Array.isArray(commissions) ? commissions : [],
        sellers: Array.isArray(sellers) ? sellers : [],
        dynamicRules: Array.isArray(dynamicRules) ? dynamicRules : [],
      };
    } catch (err) {
      console.error("[loader:workspace.financeiro.comissoes] Unhandled loader error:", err);
      return { commissions: [], sellers: [], dynamicRules: [] };
    }
  },
  component: CommissionsPage,
});

function CommissionsPage() {
  const data = (Route.useLoaderData?.() as any) || {};
  const [commissions, setCommissions] = useState<any[]>(data.commissions || []);
  const [sellers, setSellers] = useState<any[]>(data.sellers || []);
  const [dynamicRules, setDynamicRules] = useState<any[]>(data.dynamicRules || []);
  const [newRuleSellerId, setNewRuleSellerId] = useState<string>("");
  const [newRuleRate, setNewRuleRate] = useState<string>("");
  const [savingRule, setSavingRule] = useState(false);
  const router = useRouter();
  const navigate = useNavigate();

  useEffect(() => {
    setCommissions(Array.isArray(data.commissions) ? data.commissions : []);
    setSellers(Array.isArray(data.sellers) ? data.sellers : []);
    setDynamicRules(Array.isArray(data.dynamicRules) ? data.dynamicRules : []);
  }, [data.commissions, data.sellers, data.dynamicRules]);

  // Visão & Filtros do Extrato
  const [activeTab, setActiveTab] = useState<"dashboard" | "extrato" | "equipe">("extrato");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "paid" | "refunds">("all");

  // Ações
  const [payingId, setPayingId] = useState<string | null>(null);
  const [payingSellerId, setPayingSellerId] = useState<string | null>(null);
  const [editingSellerId, setEditingSellerId] = useState<string | null>(null);
  const [editingRate, setEditingRate] = useState<string>("");
  const [partnerAgreementTarget, setPartnerAgreementTarget] = useState<{ employeeId: string; name: string } | null>(null);

  // ── KPIS FINANCEIROS DE COMISSÕES ────────────────────────────────────────
  const kpis = useMemo(() => {
    let totalPaidCents = 0;
    let totalPendingCents = 0;
    let totalPaidCount = 0;

    commissions.forEach((c) => {
      if (c.status === "paid") {
        totalPaidCents += c.amountCents || 0;
        totalPaidCount += 1;
      } else if (c.status === "pending") {
        totalPendingCents += c.amountCents || 0;
      }
    });

    const avgCommissionCents = totalPaidCount > 0 ? Math.round(totalPaidCents / totalPaidCount) : 0;

    return {
      totalPaidCents,
      totalPendingCents,
      activeSellers: sellers.length,
      avgCommissionCents,
      totalCount: commissions.length,
    };
  }, [commissions, sellers]);

  // Saldo pendente agrupado por employeeId (evita colisão por homônimos)
  const sellerPendingMap = useMemo(() => {
    const map = new Map<string, { totalPendingCents: number; count: number }>();
    commissions.forEach((c) => {
      if (c.status === "pending") {
        const key = c.employeeId || sellers.find((s) => s.full_name === c.sellerName)?.id || c.sellerName;
        const current = map.get(key) || { totalPendingCents: 0, count: 0 };
        map.set(key, {
          totalPendingCents: current.totalPendingCents + (c.amountCents || 0),
          count: current.count + 1,
        });
      }
    });
    return map;
  }, [commissions, sellers]);

  // ── FILTRO & BUSCA DO EXTRATO ────────────────────────────────────────────
  const filteredCommissions = useMemo(() => {
    return commissions.filter((c) => {
      // Filtro Status
      if (statusFilter === "pending" && c.status !== "pending") return false;
      if (statusFilter === "paid" && c.status !== "paid") return false;
      if (statusFilter === "refunds" && c.amountCents >= 0 && c.status !== "reversed" && c.status !== "cancelled") return false;

      // Busca texto
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const seller = (c.sellerName || "").toLowerCase();
        const token = (c.orderToken || "").toLowerCase();
        const id = (c.id || "").toLowerCase();
        return seller.includes(term) || token.includes(term) || id.includes(term);
      }

      return true;
    });
  }, [commissions, statusFilter, searchTerm]);

  // ── AÇÕES DE LIQUIDAÇÃO ──────────────────────────────────────────────────
  const handlePay = async (id: string, sellerName?: string) => {
    setPayingId(id);
    try {
      await payCommission({ data: { commissionId: id } });
      playCashRegisterSound();
      toast.success(`Comissão de ${sellerName || "venda"} liquidada com sucesso!`);
      setCommissions((prev) =>
        prev.map((c) => (c.id === id ? { ...c, status: "paid", paidAt: new Date().toISOString() } : c)),
      );
      router.invalidate();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao pagar comissão");
    } finally {
      setPayingId(null);
    }
  };

  const handlePayAllForSeller = async (sellerId: string, sellerName: string) => {
    setPayingSellerId(sellerId);
    try {
      const res = await payAllPendingCommissionsForSeller({ data: { sellerId } });
      playCashRegisterSound();
      toast.success(`Folha de comissões quitada! ${res.count} lançamentos liquidados (${formatMoney(res.totalSettledCents)}).`);
      setCommissions((prev) =>
        prev.map((c) =>
          (c.employeeId ? c.employeeId === sellerId : c.sellerName === sellerName) && c.status === "pending"
            ? { ...c, status: "paid", paidAt: new Date().toISOString() }
            : c,
        ),
      );
      router.invalidate();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao quitar folha do vendedor");
    } finally {
      setPayingSellerId(null);
    }
  };

  const handleSaveRate = async (sellerId: string) => {
    try {
      const rate = Number(editingRate.replace(",", "."));
      if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
        toast.error("Taxa inválida. Use um valor entre 0 e 100.");
        return;
      }
      await updateSellerCommissionRate({ data: { sellerId, rate } });
      toast.success("Taxa de comissão atualizada com sucesso!");
      setSellers((prev) =>
        prev.map((s) => (s.id === sellerId ? { ...s, commission_rate: rate } : s)),
      );
      setEditingSellerId(null);
      router.invalidate();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao atualizar taxa");
    }
  };

  const handleToggleSellerCommission = async (sellerId: string, enabled: boolean, name?: string) => {
    try {
      await toggleSellerCommissionEnabled({ data: { sellerId, enabled } });
      setSellers((prev) =>
        prev.map((s) => (s.id === sellerId ? { ...s, commission_enabled: enabled } : s)),
      );
      toast.success(
        enabled
          ? `Comissão ativada para ${name || "vendedor"}.`
          : `Comissão desativada para ${name || "vendedor"}.`,
      );
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao atualizar status de comissão.");
    }
  };

  const handleCreateDynamicRule = async () => {
    const rate = Number(newRuleRate.replace(",", "."));
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      toast.error("Informe uma taxa válida entre 0 e 100.");
      return;
    }
    setSavingRule(true);
    try {
      await saveCommissionRule({
        data: {
          seller_id: newRuleSellerId || null,
          rate_percentage: rate,
          status: "active",
        },
      });
      toast.success("Regra dinâmica de comissão criada.");
      setNewRuleSellerId("");
      setNewRuleRate("");
      router.invalidate();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar regra dinâmica.");
    } finally {
      setSavingRule(false);
    }
  };

  const handleToggleDynamicRule = async (rule: any) => {
    const nextStatus = rule.status === "active" ? "inactive" : "active";
    try {
      await saveCommissionRule({
        data: {
          id: rule.id,
          seller_id: rule.seller_id || null,
          product_id: rule.product_id || null,
          rate_percentage: Number(rule.rate_percentage || 0),
          status: nextStatus,
          valid_until: rule.valid_until || null,
        },
      });
      setDynamicRules((prev) =>
        prev.map((r) => (r.id === rule.id ? { ...r, status: nextStatus } : r)),
      );
      toast.success(nextStatus === "active" ? "Regra ativada." : "Regra desativada.");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao atualizar regra.");
    }
  };

  // ── EXPORTAÇÃO CSV ───────────────────────────────────────────────────────
  const handleExportCSV = () => {
    if (filteredCommissions.length === 0) {
      toast.info("Nenhuma comissão para exportar.");
      return;
    }

    const headers = [
      "ID",
      "Vendedor",
      "Pedido",
      "Valor do Pedido (R$)",
      "Comissao (R$)",
      "Status",
      "Data de Criacao",
      "Data de Pagamento",
    ];

    const rows = filteredCommissions.map((c) => [
      c.id,
      `"${c.sellerName}"`,
      c.orderToken || "-",
      (c.orderTotal / 100).toFixed(2),
      (c.amountCents / 100).toFixed(2),
      c.status,
      c.createdAt || "-",
      c.paidAt || "-",
    ].join(";"));

    const csvContent = "\uFEFF" + [headers.join(";"), ...rows].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `extrato-comissoes-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("Extrato de comissões exportado em CSV com sucesso!");
  };

  return (
    <div className="w-full px-0 sm:px-0 space-y-6 pb-20 animate-in fade-in duration-200">
      <WorkspaceCanonicalToolbar
        title="Comissões"
        tabs={[
          { id: "dashboard", label: "Visão Geral", icon: BarChart3 },
          { id: "extrato", label: "Extrato de Comissões", icon: DollarSign, count: commissions.length },
          { id: "equipe", label: "Equipe & Regras", icon: Users, count: sellers.length },
        ]}
        activeTab={activeTab}
        onTabChange={(id) => setActiveTab(id as typeof activeTab)}
        onOpenDashboard={activeTab !== "dashboard" ? () => setActiveTab("dashboard") : undefined}
        dashboardLabel="Dashboard"
        searchValue={activeTab === "extrato" ? searchTerm : undefined}
        onSearchChange={activeTab === "extrato" ? setSearchTerm : undefined}
        searchPlaceholder="Buscar por vendedor ou pedido..."
        filters={
          activeTab === "extrato"
            ? [
                {
                  id: "status",
                  label: "Status",
                  value: statusFilter,
                  defaultValue: "all",
                  options: [
                    { label: `Todas (${commissions.length})`, value: "all" },
                    { label: `Pendentes (${commissions.filter((c) => c.status === "pending").length})`, value: "pending" },
                    { label: `Pagas (${commissions.filter((c) => c.status === "paid").length})`, value: "paid" },
                    { label: `Estornos (${commissions.filter((c) => c.amountCents < 0).length})`, value: "refunds" },
                  ],
                  onChange: (val) => setStatusFilter(val as typeof statusFilter),
                },
              ]
            : undefined
        }
        secondaryActions={[
          {
            label: "Exportar CSV",
            icon: FileSpreadsheet,
            onClick: handleExportCSV,
          },
          {
            label: "Vendas & Premiação",
            icon: Award,
            onClick: () => void navigate({ to: "/workspace/turismo/minhas-vendas" }),
          },
          {
            label: "Operadoras (Turismo)",
            icon: ShieldCheck,
            onClick: () => void navigate({ to: "/workspace/turismo/comissoes" }),
          },
        ]}
      />

      {activeTab === "dashboard" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1 shadow-2xs">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                <CheckCircle2 className="size-3.5 text-emerald-600" />
                Total Pago em Comissões
              </span>
              <div className="text-2xl font-mono font-bold text-emerald-600 dark:text-emerald-400">
                {formatMoney(kpis.totalPaidCents)}
              </div>
              <p className="text-xs text-muted-foreground font-mono">
                Repasses liquidados à equipe
              </p>
            </div>

            <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1 shadow-2xs">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                <Clock className="size-3.5 text-warning-strong" />
                Pendente a Quitar
              </span>
              <div className="text-2xl font-mono font-bold text-warning-strong">
                {formatMoney(kpis.totalPendingCents)}
              </div>
              <p className="text-xs text-muted-foreground font-mono">
                Aguardando liberação financeira
              </p>
            </div>

            <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1 shadow-2xs">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                <TrendingUp className="size-3.5 text-primary" />
                Média por Pedido
              </span>
              <div className="text-2xl font-mono font-bold text-foreground">
                {formatMoney(kpis.avgCommissionCents)}
              </div>
              <p className="text-xs text-muted-foreground font-mono">
                Comissão média calculada
              </p>
            </div>

            <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1 shadow-2xs">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                <Users className="size-3.5 text-foreground" />
                Vendedores Ativos
              </span>
              <div className="text-2xl font-mono font-bold text-foreground">
                {kpis.activeSellers}
              </div>
              <p className="text-xs text-muted-foreground font-mono">
                Membros da equipe comercial
              </p>
            </div>
          </div>

          <div className="p-3 rounded-xl border border-border bg-muted/40 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-foreground">
              <Award className="size-4 text-primary shrink-0" />
              <span>
                Para agências de viagens: gestão de Over, borderôs de operadoras e recibos automáticos de <strong>premiação por desempenho comercial</strong>.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button asChild variant="outline" size="sm" className="h-11 min-h-11 sm:h-9 focus-visible:ring-2">
                <Link to="/workspace/turismo/minhas-vendas">Vendas & Recibos de Premiação</Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="h-11 min-h-11 sm:h-9 focus-visible:ring-2">
                <Link to="/workspace/turismo/comissoes">Comissões & Operadoras</Link>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── ABA 1: EXTRATO ── */}
      {activeTab === "extrato" && (
        <div className="space-y-4">

          {filteredCommissions.length === 0 ? (
            <EmptyState
              title="Nenhuma comissão encontrada"
              description="Nenhum lançamento corresponde aos filtros ou termos pesquisados."
            />
          ) : (
            <div className="bg-card rounded-lg border border-border/70 overflow-hidden shadow-2xs">
              <Table>
                <TableHeader>
                  <TableRow className="border-border/60 hover:bg-transparent">
                    <TableHead className="text-xs font-bold">Vendedor(a)</TableHead>
                    <TableHead className="text-xs font-bold font-mono">Pedido</TableHead>
                    <TableHead className="text-xs font-bold font-mono">Valor Venda</TableHead>
                    <TableHead className="text-xs font-bold font-mono">Comissão</TableHead>
                    <TableHead className="text-xs font-bold">Status</TableHead>
                    <TableHead className="text-right text-xs font-bold">Ação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCommissions.map((c: any) => (
                    <TableRow key={c.id} className="border-border/40 hover:bg-muted/30 transition-colors">
                      <TableCell className="text-xs font-medium text-foreground">
                        {c.sellerName}
                      </TableCell>
                      <TableCell className="font-mono text-xs font-bold text-primary">
                        <div className="flex items-center gap-2">
                          <span>#{c.orderToken || (c.sourceId || c.id).slice(0, 8)}</span>
                          {c.sourceType && c.sourceType !== "order" && (
                            <Badge variant="secondary" className="text-xs font-normal capitalize">
                              {c.sourceType === "pdv"
                                ? "PDV"
                                : c.sourceType === "booking"
                                  ? "Agenda"
                                  : c.sourceType === "service_order"
                                    ? "OS"
                                    : c.sourceType === "service_package"
                                      ? "Pacote"
                                      : c.sourceType === "event_ticket"
                                        ? "Evento"
                                        : c.sourceType === "deal"
                                          ? "Negociação"
                                          : c.sourceType === "commercial_invoice"
                                            ? "Fatura"
                                            : c.sourceType === "reversal"
                                              ? "Estorno"
                                              : c.sourceType}
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {formatMoney(c.orderTotal)}
                      </TableCell>
                      <TableCell
                        className={`font-mono text-xs font-bold ${
                          c.amountCents < 0 ? "text-rose-600" : "text-emerald-600 dark:text-emerald-400"
                        }`}
                      >
                        {formatMoney(c.amountCents)}
                        {c.amountCents < 0 && (
                          <span className="ml-1 text-xs text-muted-foreground font-normal">
                            (Estorno)
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        {c.status === "paid" ? (
                          <Badge className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold">
                            Paga
                          </Badge>
                        ) : c.status === "reversed" || c.status === "cancelled" ? (
                          <Badge variant="outline" className="text-rose-600 border-rose-500/30 bg-rose-500/10 text-xs font-bold">
                            {c.status === "reversed" ? "Estornada" : "Cancelada"}
                          </Badge>
                        ) : c.amountCents < 0 ? (
                          <Badge variant="outline" className="text-rose-600 border-rose-500/30 bg-rose-500/10 text-xs font-bold">
                            Estorno Pendente
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-warning-strong border-warning/30 bg-warning/10 text-xs font-bold">
                            A Pagar
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {c.status === "pending" && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={payingId === c.id}
                            onClick={() => handlePay(c.id, c.sellerName)}
                            className="h-8 rounded-lg text-xs font-bold text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/10 cursor-pointer min-h-11 sm:min-h-0"
                          >
                            <CheckCircle className="size-3.5 mr-1" />
                            {payingId === c.id ? "Quitando..." : "Pagar"}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {/* ── ABA 2: EQUIPE, REGRAS & QUITAÇÃO EM LOTE ── */}
      {activeTab === "equipe" && (
        <div className="space-y-6">
          <CommercialPoliciesPanel
            title="Políticas de Comissão da Loja"
            description="Ative ou desative o cálculo de comissões da empresa e defina os percentuais padrão."
            sections={["comissoes"]}
            defaultTab="comissoes"
            onSaved={() => {
              router.invalidate();
            }}
          />
          <div className="bg-card rounded-lg border border-border/70 overflow-hidden shadow-2xs">
            <Table>
              <TableHeader>
                <TableRow className="border-border/60 hover:bg-transparent">
                  <TableHead className="text-xs font-bold">Profissional</TableHead>
                  <TableHead className="text-xs font-bold">Cargo</TableHead>
                  <TableHead className="text-xs font-bold">Comissão Ativa</TableHead>
                  <TableHead className="text-xs font-bold font-mono">Taxa Padrão (%)</TableHead>
                  <TableHead className="text-xs font-bold font-mono">Saldo Pendente</TableHead>
                  <TableHead className="text-right text-xs font-bold">Ações de Folha</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sellers.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-muted-foreground text-xs">
                      Nenhum profissional ou vendedor cadastrado na equipe.
                    </TableCell>
                  </TableRow>
                ) : (
                  sellers.map((seller: any) => {
                    const pendingInfo = sellerPendingMap.get(seller.id) || sellerPendingMap.get(seller.full_name) || {
                      totalPendingCents: 0,
                      count: 0,
                    };
                    const isEditing = editingSellerId === seller.id;
                    const isEnabled = seller.commission_enabled !== false;

                    return (
                      <TableRow key={seller.id} className="border-border/40 hover:bg-muted/30 transition-colors">
                        <TableCell className="font-medium text-xs">
                          <div className="font-bold text-foreground">{seller.full_name || "Sem nome"}</div>
                          <div className="text-xs text-muted-foreground font-mono">{seller.email || "Sem e-mail"}</div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-xs font-bold capitalize">
                            {seller.role}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Switch
                              aria-label={`Ativar comissão de ${seller.full_name || "vendedor"}`}
                              checked={isEnabled}
                              onCheckedChange={(checked) =>
                                void handleToggleSellerCommission(seller.id, checked, seller.full_name)
                              }
                            />
                            <span className="text-xs text-muted-foreground">
                              {isEnabled ? "Ativa" : "Desativada"}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          {isEditing ? (
                            <div className="flex items-center gap-2 max-w-30">
                              <Input
                                type="number"
                                step="0.5"
                                min="0"
                                max="100"
                                value={editingRate}
                                onChange={(e) => setEditingRate(e.target.value)}
                                className="h-8 rounded-lg text-xs font-mono"
                                autoFocus
                              />
                              <span className="text-xs font-bold text-muted-foreground">%</span>
                            </div>
                          ) : (
                            <div className="font-mono font-bold text-xs flex items-center gap-2 text-foreground">
                              <span>{seller.commission_rate ?? 0}%</span>
                              {!isEnabled && (
                                <Badge variant="outline" className="text-2xs font-medium">
                                  Desativada
                                </Badge>
                              )}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {pendingInfo.totalPendingCents > 0 ? (
                            <span className="font-bold text-warning-strong ">
                              {formatMoney(pendingInfo.totalPendingCents)} ({pendingInfo.count} vendas)
                            </span>
                          ) : (
                            <span className="text-muted-foreground">Em dia</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            {isEditing ? (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setEditingSellerId(null)}
                                  className="h-8 rounded-lg text-xs font-bold min-h-11 sm:min-h-0"
                                >
                                  Cancelar
                                </Button>
                                <Button
                                  size="sm"
                                  onClick={() => handleSaveRate(seller.id)}
                                  className="h-8 rounded-lg text-xs font-bold bg-primary text-primary-foreground min-h-11 sm:min-h-0"
                                >
                                  Salvar
                                </Button>
                              </>
                            ) : (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() =>
                                    setPartnerAgreementTarget({
                                      employeeId: seller.id,
                                      name: seller.full_name || "Profissional",
                                    })
                                  }
                                  className="min-h-11 px-3 rounded-lg text-xs font-bold gap-1 text-primary hover:bg-primary/10 focus-visible:ring-2"
                                >
                                  <Scale className="size-3.5" aria-hidden="true" />
                                  <span>Salão Parceiro</span>
                                </Button>

                                <Button
                                  variant="ghost"
                                  size="sm"
                                    onClick={() => {
                                      setEditingRate((seller.commission_rate ?? 0).toString());
                                      setEditingSellerId(seller.id);
                                    }}
                                  className="min-h-11 px-3 rounded-lg text-xs font-bold gap-1 text-muted-foreground hover:text-foreground"
                                >
                                  <Edit2 className="size-3.5" />
                                  <span>Regra</span>
                                </Button>

                                {pendingInfo.totalPendingCents > 0 && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={payingSellerId === seller.id}
                                    onClick={() => handlePayAllForSeller(seller.id, seller.full_name)}
                                    className="min-h-11 px-3 rounded-lg text-xs font-bold border-primary/40 bg-primary/10 text-primary hover:bg-primary/20 gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  >
                                    <CheckCircle2 className="size-3.5" />
                                    <span>
                                      {payingSellerId === seller.id ? "Quitando..." : "Quitar Folha"}
                                    </span>
                                  </Button>
                                )}
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          {/* Regras Dinâmicas de Comissão (SSOT: dynamic_commission_rules) */}
          <div className="bg-card rounded-lg border border-border/70 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-foreground">Regras Dinâmicas por Escopo</h2>
                <p className="text-xs text-muted-foreground">
                  Sobrepõem a taxa padrão da loja em pedidos, PDV, agenda, OS e negociações.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Selecionar vendedor para regra dinâmica"
                  value={newRuleSellerId}
                  onChange={(e) => setNewRuleSellerId(e.target.value)}
                  className="h-11 sm:h-9 px-3 rounded-lg border border-input bg-background text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Toda a loja (regra geral)</option>
                  {sellers.map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name || s.email || s.id.slice(0, 8)}
                    </option>
                  ))}
                </select>
                <Input
                  type="text"
                  inputMode="decimal"
                  placeholder="Taxa %"
                  value={newRuleRate}
                  onChange={(e) => setNewRuleRate(e.target.value)}
                  className="h-11 sm:h-9 w-24 rounded-lg text-xs font-mono"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={savingRule || !newRuleRate.trim()}
                  onClick={() => void handleCreateDynamicRule()}
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-bold focus-visible:ring-2"
                >
                  {savingRule ? "Salvando..." : "Adicionar Regra"}
                </Button>
              </div>
            </div>

            {dynamicRules.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center border border-dashed border-border rounded-lg">
                Nenhuma regra dinâmica configurada. Sem regra ou taxa padrão, o sistema aplica 0%.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="border-border/60 hover:bg-transparent">
                    <TableHead className="text-xs font-bold">Escopo</TableHead>
                    <TableHead className="text-xs font-bold">Produto</TableHead>
                    <TableHead className="text-xs font-bold font-mono">Alíquota</TableHead>
                    <TableHead className="text-xs font-bold">Status</TableHead>
                    <TableHead className="text-right text-xs font-bold">Ativa</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dynamicRules.map((rule: any) => (
                    <TableRow key={rule.id} className="border-border/40">
                      <TableCell className="text-xs font-medium text-foreground">
                        {rule.seller?.name || (rule.seller_id ? rule.seller_id.slice(0, 8) : "Toda a loja")}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {rule.product?.title || "Todos os itens"}
                      </TableCell>
                      <TableCell className="text-xs font-mono font-bold text-foreground">
                        {Number(rule.rate_percentage || 0)}%
                      </TableCell>
                      <TableCell>
                        <Badge variant={rule.status === "active" ? "secondary" : "outline"} className="text-xs">
                          {rule.status === "active" ? "Ativa" : "Inativa"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Switch
                          aria-label={`Alternar regra dinâmica ${rule.id}`}
                          checked={rule.status === "active"}
                          onCheckedChange={() => void handleToggleDynamicRule(rule)}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </div>
      )}

      <PartnerLawAgreementDialog
        isOpen={Boolean(partnerAgreementTarget)}
        onClose={() => setPartnerAgreementTarget(null)}
        employeeId={partnerAgreementTarget?.employeeId || null}
        professionalName={partnerAgreementTarget?.name || ""}
      />
    </div>
  );
}
