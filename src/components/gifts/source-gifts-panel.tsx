import { useEffect, useState } from "react";
import { Gift, Copy, MessageSquare, Sparkles, Plus, Loader2, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/money";
import {
  autoAllocateGiftsForSource,
  createManualGiftAllocation,
  listGiftsForSource,
} from "@/services/gift-campaigns.functions";

interface SourceGiftsPanelProps {
  sourceType: "order" | "travel_proposal" | "tourism_trip";
  sourceId: string;
  customerName?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  sourceReference?: string | null;
}

const STATUS_LABELS: Record<string, string> = {
  pending_choice: "Aguardando escolha",
  pending_address: "Aguardando endereço",
  ready_for_pickup: "Pronto p/ retirada",
  shipped: "Enviado",
  delivered: "Entregue (DRE)",
  picked_up: "Retirado (DRE)",
};

export function SourceGiftsPanel({
  sourceType,
  sourceId,
  customerName,
  customerPhone,
  customerEmail,
  sourceReference,
}: SourceGiftsPanelProps) {
  const [allocations, setAllocations] = useState<any[]>([]);
  const [catalog, setCatalog] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAutoRunning, setIsAutoRunning] = useState(false);
  const [selectedGiftId, setSelectedGiftId] = useState("");
  const [manualReason, setManualReason] = useState("");
  const [isAddingManual, setIsAddingManual] = useState(false);

  const loadData = async () => {
    try {
      setLoading(true);
      const res = await listGiftsForSource({ data: { sourceType, sourceId } });
      setAllocations(res?.allocations || []);
      setCatalog(res?.catalog || []);
    } catch {
      // Non-blocking panel load
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!sourceId) return;
    void loadData();
  }, [sourceType, sourceId]);

  const handleAutoAllocate = async () => {
    setIsAutoRunning(true);
    try {
      const res = await autoAllocateGiftsForSource({ data: { sourceType, sourceId } });
      if (res?.allocated?.length) {
        toast.success(`${res.allocated.length} brinde(s) alocado(s) pelas campanhas ativas.`);
        await loadData();
      } else {
        toast.info(res?.message || "Nenhuma campanha elegível encontrada para este valor.");
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao avaliar campanhas de brindes.");
    } finally {
      setIsAutoRunning(false);
    }
  };

  const handleManualAllocate = async () => {
    if (!selectedGiftId) {
      toast.error("Selecione um brinde do catálogo.");
      return;
    }
    if (manualReason.trim().length < 3) {
      toast.error("Informe um motivo para o registro de auditoria.");
      return;
    }
    setIsAddingManual(true);
    try {
      await createManualGiftAllocation({
        data: {
          giftItemId: selectedGiftId,
          sourceType,
          sourceId,
          sourceReference: sourceReference || sourceId.slice(0, 8),
          quantity: 1,
          customerName: customerName || null,
          customerPhone: customerPhone || null,
          customerEmail: customerEmail || null,
          reason: manualReason.trim(),
        },
      });
      toast.success("Brinde vinculado com sucesso e registrado na auditoria.");
      setSelectedGiftId("");
      setManualReason("");
      await loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao vincular brinde.");
    } finally {
      setIsAddingManual(false);
    }
  };

  const buildClaimUrl = (token: string) =>
    typeof window !== "undefined" ? `${window.location.origin}/brinde/${token}` : `/brinde/${token}`;

  const handleCopyClaimLink = (token: string) => {
    const url = buildClaimUrl(token);
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(url);
      toast.success("Link de endereço e resgate do brinde copiado!");
    }
  };

  const handleSendWhatsApp = (alloc: any) => {
    const url = buildClaimUrl(alloc.claim_token);
    const digits = String(alloc.customer_phone || customerPhone || "").replace(/\D/g, "");
    const text = encodeURIComponent(
      `Olá${customerName ? `, ${customerName}` : ""}! Seu brinde (${alloc.gift_item?.name || "Brinde exclusivo"}) está liberado. Acesse para confirmar a entrega ou retirada: ${url}`,
    );
    const target = digits ? `https://wa.me/${digits.startsWith("55") ? digits : `55${digits}`}?text=${text}` : `https://wa.me/?text=${text}`;
    window.open(target, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="rounded-xl border border-border bg-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Gift className="size-4 text-primary shrink-0" />
          <h3 className="text-sm font-bold text-foreground">Brindes & Solicitação de Endereço</h3>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={handleAutoAllocate}
          disabled={isAutoRunning}
          className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
        >
          {isAutoRunning ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Sparkles className="size-4" />}
          <span>Avaliar Campanhas</span>
        </Button>
      </div>

      {loading ? (
        <div className="py-4 text-xs text-muted-foreground">Carregando brindes vinculados...</div>
      ) : allocations.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Nenhum brinde vinculado a esta venda ainda. Avalie campanhas ativas ou vincule manualmente abaixo.
        </p>
      ) : (
        <div className="space-y-2">
          {allocations.map((alloc) => (
            <div
              key={alloc.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/20 p-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-foreground break-words">
                    {alloc.quantity}x {alloc.gift_item?.name || "Brinde"}
                  </span>
                  <Badge variant="outline" className="text-2xs">
                    {STATUS_LABELS[alloc.status] || alloc.status}
                  </Badge>
                </div>
                <p className="text-2xs text-muted-foreground tabular-nums">
                  Custo unitário: {formatMoney(Number(alloc.unit_cost_snapshot_cents || 0))}
                  {alloc.campaign?.name ? ` · Campanha: ${alloc.campaign.name}` : " · Vinculação manual"}
                </p>
              </div>
              {alloc.claim_token && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleCopyClaimLink(alloc.claim_token)}
                    className="h-11 min-h-11 px-3 rounded-lg text-xs gap-1 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Copy className="size-3.5" />
                    <span>Copiar Link</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleSendWhatsApp(alloc)}
                    className="h-11 min-h-11 px-3 rounded-lg text-xs gap-1 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <MessageSquare className="size-3.5" />
                    <span>Pedir Endereço</span>
                  </Button>
                  <Button
                    asChild
                    size="sm"
                    variant="ghost"
                    className="h-11 min-h-11 px-2 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <a href={buildClaimUrl(alloc.claim_token)} target="_blank" rel="noopener noreferrer" aria-label="Abrir página de resgate">
                      <ExternalLink className="size-4" />
                    </a>
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {catalog.length > 0 && (
        <div className="pt-3 border-t border-border/60 grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
          <select
            aria-label="Selecionar brinde manual"
            value={selectedGiftId}
            onChange={(e) => setSelectedGiftId(e.target.value)}
            className="h-11 min-h-11 rounded-lg border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">Vincular brinde manual...</option>
            {catalog.map((item) => {
              const freeStock = Math.max(0, Number(item.stock_available || 0) - Number(item.stock_reserved || 0));
              return (
                <option key={item.id} value={item.id} disabled={freeStock < 1}>
                  {item.name} ({freeStock} disp.)
                </option>
              );
            })}
          </select>
          <input
            type="text"
            placeholder="Motivo (ex.: cortesia VIP)"
            value={manualReason}
            onChange={(e) => setManualReason(e.target.value)}
            className="h-11 min-h-11 rounded-lg border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button
            type="button"
            size="sm"
            onClick={handleManualAllocate}
            disabled={isAddingManual || !selectedGiftId}
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isAddingManual ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Plus className="size-4" />}
            <span>Vincular Brinde</span>
          </Button>
        </div>
      )}
    </div>
  );
}
