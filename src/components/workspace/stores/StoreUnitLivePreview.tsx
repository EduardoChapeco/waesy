import { useState } from "react";
import { MapPin, Phone, Search, Share2, Heart, ChevronLeft, Store, Clock, MessageCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

export interface StoreUnitPreviewData {
  label: string;
  brandName?: string;
  nicheLabel?: string;
  city?: string;
  state?: string;
  street?: string;
  number?: string;
  neighborhood?: string;
  description?: string;
  logoUrl?: string | null;
  coverUrl?: string | null;
  minOrderCents?: number;
  whatsappNumber?: string | null;
  operationalStatus?: string;
  acceptsDelivery?: boolean;
  acceptsPickup?: boolean;
}

export function StoreUnitLivePreview({ data }: { data: StoreUnitPreviewData }) {
  const [mode, setMode] = useState<"detail" | "list_card">("detail");
  const isOnline = data.operationalStatus !== "paused" && data.operationalStatus !== "inactive" && data.operationalStatus !== "closed";
  const addressLine = [data.street, data.number, data.neighborhood, data.city && data.state ? `${data.city}/${data.state}` : data.city]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h3 className="text-sm font-bold text-foreground">Preview da loja no App</h3>
        <p className="text-xs text-muted-foreground">
          Visualize como esta unidade aparece dentro do App Oficial.
        </p>
      </div>

      {/* Alternador Detalhes da loja | Cartão de lista */}
      <div
        role="tablist"
        aria-label="Modo de preview da unidade"
        className="inline-flex items-center p-1 rounded-xl bg-muted/60 gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "detail"}
          onClick={() => setMode("detail")}
          className={cn(
            "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            mode === "detail"
              ? "bg-card text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          Detalhes da loja
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "list_card"}
          onClick={() => setMode("list_card")}
          className={cn(
            "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            mode === "list_card"
              ? "bg-card text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          Cartão de lista
        </button>
      </div>

      {/* Moldura Mobile Apple HIG */}
      <div className="mx-auto max-w-xs rounded-3xl border border-border bg-background overflow-hidden">
        {/* Status bar simulada */}
        <div className="px-5 py-2 flex items-center justify-between text-2xs font-mono font-semibold text-muted-foreground bg-muted/30">
          <span>9:41</span>
          <span className="truncate max-w-36">{data.brandName || "App Oficial"}</span>
          <span>5G</span>
        </div>

        {mode === "detail" ? (
          <div className="pb-5">
            {/* Capa da unidade */}
            <div className="relative h-28 bg-muted overflow-hidden">
              {data.coverUrl ? (
                <img
                  src={data.coverUrl}
                  alt={data.label}
                  className="size-full object-cover"
                />
              ) : (
                <div className="size-full flex items-center justify-center text-muted-foreground/40">
                  <Store className="size-8" />
                </div>
              )}
              <div className="absolute top-2 inset-x-2 flex items-center justify-between">
                <span className="size-8 rounded-full bg-background/90 text-foreground flex items-center justify-center">
                  <ChevronLeft className="size-4" />
                </span>
                <div className="flex items-center gap-1">
                  <span className="size-8 rounded-full bg-background/90 text-foreground flex items-center justify-center">
                    <Search className="size-3.5" />
                  </span>
                  <span className="size-8 rounded-full bg-background/90 text-foreground flex items-center justify-center">
                    <Heart className="size-3.5" />
                  </span>
                  <span className="size-8 rounded-full bg-background/90 text-foreground flex items-center justify-center">
                    <Share2 className="size-3.5" />
                  </span>
                </div>
              </div>
            </div>

            {/* Cartão principal de perfil da unidade */}
            <div className="px-4 -mt-5 relative space-y-3">
              <div className="p-3 rounded-2xl bg-card border border-border/60 space-y-2">
                <div className="flex items-center gap-3">
                  <div className="size-12 rounded-xl bg-muted overflow-hidden shrink-0 flex items-center justify-center">
                    {data.logoUrl ? (
                      <img
                        src={data.logoUrl}
                        alt={data.label}
                        className="size-full object-cover"
                      />
                    ) : (
                      <Store className="size-5 text-muted-foreground" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-foreground break-words leading-tight">
                      {data.label || "Nome da Unidade"}
                    </p>
                    <p className="text-2xs text-muted-foreground truncate mt-1">
                      {data.nicheLabel || "Unidade Oficial"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1 pt-1">
                  <Badge variant={isOnline ? "secondary" : "destructive"} className="text-2xs">
                    {isOnline ? "Aberta agora" : "Pausada / Fechada"}
                  </Badge>
                  {data.acceptsDelivery && (
                    <Badge variant="outline" className="text-2xs">
                      Delivery
                    </Badge>
                  )}
                  {data.acceptsPickup && (
                    <Badge variant="outline" className="text-2xs">
                      Retirada
                    </Badge>
                  )}
                </div>

                {addressLine && (
                  <p className="text-2xs text-muted-foreground flex items-start gap-1">
                    <MapPin className="size-3 shrink-0 mt-1" />
                    <span className="break-words">{addressLine}</span>
                  </p>
                )}

                <div className="flex items-center justify-between text-2xs text-muted-foreground pt-1 border-t border-border/40">
                  <span className="flex items-center gap-1">
                    <Clock className="size-3" />
                    Mín: {formatMoney(data.minOrderCents || 0)}
                  </span>
                  {data.whatsappNumber && (
                    <span className="flex items-center gap-1 text-success-strong font-medium">
                      <MessageCircle className="size-3" />
                      WhatsApp
                    </span>
                  )}
                </div>
              </div>

              {/* Esqueleto visual de vitrine da unidade */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="p-2 rounded-xl bg-muted/50 space-y-2">
                  <div className="h-14 rounded-lg bg-muted" />
                  <div className="h-2.5 w-3/4 rounded bg-muted" />
                  <div className="h-2 w-1/2 rounded bg-muted" />
                </div>
                <div className="p-2 rounded-xl bg-muted/50 space-y-2">
                  <div className="h-14 rounded-lg bg-muted" />
                  <div className="h-2.5 w-3/4 rounded bg-muted" />
                  <div className="h-2 w-1/2 rounded bg-muted" />
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 space-y-3">
            <p className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
              Nossas Lojas no App
            </p>
            <div className="p-3 rounded-2xl bg-card border border-border/60 flex items-center gap-3">
              <div className="size-12 rounded-xl bg-muted overflow-hidden shrink-0 flex items-center justify-center">
                {data.logoUrl ? (
                  <img src={data.logoUrl} alt={data.label} className="size-full object-cover" />
                ) : (
                  <Store className="size-5 text-muted-foreground" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-foreground truncate">
                    {data.label || "Nome da Unidade"}
                  </p>
                  <span
                    className={`size-2 rounded-full shrink-0 ${isOnline ? "bg-success" : "bg-destructive"}`}
                  />
                </div>
                <p className="text-2xs text-muted-foreground truncate">
                  {addressLine || "Endereço da unidade"}
                </p>
                <div className="flex items-center gap-2 text-2xs text-muted-foreground">
                  <span>Mín {formatMoney(data.minOrderCents || 0)}</span>
                  {data.whatsappNumber && (
                    <span className="inline-flex items-center gap-1">
                      <Phone className="size-2.5" /> Contato ativo
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
