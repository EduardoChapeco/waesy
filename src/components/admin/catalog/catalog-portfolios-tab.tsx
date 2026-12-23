import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Plus,
  BookOpen,
  Smartphone,
  Globe,
  Store,
  Edit2,
  Archive,
  CheckCircle2,
  Clock,
  Tag,
  CreditCard,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { EmptyState } from "@/components/state/states";
import {
  getCatalogGovernanceFn,
  setCatalogGovernanceModeFn,
  upsertStoreCatalogFn,
  bindCatalogToBrandedAppFn,
  deleteStoreCatalogFn,
} from "@/services/catalog-portfolios.functions";
import { listPriceTables } from "@/services/price-tables.functions";
import { CANONICAL_CHANNEL_CATALOG } from "@/lib/commerce/commercial-resolution-engine";
import { cn } from "@/lib/utils";

const CATALOG_TYPE_LABELS: Record<string, string> = {
  catalog: "Catálogo Geral",
  menu: "Cardápio",
  portfolio: "Portfólio",
  b2b_book: "Book B2B / Atacado",
  pos_internal: "Uso Interno (PDV / Garçom)",
  campaign: "Campanha / Ofertas",
  app_exclusive: "Exclusivo App Próprio",
  site_exclusive: "Exclusivo Site",
};

const PAYMENT_OPTIONS = [
  { key: "pix", label: "PIX" },
  { key: "credit_card", label: "Cartão de Crédito" },
  { key: "debit_card", label: "Cartão de Débito" },
  { key: "boleto", label: "Boleto" },
  { key: "carne", label: "Carnê" },
  { key: "cash", label: "Dinheiro" },
  { key: "bank_transfer", label: "Transferência" },
  { key: "payment_link", label: "Link de Pagamento" },
] as const;

export function CatalogPortfoliosTab() {
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [catalogType, setCatalogType] = useState("catalog");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<"active" | "paused">("active");
  const [defaultPriceTableId, setDefaultPriceTableId] = useState<string>("none");
  const [selectedChannels, setSelectedChannels] = useState<string[]>(["online_store", "app_pwa", "marketplace_waesy"]);
  const [syncAsAppDefault, setSyncAsAppDefault] = useState(false);
  const [paymentMode, setPaymentMode] = useState<"inherit" | "custom">("inherit");
  const [allowedMethods, setAllowedMethods] = useState<string[]>(["pix", "credit_card"]);
  const [downpaymentMode, setDownpaymentMode] = useState<"none" | "percentage_bps" | "fixed_cents">("none");
  const [downpaymentValue, setDownpaymentValue] = useState("0");
  const [maxInstallments, setMaxInstallments] = useState("12");

  const { data: govData, isLoading } = useQuery({
    queryKey: ["catalog-governance"],
    queryFn: () => getCatalogGovernanceFn(),
  });

  const { data: priceTables = [] } = useQuery({
    queryKey: ["price-tables-for-catalogs"],
    queryFn: () => listPriceTables(),
    staleTime: 60_000,
  });

  const toggleModeMutation = useMutation({
    mutationFn: (mode: "single" | "multi") => setCatalogGovernanceModeFn({ data: { mode } }),
    onSuccess: (_, mode) => {
      queryClient.invalidateQueries({ queryKey: ["catalog-governance"] });
      toast.success(
        mode === "multi"
          ? "Modo Multi-Catálogo ativado para a loja."
          : "Modo Catálogo Único ativado.",
      );
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao alterar modo."),
  });

  const bindAppMutation = useMutation({
    mutationFn: (catalogId: string | null) =>
      bindCatalogToBrandedAppFn({ data: { default_catalog_id: catalogId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["catalog-governance"] });
      toast.success("Catálogo vinculado ao App Próprio da empresa.");
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao vincular ao App Próprio."),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      upsertStoreCatalogFn({
        data: {
          id: editing?.id,
          name: name.trim(),
          slug: slug.trim() || undefined,
          catalog_type: catalogType as any,
          description: description.trim() || null,
          is_default: Boolean(editing?.is_default),
          status,
          default_price_table_id: defaultPriceTableId !== "none" ? defaultPriceTableId : null,
          allowed_channel_keys: selectedChannels.length > 0 ? selectedChannels : ["online_store"],
          sort_order: Number(editing?.sort_order ?? 0),
          auto_promote_multi_mode: true,
          sync_as_app_default: syncAsAppDefault,
          payment_policy_override:
            paymentMode === "custom"
              ? {
                  mode: "custom",
                  allowed_methods: allowedMethods as any,
                  max_installments: Math.max(1, Math.min(36, Number(maxInstallments) || 12)),
                  downpayment: {
                    mode: downpaymentMode,
                    value:
                      downpaymentMode === "percentage_bps"
                        ? Math.round((Number(downpaymentValue) || 0) * 100)
                        : downpaymentMode === "fixed_cents"
                        ? Math.round((Number(downpaymentValue) || 0) * 100)
                        : 0,
                    balance_due_days: 0,
                  },
                }
              : null,
        },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["catalog-governance"] });
      toast.success(editing ? "Catálogo atualizado." : "Catálogo criado com sucesso.");
      setDialogOpen(false);
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao salvar catálogo."),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => deleteStoreCatalogFn({ data: { id } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["catalog-governance"] });
      toast.success("Catálogo arquivado.");
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao arquivar catálogo."),
  });

  const openNew = () => {
    setEditing(null);
    setName("");
    setSlug("");
    setCatalogType("catalog");
    setDescription("");
    setStatus("active");
    setDefaultPriceTableId("none");
    setSelectedChannels(["online_store", "app_pwa", "marketplace_waesy"]);
    setSyncAsAppDefault(false);
    setPaymentMode("inherit");
    setAllowedMethods(["pix", "credit_card"]);
    setDownpaymentMode("none");
    setDownpaymentValue("0");
    setMaxInstallments("12");
    setDialogOpen(true);
  };

  const openEdit = (cat: any) => {
    setEditing(cat);
    setName(cat.name || "");
    setSlug(cat.slug || "");
    setCatalogType(cat.catalog_type || "catalog");
    setDescription(cat.description || "");
    setStatus(cat.status === "paused" ? "paused" : "active");
    setDefaultPriceTableId(cat.default_price_table_id || "none");
    setSelectedChannels(Array.isArray(cat.allowed_channel_keys) ? cat.allowed_channel_keys : ["online_store"]);
    setSyncAsAppDefault(govData?.appDefaultCatalogId === cat.id);
    const po = cat.payment_policy_override;
    if (po?.mode === "custom") {
      setPaymentMode("custom");
      setAllowedMethods(Array.isArray(po.allowed_methods) ? po.allowed_methods : ["pix", "credit_card"]);
      setMaxInstallments(String(po.max_installments || 12));
      setDownpaymentMode(po.downpayment?.mode || "none");
      setDownpaymentValue(
        po.downpayment?.mode === "percentage_bps" || po.downpayment?.mode === "fixed_cents"
          ? String(Number(po.downpayment.value || 0) / 100)
          : "0",
      );
    } else {
      setPaymentMode("inherit");
      setAllowedMethods(["pix", "credit_card"]);
      setDownpaymentMode("none");
      setDownpaymentValue("0");
      setMaxInstallments("12");
    }
    setDialogOpen(true);
  };

  const toggleChannel = (key: string) => {
    setSelectedChannels((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const togglePaymentMethod = (key: string) => {
    setAllowedMethods((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const governanceMode = govData?.governanceMode || "single";
  const catalogs = govData?.catalogs || [];
  const appDefaultCatalogId = govData?.appDefaultCatalogId || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-xl bg-card border border-border">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BookOpen className="size-5 text-primary" aria-hidden="true" />
            <h2 className="text-base font-bold text-foreground">Cardápios, Portfólios & Catálogos</h2>
            <Badge variant={governanceMode === "multi" ? "default" : "secondary"} className="text-xs">
              {governanceMode === "multi" ? "Multi-Catálogo" : "Catálogo Único"}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Separe o cadastro mestre de itens das vitrines. Crie catálogos exclusivos para App Próprio, Site, Delivery, Salão, B2B ou Vendedores.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 px-3 min-h-11 rounded-lg bg-muted/40">
            <Label htmlFor="toggle-multi-mode" className="text-xs font-medium cursor-pointer">
              Multi-Catálogo
            </Label>
            <Switch
              id="toggle-multi-mode"
              checked={governanceMode === "multi"}
              onCheckedChange={(checked) => toggleModeMutation.mutate(checked ? "multi" : "single")}
            />
          </div>
          <Button
            type="button"
            onClick={openNew}
            className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:ring-2"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Novo Catálogo</span>
          </Button>
        </div>
      </div>

      {/* Vinculo do App Proprio (Decisao 1) */}
      <div className="p-4 rounded-xl bg-card border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Smartphone className="size-5 text-primary shrink-0" aria-hidden="true" />
          <div>
            <p className="text-xs font-bold text-foreground">Catálogo do App Próprio (/app/:slug)</p>
            <p className="text-xs text-muted-foreground">
              Escolha qual catálogo ou cardápio alimenta o aplicativo oficial instalado pelos clientes.
            </p>
          </div>
        </div>
        <Select
          value={appDefaultCatalogId || "default"}
          onValueChange={(val) => bindAppMutation.mutate(val === "default" ? null : val)}
        >
          <SelectTrigger className="h-11 min-h-11 w-full sm:w-72 rounded-lg text-xs focus-visible:ring-2">
            <SelectValue placeholder="Selecione o catálogo do app" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="default">Catálogo Padrão da Loja</SelectItem>
            {catalogs.map((cat: any) => (
              <SelectItem key={cat.id} value={cat.id}>
                {cat.name} ({CATALOG_TYPE_LABELS[cat.catalog_type] || cat.catalog_type})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-44 rounded-xl bg-muted/40 animate-pulse motion-reduce:animate-none" />
          ))}
        </div>
      ) : catalogs.length === 0 ? (
        <EmptyState
          title="Nenhum catálogo configurado"
          description="Crie seu primeiro cardápio, portfólio ou catálogo para vincular itens, tabelas de preço e canais."
          action={
            <Button
              type="button"
              onClick={openNew}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:ring-2"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Criar Primeiro Catálogo</span>
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {catalogs.map((cat: any) => (
            <div
              key={cat.id}
              className="p-5 rounded-xl bg-card border border-border flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-foreground break-words whitespace-normal">
                        {cat.name}
                      </h3>
                      {cat.is_default && (
                        <Badge variant="default" className="text-2xs">Padrão</Badge>
                      )}
                      {appDefaultCatalogId === cat.id && (
                        <Badge variant="secondary" className="text-2xs gap-1">
                          <Smartphone className="size-3" aria-hidden="true" />
                          App Próprio
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground font-mono mt-1">/{cat.slug}</p>
                  </div>
                  <Badge variant={cat.status === "active" ? "outline" : "secondary"} className="text-2xs shrink-0">
                    {CATALOG_TYPE_LABELS[cat.catalog_type] || cat.catalog_type}
                  </Badge>
                </div>

                {cat.description && (
                  <p className="text-xs text-muted-foreground leading-relaxed">{cat.description}</p>
                )}

                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <CheckCircle2 className="size-3.5 text-primary" aria-hidden="true" />
                    {cat.active_items_count || 0} itens ativos
                  </span>
                  {cat.price_tables?.name && (
                    <span className="inline-flex items-center gap-1">
                      <Tag className="size-3.5 text-primary" aria-hidden="true" />
                      {cat.price_tables.name}
                    </span>
                  )}
                  {cat.payment_policy_override?.mode === "custom" && (
                    <span className="inline-flex items-center gap-1">
                      <CreditCard className="size-3.5 text-primary" aria-hidden="true" />
                      Pagamento próprio
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {(cat.allowed_channel_keys || []).slice(0, 6).map((chKey: string) => {
                    const chInfo = CANONICAL_CHANNEL_CATALOG.find((c) => c.key === chKey);
                    return (
                      <Badge key={chKey} variant="secondary" className="text-2xs">
                        {chInfo?.label || chKey}
                      </Badge>
                    );
                  })}
                  {(cat.allowed_channel_keys || []).length > 6 && (
                    <Badge variant="secondary" className="text-2xs">
                      +{(cat.allowed_channel_keys || []).length - 6}
                    </Badge>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-border/50">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openEdit(cat)}
                  className="flex-1 h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2"
                >
                  <Edit2 className="size-4" aria-hidden="true" />
                  <span>Configurar</span>
                </Button>
                {!cat.is_default && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Arquivar catálogo"
                    onClick={() => archiveMutation.mutate(cat.id)}
                    className="size-11 min-h-11 min-w-11 rounded-lg text-destructive hover:bg-destructive/10 cursor-pointer focus-visible:ring-2"
                  >
                    <Archive className="size-4" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl max-h-screen overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Configurar Catálogo" : "Novo Catálogo / Cardápio / Portfólio"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-5 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Nome *</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Cardápio App Próprio"
                  className="h-11 rounded-lg text-sm"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Tipo</Label>
                <Select value={catalogType} onValueChange={setCatalogType}>
                  <SelectTrigger className="h-11 rounded-lg text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(CATALOG_TYPE_LABELS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Tabela de Preço Padrão</Label>
                <Select value={defaultPriceTableId} onValueChange={setDefaultPriceTableId}>
                  <SelectTrigger className="h-11 rounded-lg text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Usar preço base do item</SelectItem>
                    {priceTables.map((t: any) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Status</Label>
                <Select value={status} onValueChange={(v: any) => setStatus(v)}>
                  <SelectTrigger className="h-11 rounded-lg text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Ativo</SelectItem>
                    <SelectItem value="paused">Pausado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Canais de Venda Permitidos</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {CANONICAL_CHANNEL_CATALOG.map((ch) => (
                  <label
                    key={ch.key}
                    className={cn(
                      "flex items-center gap-3 p-3 rounded-lg border cursor-pointer min-h-11 transition-colors",
                      selectedChannels.includes(ch.key)
                        ? "border-primary bg-primary/5"
                        : "border-border hover:bg-muted/30",
                    )}
                  >
                    <Checkbox
                      checked={selectedChannels.includes(ch.key)}
                      onCheckedChange={() => toggleChannel(ch.key)}
                    />
                    <div className="min-w-0">
                      <span className="text-xs font-semibold block text-foreground">{ch.label}</span>
                      <span className="text-2xs text-muted-foreground">{ch.category === "internal" ? "Canal Interno" : "Marketplace"}</span>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-3 pt-3 border-t border-border/50">
              <div className="flex items-center justify-between gap-3">
                <Label className="text-xs font-bold">Política de Pagamento & Entrada</Label>
                <Select value={paymentMode} onValueChange={(v: any) => setPaymentMode(v)}>
                  <SelectTrigger className="h-11 w-56 rounded-lg text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="inherit">Herdar da Loja / Canal</SelectItem>
                    <SelectItem value="custom">Personalizar neste Catálogo</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {paymentMode === "custom" && (
                <div className="space-y-3 p-4 rounded-lg bg-muted/30">
                  <div className="flex flex-wrap gap-2">
                    {PAYMENT_OPTIONS.map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => togglePaymentMethod(m.key)}
                        className={cn(
                          "h-11 px-3 rounded-lg border text-xs font-semibold cursor-pointer focus-visible:ring-2",
                          allowedMethods.includes(m.key)
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-background text-muted-foreground",
                        )}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Máx. Parcelas</Label>
                      <Input
                        type="number"
                        min={1}
                        max={36}
                        value={maxInstallments}
                        onChange={(e) => setMaxInstallments(e.target.value)}
                        className="h-11 rounded-lg text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Regra de Entrada/Sinal</Label>
                      <Select value={downpaymentMode} onValueChange={(v: any) => setDownpaymentMode(v)}>
                        <SelectTrigger className="h-11 rounded-lg text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Sem entrada</SelectItem>
                          <SelectItem value="percentage_bps">Percentual (%)</SelectItem>
                          <SelectItem value="fixed_cents">Valor fixo (R$)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {downpaymentMode !== "none" && (
                      <div className="space-y-1">
                        <Label className="text-xs">
                          {downpaymentMode === "percentage_bps" ? "Percentual (%)" : "Valor (R$)"}
                        </Label>
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          value={downpaymentValue}
                          onChange={(e) => setDownpaymentValue(e.target.value)}
                          className="h-11 rounded-lg text-xs font-mono"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <label className="flex items-center justify-between gap-3 p-3 rounded-lg bg-muted/30 cursor-pointer min-h-11">
              <div className="flex items-center gap-2">
                <Smartphone className="size-4 text-primary" aria-hidden="true" />
                <span className="text-xs font-semibold">Definir como catálogo padrão do App Próprio</span>
              </div>
              <Switch checked={syncAsAppDefault} onCheckedChange={setSyncAsAppDefault} />
            </label>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialogOpen(false)}
              className="h-11 px-4 rounded-lg text-xs font-semibold"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!name.trim() || saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
              className="h-11 px-6 rounded-lg text-xs font-bold"
            >
              {saveMutation.isPending ? "Salvando..." : "Salvar Catálogo"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
