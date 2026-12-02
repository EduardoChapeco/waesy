import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Star, Loader2 } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { getAdminDestaques, toggleProductCollection } from "@/services/admin-catalog.functions";
import { formatMoney } from "@/lib/money";

export interface StoreHighlightsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  allProducts: Array<{ id: string; title: string; price_cents?: number; status?: string }>;
}

export function StoreHighlightsSheet({
  open,
  onOpenChange,
  allProducts,
}: StoreHighlightsSheetProps) {
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    getAdminDestaques()
      .then((res: any) => {
        if (res?.status === "ok" && Array.isArray(res.data)) {
          const ids = new Set<string>(
            res.data
              .filter((item: any) => Array.isArray(item.product_collections) && item.product_collections.length > 0)
              .map((item: any) => item.id),
          );
          setHighlightedIds(ids);
        } else {
          setHighlightedIds(new Set());
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open]);

  const handleToggle = async (productId: string, nextAdd: boolean) => {
    setTogglingId(productId);
    try {
      const res: any = await toggleProductCollection({
        data: {
          productId,
          collectionSlug: "destaques",
          add: nextAdd,
        },
      });
      if (res?.status === "error") {
        throw new Error(res.message || "Erro ao atualizar destaque.");
      }
      setHighlightedIds((prev) => {
        const next = new Set(prev);
        if (nextAdd) next.add(productId);
        else next.delete(productId);
        return next;
      });
      toast.success(nextAdd ? "Adicionado aos destaques da vitrine." : "Removido dos destaques.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar destaque.");
    } finally {
      setTogglingId(null);
    }
  };

  const publishedProducts = allProducts.filter((p) => p.status === "published");

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto pt-safe-modal pb-safe">
        <SheetHeader className="pb-4 border-b border-border/50">
          <SheetTitle className="text-base font-semibold flex items-center gap-2">
            <Star className="size-4 text-primary" />
            <span>Destaques da Vitrine</span>
          </SheetTitle>
          <SheetDescription className="text-xs">
            Selecione quais itens publicados aparecem no trilho principal de destaques.
          </SheetDescription>
        </SheetHeader>

        <div className="py-4 space-y-2">
          {loading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              <span>Carregando destaques...</span>
            </div>
          ) : publishedProducts.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground border border-dashed border-border/70 rounded-xl">
              Publique ao menos um item para destacá-lo na vitrine.
            </div>
          ) : (
            publishedProducts.map((item) => {
              const active = highlightedIds.has(item.id);
              return (
                <div
                  key={item.id}
                  className="p-4 rounded-xl border border-border/60 bg-card flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-semibold text-foreground truncate">{item.title}</p>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-muted-foreground">
                        {formatMoney(item.price_cents || 0)}
                      </span>
                      {active && (
                        <Badge variant="outline" className="text-xs">
                          Em Destaque
                        </Badge>
                      )}
                    </div>
                  </div>
                  <Switch
                    checked={active}
                    disabled={togglingId === item.id}
                    onCheckedChange={(checked) => handleToggle(item.id, checked)}
                  />
                </div>
              );
            })
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
