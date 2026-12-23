import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Layers, Globe, CreditCard, Save, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CurrencyField } from "@/components/ui/currency-field";
import {
  getProductDistributionConfigFn,
  saveProductDistributionConfigFn,
} from "@/services/catalog-portfolios.functions";
import {
  CANONICAL_CHANNEL_CATALOG,
  type ItemKind,
} from "@/lib/commerce/commercial-resolution-engine";
import { cn } from "@/lib/utils";

const PAYMENT_OPTIONS = [
  { key: "pix", label: "PIX" },
  { key: "credit_card", label: "Cartão Crédito" },
  { key: "debit_card", label: "Cartão Débito" },
  { key: "boleto", label: "Boleto" },
  { key: "carne", label: "Carnê" },
  { key: "cash", label: "Dinheiro" },
  { key: "bank_transfer", label: "Transferência" },
  { key: "payment_link", label: "Link Pagamento" },
] as const;

export function ProductDistributionPanel({ productId }: { productId: string }) {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["product-distribution-config", productId],
    queryFn: () => getProductDistributionConfigFn({ data: { productId } }),
    enabled: Boolean(productId),
  });

  const [itemKind, setItemKind] = useState<ItemKind>("product");
  const [selectedCatalogs, setSelectedCatalogs] = useState<Record<string, { enabled: boolean; priceOverrideCents: number | null; promoQuotaQty: number | null }>>({});
  const [selectedChannels, setSelectedChannels] = useState<string[]>([]);
  const [paymentMode, setPaymentMode] = useState<"inherit" | "custom">("inherit");
  const [allowedMethods, setAllowedMethods] = useState<string[]>(["pix", "credit_card"]);
  const [maxInstallments, setMaxInstallments] = useState("12");
  const [downpaymentMode, setDownpaymentMode] = useState<"none" | "percentage_bps" | "fixed_cents">("none");
  const [downpaymentValue, setDownpaymentValue] = useState("0");
  const [balanceDueDays, setBalanceDueDays] = useState("0");
  const [tablePrices, setTablePrices] = useState<Record<string, number | undefined>>({});

  useEffect(() => {
    if (!data) return;
    if (data.product?.item_kind) setItemKind(data.product.item_kind as ItemKind);
    setSelectedChannels(Array.isArray(data.product?.allowed_channel_keys) ? data.product.allowed_channel_keys : []);

    const catMap: Record<string, { enabled: boolean; priceOverrideCents: number | null; promoQuotaQty: number | null }> = {};
    for (const c of data.catalogs || []) {
      const link = (data.catalogLinks || []).find((l: any) => l.catalog_id === c.id);
      catMap[c.id] = {
        enabled: Boolean(link?.is_available),
        priceOverrideCents: link?.price_override_cents ?? null,
        promoQuotaQty: link?.promo_quota_qty ?? null,
      };
    }
    setSelectedCatalogs(catMap);

    const po = data.product?.payment_policy_override as any;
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
      setBalanceDueDays(String(po.downpayment?.balance_due_days || 0));
    } else {
      setPaymentMode("inherit");
    }

    const ptMap: Record<string, number | undefined> = {};
    for (const pi of data.priceItems || []) {
      ptMap[pi.price_table_id] = pi.custom_price_cents != null ? Number(pi.custom_price_cents) : undefined;
    }
    setTablePrices(ptMap);
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const catalogsPayload = Object.entries(selectedCatalogs)
        .filter(([, v]) => v.enabled)
        .map(([catalog_id, v]) => ({
          catalog_id,
          is_available: true,
          price_override_cents: v.priceOverrideCents,
          promo_quota_qty: v.promoQuotaQty,
        }));

      const priceOverridesPayload = Object.entries(tablePrices)
        .filter(([, cents]) => cents != null && cents >= 0)
        .map(([price_table_id, custom_price_cents]) => ({
          price_table_id,
          custom_price_cents: Math.round(custom_price_cents!),
          min_quantity: 1,
        }));

      return saveProductDistributionConfigFn({
        data: {
          productId,
          item_kind: itemKind,
          allowed_channel_keys: selectedChannels.length > 0 ? selectedChannels : null,
          payment_policy_override:
            paymentMode === "custom"
              ? {
                  mode: "custom",
                  allowed_methods: allowedMethods as any,
                  max_installments: Math.max(1, Math.min(36, Number(maxInstallments) || 12)),
                  downpayment: {
                    mode: downpaymentMode,
                    value:
                      downpaymentMode === "percentage_bps" || downpaymentMode === "fixed_cents"
                        ? Math.round((Number(downpaymentValue) || 0) * 100)
                        : 0,
                    balance_due_days: Math.max(0, Number(balanceDueDays) || 0),
                  },
                }
              : null,
          catalogs: catalogsPayload,
          price_overrides: priceOverridesPayload,
        },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["product-distribution-config", productId] });
      toast.success("Distribuição, canais e pagamento desta oferta salvos.");
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao salvar distribuição do item."),
  });

  if (isLoading) {
    return <div className="h-40 rounded-xl bg-muted/40 animate-pulse motion-reduce:animate-none" />;
  }

  return (
    <div className="space-y-6 p-5 rounded-xl bg-card border border-border">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Globe className="size-4 text-primary" aria-hidden="true" />
            <span>Distribuição, Catálogos, Preços & Pagamento desta Oferta</span>
          </h3>
          <p className="text-xs text-muted-foreground mt-1">
            Defina exatamente onde este item aparece e quais regras próprias de pagamento e entrada ele exige (nunca sobrescritas no checkout).
          </p>
        </div>
        <Button
          type="button"
          onClick={() => saveMutation.mutate()}
          disabled={saveMutation.isPending}
          className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:ring-2"
        >
          <Save className="size-4" aria-hidden="true" />
          <span>{saveMutation.isPending ? "Salvando..." : "Salvar Regras"}</span>
        </Button>
      </div>

      {/* Natureza do Item */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label className="text-xs font-semibold">Tipo do Item Mestre</Label>
          <Select value={itemKind} onValueChange={(v: any) => setItemKind(v)}>
            <SelectTrigger className="h-11 rounded-lg text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="product">Produto</SelectItem>
              <SelectItem value="service">Serviço</SelectItem>
              <SelectItem value="combo">Combo Configurável</SelectItem>
              <SelectItem value="kit">Kit Fechado</SelectItem>
              <SelectItem value="asset">Bem / Ativo</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Cardapios / Portfolios / Catalogos */}
      <div className="space-y-3 pt-3 border-t border-border/50">
        <div className="flex items-center gap-2 text-xs font-bold text-foreground">
          <Layers className="size-4 text-primary" aria-hidden="true" />
          <span>Em quais Catálogos / Cardápios / Portfólios aparece</span>
        </div>
        <div className="space-y-2">
          {(data?.catalogs || []).length === 0 ? (
            <p className="text-xs text-muted-foreground p-3 rounded-lg bg-muted/30">
              Nenhum catálogo configurado nesta loja ainda.
            </p>
          ) : (
          (data?.catalogs || []).map((cat: any) => {
            const state = selectedCatalogs[cat.id] || { enabled: false, priceOverrideCents: null, promoQuotaQty: null };
            return (
              <div
                key={cat.id}
                className={cn(
                  "flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg border",
                  state.enabled ? "border-primary/40 bg-primary/5" : "border-border/60",
                )}
              >
                <label className="flex items-center gap-3 cursor-pointer min-h-11">
                  <Checkbox
                    checked={state.enabled}
                    onCheckedChange={(checked) =>
                      setSelectedCatalogs((prev) => ({
                        ...prev,
                        [cat.id]: { ...state, enabled: Boolean(checked) },
                      }))
                    }
                  />
                  <div>
                    <span className="text-xs font-bold text-foreground">{cat.name}</span>
                    <span className="text-2xs text-muted-foreground block font-mono">/{cat.slug}</span>
                  </div>
                </label>
                {state.enabled && (
                  <div className="flex items-center gap-2">
                    <div className="w-36">
                      <CurrencyField
                        compact
                        placeholder="Preço próprio"
                        value={state.priceOverrideCents ?? undefined}
                        onChange={(cents) =>
                          setSelectedCatalogs((prev) => ({
                            ...prev,
                            [cat.id]: { ...state, priceOverrideCents: cents ?? null },
                          }))
                        }
                        className="h-11 text-xs font-mono"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })
          )}
        </div>
      </div>

      {/* Canais de Venda e Marketplaces */}
      <div className="space-y-3 pt-3 border-t border-border/50">
        <Label className="text-xs font-bold text-foreground">
          Restrição de Canais (deixe desmarcado para herdar dos catálogos acima)
        </Label>
        <div className="flex flex-wrap gap-2">
          {CANONICAL_CHANNEL_CATALOG.map((ch) => {
            const active = selectedChannels.includes(ch.key);
            return (
              <button
                key={ch.key}
                type="button"
                onClick={() =>
                  setSelectedChannels((prev) =>
                    prev.includes(ch.key) ? prev.filter((k) => k !== ch.key) : [...prev, ch.key],
                  )
                }
                className={cn(
                  "h-11 px-3 rounded-lg border text-xs font-semibold cursor-pointer focus-visible:ring-2",
                  active
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:bg-muted/30",
                )}
              >
                {ch.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Preco por Tabela */}
      {(data?.priceTables || []).length > 0 && (
        <div className="space-y-3 pt-3 border-t border-border/50">
          <div className="flex items-center gap-2 text-xs font-bold text-foreground">
            <Tag className="size-4 text-primary" aria-hidden="true" />
            <span>Preços Customizados por Tabela</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(data?.priceTables || []).map((t: any) => (
              <div key={t.id} className="space-y-1">
                <Label className="text-xs text-muted-foreground">{t.name}</Label>
                <CurrencyField
                  compact
                  placeholder="Automático pela tabela"
                  value={tablePrices[t.id]}
                  onChange={(cents) => setTablePrices((prev) => ({ ...prev, [t.id]: cents }))}
                  className="h-11 text-xs font-mono"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Pagamento e Entrada Individual (Decisao 2) */}
      <div className="space-y-3 pt-3 border-t border-border/50">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CreditCard className="size-4 text-primary" aria-hidden="true" />
            <Label className="text-xs font-bold">Pagamento & Entrada Própria deste Item</Label>
            {paymentMode === "custom" && (
              <Badge variant="default" className="text-2xs">Regra Própria Ativa</Badge>
            )}
          </div>
          <Select value={paymentMode} onValueChange={(v: any) => setPaymentMode(v)}>
            <SelectTrigger className="h-11 w-full sm:w-64 rounded-lg text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="inherit">Herdar do Catálogo / Canal</SelectItem>
              <SelectItem value="custom">Personalizar para este Item</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {paymentMode === "custom" && (
          <div className="space-y-4 p-4 rounded-lg bg-muted/30">
            <div className="flex flex-wrap gap-2">
              {PAYMENT_OPTIONS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() =>
                    setAllowedMethods((prev) =>
                      prev.includes(m.key) ? prev.filter((k) => k !== m.key) : [...prev, m.key],
                    )
                  }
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
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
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
                <Label className="text-xs">Entrada / Sinal</Label>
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
                <>
                  <div className="space-y-1">
                    <Label className="text-xs">
                      {downpaymentMode === "percentage_bps" ? "Entrada (%)" : "Sinal (R$)"}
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
                  <div className="space-y-1">
                    <Label className="text-xs">Prazo Saldo (dias)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={365}
                      value={balanceDueDays}
                      onChange={(e) => setBalanceDueDays(e.target.value)}
                      className="h-11 rounded-lg text-xs font-mono"
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
