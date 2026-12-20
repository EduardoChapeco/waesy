import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Gift, Plus, Package, CheckCircle2, XCircle, Copy, AlertTriangle, Download, History } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CurrencyField } from "@/components/ui/currency-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import {
  adjustGiftCatalogStock,
  getGiftDashboardOverview,
  updateGiftAllocationStatus,
  upsertGiftCampaign,
  upsertGiftCatalogItem,
} from "@/services/gift-campaigns.functions";
import { formatMoney } from "@/lib/money";

export const Route = createFileRoute("/workspace/marketing/brindes")({
  component: WorkspaceGiftsManagerPage,
});

function WorkspaceGiftsManagerPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["gift-dashboard-overview"],
    queryFn: () => getGiftDashboardOverview(),
  });

  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [unitCostCents, setUnitCostCents] = useState<number | undefined>(undefined);
  const [stockQty, setStockQty] = useState("");
  const [savingItem, setSavingItem] = useState(false);

  const [campName, setCampName] = useState("");
  const [campBasis, setCampBasis] = useState<"net" | "gross">("net");
  const [campBudgetCents, setCampBudgetCents] = useState<number | undefined>(undefined);
  const [campTerms, setCampTerms] = useState("");
  const [tierLabel, setTierLabel] = useState("");
  const [tierMinCents, setTierMinCents] = useState<number | undefined>(undefined);
  const [tierMaxCents, setTierMaxCents] = useState<number | undefined>(undefined);
  const [tierMode, setTierMode] = useState<"auto" | "choose_one" | "choose_n">("auto");
  const [tierGiftId, setTierGiftId] = useState("");
  const [tierGiftQty, setTierGiftQty] = useState("1");
  const [savingCampaign, setSavingCampaign] = useState(false);

  async function handleAddCatalogItem(e: React.FormEvent) {
    e.preventDefault();
    const costCents = Math.max(0, Math.round(unitCostCents ?? 0));
    const stockAvailable = Math.max(0, Math.floor(Number(stockQty) || 0));
    setSavingItem(true);
    try {
      await upsertGiftCatalogItem({
        data: {
          sku: sku.trim(),
          name: name.trim(),
          unitCostCents: costCents,
          stockAvailable,
          minStockAlert: 5,
          isActive: true,
        },
      });
      setSku("");
      setName("");
      setUnitCostCents(undefined);
      setStockQty("");
      await qc.invalidateQueries({ queryKey: ["gift-dashboard-overview"] });
      toast.success("Brinde cadastrado no estoque.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao cadastrar brinde.");
    } finally {
      setSavingItem(false);
    }
  }

  async function handleStatus(allocationId: string, status: "delivered" | "picked_up" | "cancelled") {
    try {
      await updateGiftAllocationStatus({ data: { allocationId, status } });
      await qc.invalidateQueries({ queryKey: ["gift-dashboard-overview"] });
      toast.success("Status atualizado.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar status.");
    }
  }

  function copyClaimLink(token: string) {
    const url = `${window.location.origin}/brinde/${token}`;
    navigator.clipboard.writeText(url).then(() => toast.success("Link de resgate copiado."));
  }

  function exportQueueCsv() {
    const rows = (data?.allocations || []) as any[];
    if (rows.length === 0) {
      toast.error("Não há alocações para exportar.");
      return;
    }
    const header = ["Referência", "Cliente", "Brinde", "Qtd", "Origem", "Status", "Custo (R$)", "Link"];
    const lines = rows.map((a) => [
      `"${String(a.source_reference || a.source_id || "").replace(/"/g, '""')}"`,
      `"${String(a.customer_name || "").replace(/"/g, '""')}"`,
      `"${String(a.gift_item?.name || "").replace(/"/g, '""')}"`,
      a.quantity || 1,
      a.origin,
      a.status,
      (((a.unit_cost_snapshot_cents || 0) * (a.quantity || 1)) / 100).toFixed(2),
      `${window.location.origin}/brinde/${a.claim_token}`,
    ].join(";"));
    const blob = new Blob([[header.join(";"), ...lines].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "ficha-brindes.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleStockEntry(giftItemId: string, delta: number) {
    try {
      await adjustGiftCatalogStock({
        data: { giftItemId, delta, reason: delta > 0 ? "Entrada rápida no painel" : "Baixa manual no painel" },
      });
      await qc.invalidateQueries({ queryKey: ["gift-dashboard-overview"] });
      toast.success("Estoque ajustado com registro de auditoria.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao ajustar estoque.");
    }
  }

  async function handleCreateCampaign(e: React.FormEvent) {
    e.preventDefault();
    if (!tierGiftId) {
      toast.error("Selecione um brinde do catálogo para a faixa.");
      return;
    }
    const minCents = Math.max(0, Math.round(tierMinCents ?? 0));
    const maxCents = tierMaxCents !== undefined ? Math.max(minCents, Math.round(tierMaxCents)) : null;
    const budgetCents = campBudgetCents !== undefined ? Math.max(0, Math.round(campBudgetCents)) : null;

    setSavingCampaign(true);
    try {
      await upsertGiftCampaign({
        data: {
          name: campName.trim(),
          isActive: true,
          valueBasis: campBasis,
          stackable: false,
          budgetCapCents: budgetCents,
          termsTitle: "Termo de Concessão de Brinde",
          termsMarkdown: campTerms.trim(),
          allowPickup: true,
          allowDelivery: true,
          tiers: [
            {
              label: tierLabel.trim(),
              minAmountCents: minCents,
              maxAmountCents: maxCents,
              selectionMode: tierMode,
              maxChoices: 1,
              allowedProductIds: [],
              allowedCategories: [],
              priority: 0,
              items: [
                {
                  giftItemId: tierGiftId,
                  quantity: Math.max(1, Math.floor(Number(tierGiftQty) || 1)),
                  isDefault: true,
                },
              ],
            },
          ],
        },
      });
      setCampName("");
      setCampBudgetCents(undefined);
      setCampTerms("");
      setTierLabel("");
      setTierMinCents(undefined);
      setTierMaxCents(undefined);
      await qc.invalidateQueries({ queryKey: ["gift-dashboard-overview"] });
      toast.success("Campanha de brindes criada.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao criar campanha.");
    } finally {
      setSavingCampaign(false);
    }
  }

  const metrics = data?.metrics;

  return (
    <div className="w-full px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Gift className="size-6 text-primary shrink-0" />
            <span>Gestão de Brindes</span>
          </h1>
          <p className="text-sm text-muted-foreground">
            Campanhas por faixa de valor, estoque reservado, expedição e impacto no DRE.
          </p>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card border border-border rounded-2xl p-4 space-y-1 min-w-0">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Custo DRE Realizado</p>
          <p className="text-2xl font-bold text-foreground tabular-nums">
            {formatMoney(metrics?.realized_dre_cost_cents || 0)}
          </p>
        </div>
        <div className="bg-card border border-border rounded-2xl p-4 space-y-1 min-w-0">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Custo Comprometido</p>
          <p className="text-2xl font-bold text-foreground tabular-nums">
            {formatMoney(metrics?.committed_cost_cents || 0)}
          </p>
        </div>
        <div className="bg-card border border-border rounded-2xl p-4 space-y-1 min-w-0">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Aguardando Ação</p>
          <p className="text-2xl font-bold text-foreground tabular-nums">
            {metrics?.pending_action_count || 0}
          </p>
        </div>
        <div className="bg-card border border-border rounded-2xl p-4 space-y-1 min-w-0">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Alerta de Estoque</p>
          <p className="text-2xl font-bold text-foreground tabular-nums flex items-center gap-2">
            {(metrics?.low_stock_count || 0) > 0 && <AlertTriangle className="size-5 text-warning-strong shrink-0" />}
            <span>{metrics?.low_stock_count || 0}</span>
          </p>
        </div>
      </div>

      <Tabs defaultValue="queue" className="space-y-4">
        <TabsList className="flex flex-wrap h-auto">
          <TabsTrigger value="queue" className="min-h-11">Fila de Expedição</TabsTrigger>
          <TabsTrigger value="catalog" className="min-h-11">Catálogo & Estoque</TabsTrigger>
          <TabsTrigger value="campaigns" className="min-h-11">Campanhas ({data?.campaigns?.length || 0})</TabsTrigger>
          <TabsTrigger value="logs" className="min-h-11">Auditoria ({data?.logs?.length || 0})</TabsTrigger>
        </TabsList>

        <TabsContent value="queue" className="space-y-3">
          <div className="flex justify-end">
            <Button variant="outline" size="sm" className="h-11 min-h-11" onClick={exportQueueCsv}>
              <Download className="size-4 mr-2" /> Exportar Ficha CSV
            </Button>
          </div>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Carregando alocações...</p>
          ) : (data?.allocations || []).length === 0 ? (
            <div className="bg-card border border-border rounded-2xl p-8 text-center text-sm text-muted-foreground">
              Nenhum brinde alocado ainda.
            </div>
          ) : (
            <div className="space-y-3">
              {(data?.allocations || []).map((a: any) => (
                <div
                  key={a.id}
                  className="bg-card border border-border rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-foreground break-words">
                        {a.quantity}x {a.gift_item?.name || "Brinde"}
                      </span>
                      <Badge variant="outline" className="shrink-0 whitespace-nowrap">{a.status}</Badge>
                      <Badge variant="secondary" className="shrink-0 whitespace-nowrap">{a.origin}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground break-words">
                      {a.customer_name || "Cliente"} · {a.source_reference || a.source_id} · Custo:{" "}
                      <span className="font-mono tabular-nums">
                        {formatMoney((a.unit_cost_snapshot_cents || 0) * (a.quantity || 1))}
                      </span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-11 min-h-11"
                      onClick={() => copyClaimLink(a.claim_token)}
                    >
                      <Copy className="size-4 mr-1" /> Copiar Link
                    </Button>
                    {!["delivered", "picked_up", "cancelled"].includes(a.status) && (
                      <>
                        <Button
                          size="sm"
                          className="h-11 min-h-11"
                          onClick={() => handleStatus(a.id, "delivered")}
                        >
                          <CheckCircle2 className="size-4 mr-1" /> Entregue
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-11 min-h-11"
                          onClick={() => handleStatus(a.id, "cancelled")}
                        >
                          <XCircle className="size-4 mr-1" /> Cancelar
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="catalog" className="space-y-6">
          <form
            onSubmit={handleAddCatalogItem}
            className="bg-card border border-border rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end"
          >
            <div className="space-y-2">
              <Label htmlFor="gift-sku">SKU</Label>
              <Input id="gift-sku" required value={sku} onChange={(e) => setSku(e.target.value)} className="h-11" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="gift-name">Nome do Brinde</Label>
              <Input id="gift-name" required value={name} onChange={(e) => setName(e.target.value)} className="h-11" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="gift-cost">Custo Unit. (R$)</Label>
              <CurrencyField id="gift-cost" entryMode="free" required value={unitCostCents} onChange={setUnitCostCents} className="h-11" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="gift-stock">Estoque Inicial</Label>
              <Input id="gift-stock" type="number" min="0" required value={stockQty} onChange={(e) => setStockQty(e.target.value)} className="h-11" />
            </div>
            <Button type="submit" disabled={savingItem} className="h-11 min-h-11">
              <Plus className="size-4 mr-1" /> Cadastrar
            </Button>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {(data?.catalog || []).map((item: any) => {
              const atp = Math.max(0, item.stock_available - item.stock_reserved);
              return (
                <div key={item.id} className="bg-card border border-border rounded-2xl p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <Package className="size-5 text-primary shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-foreground break-words">{item.name}</p>
                      <p className="text-xs text-muted-foreground font-mono">
                        {item.sku} · Custo {formatMoney(item.unit_cost_cents)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <p className="text-sm font-bold text-foreground tabular-nums">{atp} disp.</p>
                      <p className="text-xs text-muted-foreground tabular-nums">{item.stock_reserved} reserv.</p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-11 min-h-11"
                      onClick={() => handleStockEntry(item.id, 10)}
                    >
                      +10
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="campaigns" className="space-y-6">
          <form onSubmit={handleCreateCampaign} className="bg-card border border-border rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-bold text-foreground">Nova Campanha por Faixa de Valor</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-2 lg:col-span-2">
                <Label htmlFor="camp-name">Nome da Campanha</Label>
                <Input id="camp-name" required value={campName} onChange={(e) => setCampName(e.target.value)} className="h-11" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="camp-basis">Base de Cálculo</Label>
                <select
                  id="camp-basis"
                  value={campBasis}
                  onChange={(e) => setCampBasis(e.target.value as "net" | "gross")}
                  className="w-full h-11 rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="net">Valor Líquido</option>
                  <option value="gross">Valor Bruto</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="camp-budget">Orçamento Máx. (R$)</Label>
                <CurrencyField id="camp-budget" entryMode="free" value={campBudgetCents} onChange={setCampBudgetCents} className="h-11" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 pt-2 border-t border-border">
              <div className="space-y-2">
                <Label htmlFor="tier-label">Nome da Faixa</Label>
                <Input id="tier-label" required value={tierLabel} onChange={(e) => setTierLabel(e.target.value)} placeholder="Acima de R$ 10.000" className="h-11" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tier-min">Mínimo (R$)</Label>
                <CurrencyField id="tier-min" entryMode="free" required value={tierMinCents} onChange={setTierMinCents} className="h-11" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tier-max">Máximo (R$)</Label>
                <CurrencyField id="tier-max" entryMode="free" value={tierMaxCents} onChange={setTierMaxCents} placeholder="Sem teto" className="h-11" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tier-mode">Regra de Escolha</Label>
                <select
                  id="tier-mode"
                  value={tierMode}
                  onChange={(e) => setTierMode(e.target.value as "auto" | "choose_one" | "choose_n")}
                  className="w-full h-11 rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="auto">Automático</option>
                  <option value="choose_one">Escolher 1 opção</option>
                  <option value="choose_n">Escolher N opções</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="tier-gift">Brinde do Catálogo</Label>
                <select
                  id="tier-gift"
                  required
                  value={tierGiftId}
                  onChange={(e) => setTierGiftId(e.target.value)}
                  className="w-full h-11 rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">Selecionar...</option>
                  {(data?.catalog || []).map((item: any) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.sku})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
              <div className="space-y-2 sm:col-span-3">
                <Label htmlFor="camp-terms">Termo / Cláusula de Validação do Brinde</Label>
                <Textarea
                  id="camp-terms"
                  rows={2}
                  value={campTerms}
                  onChange={(e) => setCampTerms(e.target.value)}
                  placeholder="Ex.: O brinde é pessoal, intransferível e sujeito à confirmação de pagamento..."
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tier-qty">Qtd. do Brinde</Label>
                <Input id="tier-qty" type="number" min="1" value={tierGiftQty} onChange={(e) => setTierGiftQty(e.target.value)} className="h-11" />
              </div>
            </div>

            <Button type="submit" disabled={savingCampaign} className="h-11 min-h-11">
              <Plus className="size-4 mr-1" /> Salvar Campanha
            </Button>
          </form>

          {(data?.campaigns || []).length === 0 ? (
            <div className="bg-card border border-border rounded-2xl p-8 text-center text-sm text-muted-foreground">
              Nenhuma campanha de brindes configurada ainda.
            </div>
          ) : (
            (data?.campaigns || []).map((camp: any) => (
              <div key={camp.id} className="bg-card border border-border rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-foreground">{camp.name}</h3>
                  <Badge variant={camp.is_active ? "default" : "secondary"}>
                    {camp.is_active ? "Ativa" : "Inativa"}
                  </Badge>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(camp.tiers || []).map((tier: any) => (
                    <div key={tier.id} className="rounded-xl bg-muted/40 border border-border p-3 space-y-1">
                      <p className="text-xs font-bold text-foreground">{tier.label}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {formatMoney(tier.min_amount_cents)}
                        {tier.max_amount_cents ? ` até ${formatMoney(tier.max_amount_cents)}` : "+"}
                      </p>
                      <p className="text-xs text-muted-foreground">Modo: {tier.selection_mode}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </TabsContent>

        <TabsContent value="logs" className="space-y-3">
          {(data?.logs || []).length === 0 ? (
            <div className="bg-card border border-border rounded-2xl p-8 text-center text-sm text-muted-foreground">
              Nenhum evento registrado ainda.
            </div>
          ) : (
            <div className="space-y-2">
              {(data?.logs || []).map((log: any) => (
                <div key={log.id} className="bg-card border border-border rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <History className="size-4 text-primary shrink-0" />
                    <span className="font-mono font-bold text-foreground break-words">{log.action}</span>
                    {log.reason && <span className="text-muted-foreground break-words">· {log.reason}</span>}
                  </div>
                  <span className="font-mono text-muted-foreground shrink-0 whitespace-nowrap">
                    {log.actor_role || "sistema"} · {new Date(log.created_at).toLocaleString("pt-BR")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
