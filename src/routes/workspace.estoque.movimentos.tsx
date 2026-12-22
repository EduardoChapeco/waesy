import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale/pt-BR";
import { toast } from "sonner";
import { Plus, Loader2, History, Box } from "lucide-react";

import { PageHeader } from "@/components/commerce/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { ChannelBadge } from "@/components/commerce/channel-badge";
import { EmptyState } from "@/components/state/states";
import { getStockMovements, adjustStock, getStockLevels } from "@/services/stock.functions";
import { listSupplyMovements } from "@/services/gastronomy-supplies.functions";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatMoney } from "@/lib/money";

const MOVEMENT_TYPES = [
  { value: "purchase", label: "Entrada de Fornecedor" },
  { value: "adjustment", label: "Ajuste Manual" },
  { value: "damage", label: "Avaria / Perda" },
  { value: "return", label: "Devolução" },
  { value: "transfer", label: "Transferência" },
] as const;

type AdjustMovementType = typeof MOVEMENT_TYPES[number]["value"];

export const Route = createFileRoute("/workspace/estoque/movimentos")({
  head: () => ({ meta: [{ title: "Movimentos de estoque | Workspace Waesy" }] }),
  loader: async () => {
    try {
      const [movements, stockLevels, supplyMovements] = await Promise.allSettled([
        getStockMovements({ data: { limit: 100 } }),
        getStockLevels({ data: {} }),
        listSupplyMovements({ data: { limit: 100 } }),
      ]);
      return {
        movements: movements.status === "fulfilled" && Array.isArray(movements.value) ? movements.value : [],
        stockLevels: stockLevels.status === "fulfilled" && Array.isArray(stockLevels.value) ? stockLevels.value : [],
        supplyMovements: supplyMovements.status === "fulfilled" && Array.isArray(supplyMovements.value) ? supplyMovements.value : [],
      };
    } catch (err) {
      console.error("[loader:workspace.estoque.movimentos]", err);
      return { movements: [], stockLevels: [], supplyMovements: [] };
    }
  },
  component: MovementsPage,
});

function getBadgeVariant(qty: number) {
  return qty > 0 ? "default" : qty < 0 ? "destructive" : "secondary";
}

function translateMovementType(type: string) {
  const map: Record<string, string> = {
    purchase: "Entrada de Fornecedor",
    sale: "Venda Concluída",
    reserve: "Reserva de Checkout",
    release: "Reserva Liberada",
    return: "Devolução",
    exchange_in: "Entrada de Troca",
    exchange_out: "Saída de Troca",
    adjustment: "Ajuste Manual",
    transfer: "Transferência",
    damage: "Avaria / Perda",
    purchase_entry: "Entrada de Compra",
    production_consumption: "Consumo em Lote",
    production_yield: "Rendimento de Lote",
    order_sale: "Baixa por Venda / Atendimento",
    waste: "Perda / Descarte",
    manual_adjustment: "Ajuste Manual",
    inventory_audit: "Auditoria de Estoque",
  };
  return map[type] || type;
}

function MovementsPage() {
  const {
    movements: initialMovements,
    stockLevels,
    supplyMovements: initialSupplyMovements,
  } = Route.useLoaderData() ?? {
    movements: [],
    stockLevels: [],
    supplyMovements: [],
  };
  const router = useRouter();

  const [ledgerTab, setLedgerTab] = useState<"skus" | "supplies">(
    initialMovements.length === 0 && initialSupplyMovements.length > 0 ? "supplies" : "skus",
  );
  const movements = Array.isArray(initialMovements) ? initialMovements : [];
  const supplyMovements = Array.isArray(initialSupplyMovements) ? initialSupplyMovements : [];
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form state
  const [variantId, setVariantId] = useState("");
  const [movementType, setMovementType] = useState<AdjustMovementType>("adjustment");
  const [qty, setQty] = useState("1");
  const [note, setNote] = useState("");

  const handleOpenDialog = () => {
    setVariantId("");
    setMovementType("adjustment");
    setQty("1");
    setNote("");
    setIsDialogOpen(true);
  };

  const handleSubmit = async () => {
    if (!variantId) {
      toast.error("Selecione um produto/variante.");
      return;
    }
    const qtyNum = parseInt(qty, 10);
    if (isNaN(qtyNum) || qtyNum === 0) {
      toast.error("Quantidade inválida. Use um número inteiro diferente de zero.");
      return;
    }

    setIsSubmitting(true);
    try {
      await adjustStock({
        data: {
          variantId,
          qty: qtyNum,
          movementType,
          note: note.trim() || undefined,
        },
      });
      toast.success("Movimento de estoque registrado com sucesso!");
      setIsDialogOpen(false);
      // Reload data
      await router.invalidate();
    } catch (e: any) {
      toast.error(e?.message || "Erro ao registrar movimento.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader /* design-lint-ignore DL-15 reason:"onClick pertence a controle interno do slot; o elemento em si nao e interativo" expiry:"2027-12-31" */
        title="Movimentações de Estoque"
        description="Histórico completo de entradas, saídas e ajustes manuais."
        actions={
          <Button
            onClick={handleOpenDialog}
            size="sm"
            className="rounded-lg font-semibold text-xs h-11 min-h-11 sm:h-9 gap-2"
          >
            <Plus className="size-3.5" />
            Registrar Movimento
          </Button>
        }
      />

      <Tabs value={ledgerTab} onValueChange={(v) => setLedgerTab(v as "skus" | "supplies")}>
        <TabsList className="h-11 min-h-11 rounded-lg bg-muted/50 p-1">
          <TabsTrigger value="skus" className="text-xs font-bold rounded-md px-4 cursor-pointer">
            Produtos & SKUs ({movements.length})
          </TabsTrigger>
          <TabsTrigger value="supplies" className="text-xs font-bold rounded-md px-4 cursor-pointer">
            Insumos / Kardex ({supplyMovements.length})
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {ledgerTab === "supplies" ? (
        supplyMovements.length === 0 ? (
          <EmptyState
            title="Nenhum movimento de insumo registrado"
            description="Entradas de compra, baixas por atendimento/pedido, produção e descartes aparecerão aqui."
          />
        ) : (
          <div className="rounded-lg border border-border/60 bg-card overflow-x-auto"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Insumo</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead className="text-right">Delta</TableHead>
                  <TableHead className="text-right">Saldo Pós</TableHead>
                  <TableHead className="text-right">Custo Unit.</TableHead>
                  <TableHead>Referência / Nota</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {supplyMovements.map((mov: any) => {
                  const delta = Number(mov.quantity_delta || 0);
                  const unit = mov.supplies?.unit || "un";
                  return (
                    <TableRow key={mov.id}>
                      <TableCell className="whitespace-nowrap text-xs">
                        {format(new Date(mov.created_at), "dd/MM/yyyy HH:mm", { locale: ptBR })}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-sm">{mov.supplies?.name || "Insumo"}</div>
                      </TableCell>
                      <TableCell className="text-xs">{translateMovementType(mov.movement_type)}</TableCell>
                      <TableCell className="text-right">
                        <Badge variant={getBadgeVariant(delta)}>
                          {delta > 0 ? `+${delta}` : delta} {unit}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {Number(mov.balance_after || 0)} {unit}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {formatMoney(Number(mov.unit_cost_cents || 0))}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {mov.notes || mov.reference_id || "—"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )
      ) : movements.length === 0 ? (
        <EmptyState /* design-lint-ignore DL-15 reason:"onClick pertence a controle interno do slot; o elemento em si nao e interativo" expiry:"2027-12-31" */
          title="Nenhum movimento registrado"
          description="Os movimentos de entrada, saída e ajuste de estoque aparecerão aqui."
          action={
            <Button onClick={handleOpenDialog} size="sm" variant="outline" className="rounded-lg text-xs font-semibold h-11 min-h-11 sm:h-9 gap-2">
              <Plus className="size-3.5" />
              Primeiro Ajuste
            </Button>
          }
        />
      ) : (
        <div className="rounded-lg border border-border/60 bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Canal</TableHead>
                <TableHead>Armazém</TableHead>
                <TableHead>Produto</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="text-right">Qtd</TableHead>
                <TableHead>Nota</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {movements.map((mov: any) => {
                const inferredChannel =
                  mov.reference_type === "variant_matrix"
                    ? "variant_matrix"
                    : mov.channel_source ||
                      mov.channel_origin ||
                      mov.metadata?.channel_source ||
                      mov.metadata?.channel ||
                      (mov.reference_type === "order" ? "online_store" : "pos");

                return (
                  <TableRow key={mov.id}>
                    <TableCell className="whitespace-nowrap text-xs">
                      {format(new Date(mov.created_at), "dd/MM/yyyy HH:mm", { locale: ptBR })}
                    </TableCell>
                    <TableCell>
                      <ChannelBadge source={inferredChannel} />
                    </TableCell>
                    <TableCell className="text-xs">
                      {mov.location?.name ? (
                        <span className="font-medium text-foreground flex items-center gap-2">
                          <Box className="size-3 text-muted-foreground" />
                          {mov.location.name}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Depósito Central</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-sm">{mov.variant?.product?.title || "Desconhecido"}</div>
                      <div className="text-xs text-muted-foreground font-mono">{mov.variant?.sku}</div>
                    </TableCell>
                    <TableCell className="text-xs">{translateMovementType(mov.movement_type)}</TableCell>
                    <TableCell className="text-right">
                      <Badge variant={getBadgeVariant(mov.qty)}>
                        {mov.qty > 0 ? `+${mov.qty}` : mov.qty}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="text-sm">
                        {mov.reference_type && (
                          <span className="font-medium mr-1 text-xs">{mov.reference_type}:</span>
                        )}
                        <span className="text-muted-foreground text-xs">{mov.note || "—"}</span>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {/* ── Modal de Ajuste Manual ── */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-md rounded-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Registrar Movimento de Estoque</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Registre entradas, saídas, ajustes ou avarias manualmente.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Produto / Variante */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold">Produto / Variante</Label>
              <Select value={variantId} onValueChange={setVariantId}>
                <SelectTrigger className="rounded-lg text-xs h-10">
                  <SelectValue placeholder="Selecione um produto..." />
                </SelectTrigger>
                <SelectContent>
                  {(Array.isArray(stockLevels) ? stockLevels : []).map((v: any) => (
                    <SelectItem key={v.id} value={v.id} className="text-xs">
                      <span className="font-medium">{v.product?.title || "Produto"}</span>
                      {v.sku && <span className="text-muted-foreground ml-2 font-mono">({v.sku})</span>}
                      <span className="text-muted-foreground ml-2">— {v.stock_on_hand ?? 0} un.</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Tipo de Movimento */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold">Tipo de Movimento</Label>
              <Select value={movementType} onValueChange={(v) => setMovementType(v as AdjustMovementType)}>
                <SelectTrigger className="rounded-lg text-xs h-10">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MOVEMENT_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value} className="text-xs">
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Quantidade */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold">
                Quantidade{" "}
                <span className="text-muted-foreground font-normal">
                  (positivo = entrada, negativo = saída)
                </span>
              </Label>
              <Input
                type="number"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                placeholder="Ex: 10 ou -5"
                className="rounded-lg text-xs h-10"
              />
            </div>

            {/* Observação */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold">Observação (opcional)</Label>
              <Textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Motivo do ajuste, número da NF, etc."
                className="rounded-lg text-xs resize-none"
                rows={3}
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setIsDialogOpen(false)}
              disabled={isSubmitting}
              className="rounded-lg text-xs h-9 min-h-11 sm:min-h-0"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={isSubmitting || !variantId}
              className="rounded-lg text-xs h-9 font-bold gap-2 min-h-11 sm:min-h-0"
            >
              {isSubmitting ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" /> : <Plus className="size-3.5" />}
              Registrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
