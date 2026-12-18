import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChefHat, Loader2, Plus, Settings, Trash2, UtensilsCrossed } from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericField } from "@/components/ui/numeric-field";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { EmptyState, ErrorState } from "@/components/state/states";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  deleteRestaurantTable,
  getPosSettings,
  listKdsActiveOrders,
  listRestaurantTables,
  savePosSettings,
  saveRestaurantTable,
  updateKdsItemStatus,
  updateKdsOrderStatus,
  updateRestaurantTableStatus,
} from "@/services/pdv.functions";
import { KDSOrderCard, type KDSOrder } from "@/components/pos/kds-order-card";

export function PdvSettingsSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [maxDiscount, setMaxDiscount] = useState(5);
  const [pinDiscount, setPinDiscount] = useState(true);
  const [pinRefund, setPinRefund] = useState(true);
  const [pinVoid, setPinVoid] = useState(true);
  const [saving, setSaving] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["pos-settings-governance"],
    queryFn: () => getPosSettings(),
    enabled: open,
  });

  useEffect(() => {
    if (!data) return;
    setMaxDiscount(Number(data.max_discount_without_pin ?? 5));
    setPinDiscount(Boolean(data.require_pin_for_discount ?? true));
    setPinRefund(Boolean(data.require_pin_for_refund ?? true));
    setPinVoid(Boolean(data.require_pin_for_void ?? true));
  }, [data]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await savePosSettings({
        data: {
          maxDiscountWithoutPin: Math.min(100, Math.max(0, maxDiscount)),
          requirePinForDiscount: pinDiscount,
          requirePinForRefund: pinRefund,
          requirePinForVoid: pinVoid,
        },
      });
      toast.success("Regras de governança do PDV salvas.");
      await refetch();
      onOpenChange(false);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar regras do PDV.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md p-6 overflow-y-auto space-y-5">
        <SheetHeader className="space-y-1">
          <SheetTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <Settings className="size-4 text-primary" />
            <span>Regras & Governança do PDV</span>
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            Controle descontos sem autorização e exigência de PIN gerencial no balcão.
          </SheetDescription>
        </SheetHeader>

        {isLoading ? (
          <p className="text-xs text-muted-foreground text-center py-6">Carregando regras...</p>
        ) : isError ? (
          <ErrorState title="Erro ao carregar regras" description="Tente novamente." onRetry={() => void refetch()} />
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Desconto máximo sem PIN (%)</Label>
              <Input
                type="number"
                min={0}
                max={100}
                value={maxDiscount}
                onChange={(e) => setMaxDiscount(Number(e.target.value) || 0)}
                className="h-11 text-xs font-mono rounded-lg"
              />
            </div>

            <div className="divide-y divide-border/60 border-t border-b border-border/60">
              <div className="py-3 flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-foreground">Exigir PIN para desconto acima do limite</span>
                <Switch checked={pinDiscount} onCheckedChange={setPinDiscount} />
              </div>
              <div className="py-3 flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-foreground">Exigir PIN para estorno / devolução</span>
                <Switch checked={pinRefund} onCheckedChange={setPinRefund} />
              </div>
              <div className="py-3 flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-foreground">Exigir PIN para cancelamento de item</span>
                <Switch checked={pinVoid} onCheckedChange={setPinVoid} />
              </div>
            </div>

            <Button
              type="submit"
              disabled={saving}
              className="w-full h-11 min-h-11 text-xs font-semibold rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {saving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none mr-2" /> : null}
              Salvar Regras do PDV
            </Button>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}

export function RestaurantTablesManagerSheet({
  open,
  onOpenChange,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged?: () => void;
}) {
  const [tableNumber, setTableNumber] = useState(1);
  const [tableName, setTableName] = useState("");
  const [zone, setZone] = useState("salao");
  const [capacity, setCapacity] = useState(4);
  const [saving, setSaving] = useState(false);

  const { data: tables = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["pdv-restaurant-tables-crud"],
    queryFn: () => listRestaurantTables(),
    enabled: open,
  });

  const handleSaveTable = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveRestaurantTable({
        data: {
          tableNumber: Math.max(1, tableNumber),
          tableName: tableName.trim() || null,
          zone,
          capacity: Math.max(1, capacity),
          shape: "square",
          posX: 0,
          posY: 0,
        },
      });
      setTableName("");
      toast.success(`Mesa #${tableNumber} salva.`);
      await refetch();
      onChanged?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar mesa.");
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (tableId: string, status: "available" | "occupied" | "reserved" | "cleaning") => {
    try {
      await updateRestaurantTableStatus({ data: { tableId, status } });
      toast.success("Status da mesa atualizado.");
      await refetch();
      onChanged?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar mesa.");
    }
  };

  const handleDelete = async (tableId: string) => {
    try {
      await deleteRestaurantTable({ data: { tableId } });
      toast.success("Mesa excluída.");
      await refetch();
      onChanged?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao excluir mesa.");
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-lg p-6 overflow-y-auto space-y-5">
        <SheetHeader className="space-y-1">
          <SheetTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <UtensilsCrossed className="size-4 text-primary" />
            <span>Cadastro de Mesas do Salão</span>
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            Adicione, altere status ou remova mesas livres vinculadas ao salão.
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSaveTable} className="space-y-3 pb-4 border-b border-border/60">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <NumericField min={1} fallbackValue={1} value={tableNumber} onChange={setTableNumber} placeholder="Nº Mesa" className="h-11 text-xs font-mono rounded-lg" />
            <Input value={tableName} onChange={(e) => setTableName(e.target.value)} placeholder="Apelido (ex: Varanda)" className="h-11 text-xs rounded-lg" />
            <NumericField min={1} max={60} fallbackValue={4} value={capacity} onChange={setCapacity} placeholder="Lugares" className="h-11 text-xs font-mono rounded-lg" />
          </div>
          <div className="flex gap-2">
            <Select value={zone} onValueChange={setZone}>
              <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg flex-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="salao">Salão Principal</SelectItem>
                <SelectItem value="varanda">Varanda / Externo</SelectItem>
                <SelectItem value="vip">Área VIP</SelectItem>
                <SelectItem value="balcao">Balcão</SelectItem>
              </SelectContent>
            </Select>
            <Button type="submit" variant="secondary" disabled={saving} className="h-11 min-h-11 px-4 text-xs font-semibold gap-1 rounded-lg cursor-pointer">
              {saving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Plus className="size-4" />}
              <span>Salvar Mesa</span>
            </Button>
          </div>
        </form>

        {isLoading ? (
          <p className="text-xs text-muted-foreground text-center py-6">Carregando mesas...</p>
        ) : isError ? (
          <ErrorState title="Erro ao listar mesas" description="Tente novamente." onRetry={() => void refetch()} />
        ) : tables.length === 0 ? (
          <EmptyState title="Nenhuma mesa cadastrada" description="Crie a primeira mesa do salão acima." />
        ) : (
          <div className="divide-y divide-border/60 border-t border-b border-border/60">
            {tables.map((t: any) => (
              <div key={t.id} className="py-3 flex items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-bold text-foreground">
                    Mesa #{t.table_number} {t.table_name ? `· ${t.table_name}` : ""}
                  </p>
                  <p className="text-muted-foreground">
                    Zona: {t.zone} · {t.capacity} lugares · Status: {t.status}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleStatusChange(t.id, t.status === "available" ? "reserved" : "available")}
                    className="h-11 min-h-11 px-2 text-xs rounded-lg cursor-pointer"
                  >
                    {t.status === "available" ? "Reservar" : "Liberar"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label={`Excluir mesa ${t.table_number}`}
                    onClick={() => void handleDelete(t.id)}
                    className="size-11 min-h-11 min-w-11 p-0 text-destructive rounded-lg cursor-pointer"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

export function KdsDedicatedQueueSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: kdsOrders = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["pdv-kds-active-orders-dedicated"],
    queryFn: () => listKdsActiveOrders({ data: {} }),
    enabled: open,
    refetchInterval: open ? 8000 : false,
  });

  const handleStart = async (kdsOrderId: string) => {
    try {
      await updateKdsOrderStatus({ data: { kdsOrderId, status: "in_preparation" } });
      toast.success("Preparo iniciado na praça KDS.");
      await refetch();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao iniciar preparo.");
    }
  };

  const handleComplete = async (kdsOrderId: string) => {
    try {
      await updateKdsOrderStatus({ data: { kdsOrderId, status: "ready" } });
      toast.success("Pedido marcado como pronto no KDS.");
      await refetch();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao concluir pedido KDS.");
    }
  };

  const handleToggleItem = async (_orderId: string, itemId: string, currentlyCompleted: boolean) => {
    try {
      await updateKdsItemStatus({ data: { itemId, status: currentlyCompleted ? "preparing" : "ready" } });
      await refetch();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar item KDS.");
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl p-6 overflow-y-auto space-y-5">
        <SheetHeader className="space-y-1">
          <SheetTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <ChefHat className="size-4 text-primary" />
            <span>Fila KDS por Item (Praças)</span>
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            Controle granular por item e transição de preparo na fila nativa `kds_orders`.
          </SheetDescription>
        </SheetHeader>

        {isLoading ? (
          <p className="text-xs text-muted-foreground text-center py-6">Carregando fila KDS...</p>
        ) : isError ? (
          <ErrorState title="Erro ao consultar fila KDS" description="Tente novamente." onRetry={() => void refetch()} />
        ) : kdsOrders.length === 0 ? (
          <EmptyState title="Fila KDS vazia" description="Novos tickets de cozinha enviados às praças aparecerão aqui." />
        ) : (
          <div className="space-y-4">
            {kdsOrders.map((raw: any) => {
              const items = (raw.items || []).map((it: any) => ({
                id: it.id,
                name: it.product_title || it.item_name || "Item",
                quantity: Number(it.quantity || 1),
                notes: it.notes || undefined,
                isCompleted: it.status === "ready" || it.status === "delivered",
              }));
              const mapped: KDSOrder = {
                id: raw.id,
                orderNumber: String(raw.ticket_number || raw.id?.slice(0, 6) || "KDS"),
                customerName: raw.customer_name || undefined,
                tableNumber: raw.table?.table_number ? String(raw.table.table_number) : undefined,
                source: raw.table ? "table" : raw.source === "delivery" ? "delivery" : "pdv",
                priority: raw.priority === "urgent" ? "urgent" : raw.priority === "vip" ? "vip" : "normal",
                status: raw.status === "ready" ? "ready" : raw.status === "in_preparation" ? "in_preparation" : "queued",
                createdAt: raw.created_at || new Date().toISOString(),
                items,
              };
              return (
                <div key={raw.id} className="space-y-1">
                  <Badge variant="outline" className="text-xs font-mono">
                    Status KDS: {raw.status}
                  </Badge>
                  <KDSOrderCard
                    order={mapped}
                    onStartPreparation={(id) => void handleStart(id)}
                    onCompleteOrder={(id) => void handleComplete(id)}
                    onToggleItem={(oid, iid) => {
                      const found = items.find((i: any) => i.id === iid);
                      void handleToggleItem(oid, iid, Boolean(found?.isCompleted));
                    }}
                  />
                </div>
              );
            })}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
