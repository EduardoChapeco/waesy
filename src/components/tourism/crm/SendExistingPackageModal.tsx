import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bus, Calendar, Copy, ExternalLink, Loader2, Search, Send } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { listAgencyGroupTours } from "@/services/group-tours.functions";
import { formatMoney } from "@/lib/money";
import { trackAndOpenWhatsApp } from "@/lib/whatsapp";

interface SendExistingPackageModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerName?: string | null;
  customerPhone?: string | null;
}

export function SendExistingPackageModal({
  open,
  onOpenChange,
  customerName,
  customerPhone,
}: SendExistingPackageModalProps) {
  const [search, setSearch] = useState("");

  const { data: tours = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["agency-group-tours-kanban-picker"],
    queryFn: () => listAgencyGroupTours(),
    enabled: open,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (tours || []).filter((t: any) => {
      if (!q) return true;
      return (
        String(t.title || "").toLowerCase().includes(q) ||
        String(t.destination || "").toLowerCase().includes(q)
      );
    });
  }, [tours, search]);

  const buildShareUrl = (tourId: string) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return `${origin}/turismo/${tourId}`;
  };

  const handleCopyLink = (tour: any) => {
    const url = buildShareUrl(tour.id);
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(url);
      toast.success(`Link de "${tour.title}" copiado!`);
    }
  };

  const handleSendWhatsApp = (tour: any) => {
    const url = buildShareUrl(tour.id);
    const greeting = customerName ? `Olá ${customerName.split(" ")[0]}! ` : "Olá! ";
    const priceLabel = tour.price_cents > 0 ? ` a partir de ${formatMoney(tour.price_cents)}` : "";
    const msg = `${greeting}Separei esta opção de pacote/grupo para você: *${tour.title}* (${tour.destination})${priceLabel}. Veja o roteiro completo e reserve sua poltrona aqui: ${url}`;
    const phone = String(customerPhone || "").replace(/\D+/g, "");
    if (phone.length >= 10) {
      trackAndOpenWhatsApp({
        phone,
        message: msg,
        entityType: "tourism",
        entityId: tour.id,
        entityTitle: tour.title,
      });
    } else if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(msg);
      toast.success("Mensagem pronta copiada para colar no WhatsApp!");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl rounded-xl p-6 bg-card border-border max-h-screen overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base font-bold flex items-center gap-2">
            <Bus className="size-4 text-primary" />
            <span>Enviar Pacote ou Grupo da Vitrine</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Selecione uma viagem, excursão ou pacote pré-existente para enviar diretamente ao cliente.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          <div className="relative">
            <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por destino ou nome do pacote..."
              className="h-11 pl-9 text-xs rounded-lg"
            />
          </div>

          {isLoading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              <span>Carregando pacotes e grupos da agência...</span>
            </div>
          ) : isError ? (
            <div className="py-6 text-center rounded-xl border border-destructive/30 bg-destructive/5 space-y-2">
              <p className="text-xs font-bold text-destructive">Erro ao carregar pacotes da agência.</p>
              <Button type="button" variant="outline" onClick={() => refetch()} className="h-11 min-h-11 px-4 text-xs font-bold">
                Tentar novamente
              </Button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-8 text-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
              Nenhum pacote ou grupo encontrado com este filtro.
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((tour: any) => (
                <div
                  key={tour.id}
                  className="p-4 rounded-xl border border-border bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-foreground truncate">
                        {tour.title}
                      </span>
                      <Badge variant="outline" className="text-2xs">
                        {tour.destination}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground flex items-center gap-2">
                      <Calendar className="size-3.5" />
                      <span>{tour.departure_date || "Saída programada"}</span>
                      {tour.price_cents > 0 && (
                        <>
                          <span>•</span>
                          <strong className="font-mono text-foreground">
                            {formatMoney(tour.price_cents)}
                          </strong>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleCopyLink(tour)}
                      className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-2"
                    >
                      <Copy className="size-4" />
                      <span>Link</span>
                    </Button>
                    <Button
                      type="button"
                      onClick={() => handleSendWhatsApp(tour)}
                      className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-2"
                    >
                      <Send className="size-4" />
                      <span>WhatsApp</span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
