import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Users, ShieldCheck, Wallet, Edit2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  listSellerCommercialProfilesFn,
  upsertSellerCommercialProfileFn,
  adjustSellerFlexBalanceFn,
} from "@/services/catalog-portfolios.functions";
import { formatMoney } from "@/lib/money";

export function SellerCommercialProfilesPanel() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["seller-commercial-profiles"],
    queryFn: () => listSellerCommercialProfilesFn(),
  });

  const [editingSeller, setEditingSeller] = useState<any | null>(null);
  const [allowedCatalogIds, setAllowedCatalogIds] = useState<string[]>([]);
  const [allowedTableIds, setAllowedTableIds] = useState<string[]>([]);
  const [defaultTableId, setDefaultTableId] = useState<string>("none");
  const [maxDiscountPct, setMaxDiscountPct] = useState("5");
  const [flexEnabled, setFlexEnabled] = useState(false);
  const [allowPriceOverride, setAllowPriceOverride] = useState(false);
  const [canSellInternal, setCanSellInternal] = useState(true);
  const [requireApproval, setRequireApproval] = useState(true);

  const [flexDialogSeller, setFlexDialogSeller] = useState<any | null>(null);
  const [flexAmountReais, setFlexAmountReais] = useState("100");
  const [flexReason, setFlexReason] = useState("Crédito manual de margem comercial");

  const saveMutation = useMutation({
    mutationFn: () =>
      upsertSellerCommercialProfileFn({
        data: {
          member_id: editingSeller.member_id,
          allowed_catalog_ids: allowedCatalogIds,
          allowed_price_table_ids: allowedTableIds,
          default_price_table_id: defaultTableId !== "none" ? defaultTableId : null,
          max_discount_bps: Math.max(0, Math.min(5000, Math.round((Number(maxDiscountPct) || 0) * 100))),
          flex_enabled: flexEnabled,
          allow_price_override: allowPriceOverride,
          can_sell_internal_groups: canSellInternal,
          require_manager_approval_above_limit: requireApproval,
        },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["seller-commercial-profiles"] });
      toast.success("Perfil comercial e alçada do vendedor salvos.");
      setEditingSeller(null);
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao salvar perfil."),
  });

  const flexMutation = useMutation({
    mutationFn: () =>
      adjustSellerFlexBalanceFn({
        data: {
          seller_profile_id: flexDialogSeller.commercial_profile.id,
          amount_cents: Math.round((Number(flexAmountReais) || 0) * 100),
          reason: flexReason,
        },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["seller-commercial-profiles"] });
      toast.success("Saldo Flex ajustado com registro imutável no ledger.");
      setFlexDialogSeller(null);
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao ajustar Saldo Flex."),
  });

  const openEdit = (seller: any) => {
    const cp = seller.commercial_profile;
    setEditingSeller(seller);
    setAllowedCatalogIds(Array.isArray(cp?.allowed_catalog_ids) ? cp.allowed_catalog_ids : []);
    setAllowedTableIds(Array.isArray(cp?.allowed_price_table_ids) ? cp.allowed_price_table_ids : []);
    setDefaultTableId(cp?.default_price_table_id || "none");
    setMaxDiscountPct(String(Number(cp?.max_discount_bps || 0) / 100));
    setFlexEnabled(Boolean(cp?.flex_enabled));
    setAllowPriceOverride(Boolean(cp?.allow_price_override));
    setCanSellInternal(cp?.can_sell_internal_groups ?? true);
    setRequireApproval(cp?.require_manager_approval_above_limit ?? true);
  };

  return (
    <div className="space-y-4">
      <div className="p-5 rounded-xl bg-card border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-foreground flex items-center gap-2">
            <Users className="size-5 text-primary" aria-hidden="true" />
            <span>Força de Vendas, Alçadas & Saldo Flex</span>
          </h2>
          <p className="text-xs text-muted-foreground">
            Vincule catálogos, tabelas de preço, limite de desconto (%) e conta-corrente de margem (Saldo Flex) por vendedor.
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="h-40 rounded-xl bg-muted/40 animate-pulse motion-reduce:animate-none" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {(data?.sellers || []).map((seller: any) => {
            const cp = seller.commercial_profile;
            return (
              <div key={seller.member_id} className="p-5 rounded-xl bg-card border border-border space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">{seller.full_name}</h3>
                    <p className="text-xs text-muted-foreground">{seller.email}</p>
                  </div>
                  <Badge variant="outline" className="text-2xs capitalize">{seller.role}</Badge>
                </div>

                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge variant="secondary" className="font-mono tabular-nums">
                    Desconto máx.: {(Number(cp?.max_discount_bps || 0) / 100).toFixed(1)}%
                  </Badge>
                  <Badge variant={cp?.flex_enabled ? "default" : "secondary"} className="font-mono tabular-nums">
                    Flex: {formatMoney(Number(cp?.flex_balance_cents || 0))}
                  </Badge>
                  {cp?.can_sell_internal_groups && (
                    <Badge variant="outline" className="gap-1">
                      <ShieldCheck className="size-3" aria-hidden="true" />
                      Grupos Internos
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-3 border-t border-border/50">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => openEdit(seller)}
                    className="flex-1 h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2"
                  >
                    <Edit2 className="size-4" aria-hidden="true" />
                    <span>Configurar Alçada</span>
                  </Button>
                  {cp?.id && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setFlexDialogSeller(seller);
                        setFlexAmountReais("100");
                      }}
                      className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2"
                    >
                      <Wallet className="size-4 text-primary" aria-hidden="true" />
                      <span>Ajustar Flex</span>
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={Boolean(editingSeller)} onOpenChange={(open) => !open && setEditingSeller(null)}>
        <DialogContent className="max-w-xl max-h-screen overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Perfil Comercial — {editingSeller?.full_name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label className="text-xs font-semibold">Catálogos / Portfólios Liberados</Label>
              <div className="grid grid-cols-1 gap-2">
                {(data?.catalogs || []).map((c: any) => (
                  <label key={c.id} className="flex items-center gap-3 p-3 rounded-lg border border-border min-h-11 cursor-pointer">
                    <Checkbox
                      checked={allowedCatalogIds.includes(c.id)}
                      onCheckedChange={() =>
                        setAllowedCatalogIds((prev) =>
                          prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id],
                        )
                      }
                    />
                    <span className="text-xs font-medium">{c.name}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Tabelas de Preço Permitidas</Label>
              <div className="grid grid-cols-1 gap-2">
                {(data?.priceTables || []).map((t: any) => (
                  <label key={t.id} className="flex items-center gap-3 p-3 rounded-lg border border-border min-h-11 cursor-pointer">
                    <Checkbox
                      checked={allowedTableIds.includes(t.id)}
                      onCheckedChange={() =>
                        setAllowedTableIds((prev) =>
                          prev.includes(t.id) ? prev.filter((id) => id !== t.id) : [...prev, t.id],
                        )
                      }
                    />
                    <span className="text-xs font-medium">{t.name}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Tabela Padrão</Label>
                <Select value={defaultTableId} onValueChange={setDefaultTableId}>
                  <SelectTrigger className="h-11 rounded-lg text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhuma (Padrão do catálogo)</SelectItem>
                    {(data?.priceTables || []).map((t: any) => (
                      <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Desconto Máximo (%)</Label>
                <Input
                  type="number"
                  min={0}
                  max={50}
                  step="0.5"
                  value={maxDiscountPct}
                  onChange={(e) => setMaxDiscountPct(e.target.value)}
                  className="h-11 rounded-lg text-xs font-mono"
                />
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-border/50">
              <label className="flex items-center justify-between gap-2 min-h-11 cursor-pointer">
                <span className="text-xs font-medium">Ativar Saldo Flex (conta-corrente de margem)</span>
                <Switch checked={flexEnabled} onCheckedChange={setFlexEnabled} />
              </label>
              <label className="flex items-center justify-between gap-2 min-h-11 cursor-pointer">
                <span className="text-xs font-medium">Permitir alterar preço unitário manualmente</span>
                <Switch checked={allowPriceOverride} onCheckedChange={setAllowPriceOverride} />
              </label>
              <label className="flex items-center justify-between gap-2 min-h-11 cursor-pointer">
                <span className="text-xs font-medium">Pode vender grupos internos (PDV / Garçom)</span>
                <Switch checked={canSellInternal} onCheckedChange={setCanSellInternal} />
              </label>
              <label className="flex items-center justify-between gap-2 min-h-11 cursor-pointer">
                <span className="text-xs font-medium">Exigir aprovação gerencial acima do limite</span>
                <Switch checked={requireApproval} onCheckedChange={setRequireApproval} />
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditingSeller(null)} className="h-11">
              Cancelar
            </Button>
            <Button type="button" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending} className="h-11">
              {saveMutation.isPending ? "Salvando..." : "Salvar Alçada"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(flexDialogSeller)} onOpenChange={(open) => !open && setFlexDialogSeller(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Ajustar Saldo Flex</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Valor (R$ — positivo credita, negativo debita)</Label>
              <Input
                type="number"
                step="0.01"
                value={flexAmountReais}
                onChange={(e) => setFlexAmountReais(e.target.value)}
                className="h-11 font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Motivo (auditoria)</Label>
              <Input
                value={flexReason}
                onChange={(e) => setFlexReason(e.target.value)}
                className="h-11 text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setFlexDialogSeller(null)} className="h-11">
              Cancelar
            </Button>
            <Button type="button" onClick={() => flexMutation.mutate()} disabled={flexMutation.isPending} className="h-11">
              Registrar Ajuste
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
