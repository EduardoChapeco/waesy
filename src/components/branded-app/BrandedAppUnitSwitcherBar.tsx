import { useState } from "react";
import { MapPin, Store, ChevronDown, Check, MessageCircle, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatMoney } from "@/lib/money";
import type { BrandedAppUnitSummaryDTO } from "@/types/branded-app";

export interface BrandedAppUnitSwitcherBarProps {
  units: BrandedAppUnitSummaryDTO[];
  activeUnitId: string | null;
  onSelectUnit: (unit: BrandedAppUnitSummaryDTO) => void;
  brandName?: string;
}

export function BrandedAppUnitSwitcherBar({
  units,
  activeUnitId,
  onSelectUnit,
  brandName,
}: BrandedAppUnitSwitcherBarProps) {
  const [open, setOpen] = useState(false);

  if (!Array.isArray(units) || units.length <= 1) {
    return null;
  }

  const activeUnit = units.find((u) => u.id === activeUnitId) || units[0];
  const isOnline = activeUnit?.operational_status === "online";

  return (
    <>
      <div className="w-full bg-muted/50 border-b border-border/50 px-4 py-2">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex items-center gap-2 min-w-0 h-11 min-h-11 px-3 rounded-xl bg-card hover:bg-muted transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Selecionar loja ou unidade"
          >
            <span
              className={`size-2 rounded-full shrink-0 ${isOnline ? "bg-success" : "bg-destructive"}`}
            />
            <Store className="size-4 text-primary shrink-0" />
            <div className="text-left min-w-0">
              <span className="text-xs font-bold text-foreground block truncate">
                {activeUnit?.label || brandName || "Selecionar unidade"}
              </span>
              {activeUnit?.city && (
                <span className="text-2xs text-muted-foreground block truncate">
                  {activeUnit.city}
                  {activeUnit.state ? `/${activeUnit.state}` : ""}
                </span>
              )}
            </div>
            <ChevronDown className="size-4 text-muted-foreground shrink-0 ml-1" />
          </button>

          <Badge variant="secondary" className="text-2xs shrink-0">
            {units.length} lojas
          </Badge>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md pt-safe-modal rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Escolha a loja {brandName ? `• ${brandName}` : ""}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {units.map((unit) => {
              const selected = unit.id === activeUnit?.id;
              const unitOnline = unit.operational_status === "online";
              const address = [unit.street, unit.number, unit.neighborhood, unit.city]
                .filter(Boolean)
                .join(", ");
              return (
                <button
                  key={unit.id}
                  type="button"
                  onClick={() => {
                    onSelectUnit(unit);
                    setOpen(false);
                  }}
                  className={`w-full p-3 rounded-2xl text-left flex items-start gap-3 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    selected
                      ? "bg-primary/10 border border-primary/40"
                      : "bg-muted/40 hover:bg-muted border border-transparent"
                  }`}
                >
                  <div className="size-11 rounded-xl bg-card flex items-center justify-center shrink-0 overflow-hidden">
                    {unit.logo_url ? (
                      <img
                        src={unit.logo_url}
                        alt={unit.label}
                        className="size-full object-cover"
                      />
                    ) : (
                      <Store className="size-5 text-muted-foreground" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-foreground break-words">
                        {unit.label}
                      </span>
                      {selected ? (
                        <Check className="size-4 text-primary shrink-0" />
                      ) : (
                        <Badge
                          variant={unitOnline ? "secondary" : "destructive"}
                          className="text-2xs shrink-0"
                        >
                          {unitOnline ? "Aberta" : "Pausada"}
                        </Badge>
                      )}
                    </div>
                    {address && (
                      <p className="text-2xs text-muted-foreground flex items-start gap-1">
                        <MapPin className="size-3 shrink-0 mt-1" />
                        <span className="break-words">{address}</span>
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 text-2xs text-muted-foreground">
                      {unit.min_order_cents != null && unit.min_order_cents > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="size-3" />
                          Mín {formatMoney(unit.min_order_cents)}
                        </span>
                      )}
                      {unit.whatsapp_number && (
                        <span className="inline-flex items-center gap-1 text-success-strong font-medium">
                          <MessageCircle className="size-3" />
                          WhatsApp
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-2 flex justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
            >
              Fechar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
