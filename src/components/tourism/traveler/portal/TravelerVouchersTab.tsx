import { Copy, ExternalLink, Hotel, Plane, QrCode, Ticket } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { generateQrCodeDataUri } from "@/lib/qr-code";
import { filterScopedTravelServices } from "@/lib/travel/traveler-family-scoping";
import type { NormalizedPortalHotel } from "@/lib/tourism/traveler-portal-normalization";

interface TravelerVouchersTabProps {
  vouchers: any[];
  pendingVouchersCount?: number;
  reservationCode: string;
  primaryPnr: string;
  primaryHotel: NormalizedPortalHotel | null;
  viewerScope?: { roomNumber?: string | null; passengerName?: string | null; isFullAccess?: boolean } | null;
}

export function TravelerVouchersTab({
  vouchers,
  pendingVouchersCount = 0,
  reservationCode,
  primaryPnr,
  primaryHotel,
  viewerScope,
}: TravelerVouchersTabProps) {
  const visibleVouchers = Array.isArray(vouchers)
    ? vouchers.filter((v: any) => {
        if (!viewerScope || viewerScope.isFullAccess) return true;
        const isExtraTour = v.voucher_type === "tour" || v.voucher_type === "activity";
        if (!isExtraTour) return true;
        const scopedTours = Array.isArray(v.tours) ? v.tours : [];
        if (scopedTours.length === 0) return true;
        return filterScopedTravelServices(scopedTours, viewerScope as any).length > 0;
      })
    : [];
  const copyCode = (value: string, label: string) => {
    navigator.clipboard.writeText(value);
    toast.success(`${label} copiado.`);
  };

  return (
    <div className="space-y-6">
      {/* Cartão de Referência Rápida para Check-in */}
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border/60">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Ticket className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">
                Vouchers Oficiais & Acesso Rápido
              </h2>
              <p className="text-xs text-muted-foreground">
                Apresente o QR Code ou localizador no check-in do aeroporto, hotel ou receptivo.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => copyCode(reservationCode, "Código da reserva")}
            className="h-11 min-h-11 px-4 rounded-xl bg-muted/60 hover:bg-muted text-xs font-mono font-bold text-foreground inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span>Reserva #{reservationCode}</span>
            <Copy className="size-3.5 text-muted-foreground" />
          </button>
        </div>

        {/* Atalhos de Check-in (PNR + Hotel) */}
        {(primaryPnr || primaryHotel) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {primaryPnr && (
              <div className="p-4 rounded-xl bg-muted/40 flex items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                    <Plane className="size-3.5 text-sky-500" />
                    <span>Localizador Aéreo (PNR)</span>
                  </span>
                  <p className="text-base font-mono font-bold text-foreground">{primaryPnr}</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => copyCode(primaryPnr, "Localizador aéreo")}
                  className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-2 cursor-pointer shrink-0"
                >
                  <Copy className="size-3.5" />
                  <span>Copiar</span>
                </Button>
              </div>
            )}

            {primaryHotel && (
              <div className="p-4 rounded-xl bg-muted/40 flex items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                    <Hotel className="size-3.5 text-rose-500" />
                    <span>Check-in Hotel</span>
                  </span>
                  <p className="text-sm font-bold text-foreground break-words">
                    {primaryHotel.name}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {primaryHotel.checkInBr} → {primaryHotel.checkOutBr}
                    {primaryHotel.confirmationId ? ` · #${primaryHotel.confirmationId}` : ""}
                  </p>
                </div>
                {primaryHotel.confirmationId && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => copyCode(primaryHotel.confirmationId, "Reserva do hotel")}
                    className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-2 cursor-pointer shrink-0"
                  >
                    <Copy className="size-3.5" />
                    <span>Copiar</span>
                  </Button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Lista de Vouchers Emitidos */}
        {visibleVouchers.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
            {visibleVouchers.map((v: any, vIdx: number) => {
              const code = v.voucher_code || v.voucher_number || reservationCode;
              const qrUri = code ? generateQrCodeDataUri(String(code)) : "";
              const vHref = v.public_token ? `/voucher/${v.public_token}` : null;
              const isExtraTour = v.voucher_type === "tour" || v.voucher_type === "activity";
              const firstTour = Array.isArray(v.tours) && v.tours.length > 0 ? v.tours[0] : null;
              return (
                <div
                  key={v.id || vIdx}
                  className="p-5 rounded-xl bg-muted/40 flex flex-col sm:flex-row items-center gap-4"
                >
                  {qrUri && (
                    <div className="size-28 rounded-xl bg-background p-3 shrink-0 flex items-center justify-center">
                      <img
                        src={qrUri}
                        alt={`QR Code do voucher ${code}`}
                        className="size-full object-contain"
                      />
                    </div>
                  )}

                  <div className="flex-1 min-w-0 space-y-3 w-full">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-foreground break-words">
                        {v.title || v.destination || `Voucher #${code}`}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {isExtraTour && (
                          <Badge variant="outline" className="text-2xs">
                            Passeio / Experiência
                          </Badge>
                        )}
                        <Badge variant="secondary" className="text-2xs">
                          {v.status === "issued" ? "Emitido" : v.status || "Emitido"}
                        </Badge>
                      </div>
                    </div>

                    {firstTour && (
                      <p className="text-xs text-muted-foreground break-words">
                        {[
                          firstTour.date,
                          firstTour.pickup_time ? `Busca ${firstTour.pickup_time}` : firstTour.start_time,
                          firstTour.meeting_point || firstTour.location,
                          firstTour.contact_phone,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}

                    <p className="text-xs text-muted-foreground font-mono">
                      Código: <strong className="text-foreground">{code}</strong>
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {vHref && (
                        <Button
                          asChild
                          size="sm"
                          className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold gap-2"
                        >
                          <a href={vHref} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="size-3.5" />
                            <span>{isExtraTour ? "Abrir Experiência" : "Abrir Voucher Completo"}</span>
                          </a>
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => copyCode(String(code), "Código do voucher")}
                        className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer"
                      >
                        <Copy className="size-3.5" />
                        <span>Copiar</span>
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-8 rounded-xl bg-muted/30 text-center space-y-2">
            <QrCode className="size-8 text-muted-foreground mx-auto" />
            <p className="text-sm font-semibold text-foreground">
              {pendingVouchersCount > 0
                ? "Voucher em conferência pela agência"
                : "Vouchers em preparação pela agência"}
            </p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              {pendingVouchersCount > 0
                ? `Há ${pendingVouchersCount} documento(s) aguardando liberação manual do seu consultor. Assim que for liberado, o QR Code aparecerá aqui.`
                : "Os vouchers são liberados manualmente pela agência após a conferência final dos bilhetes e reservas."}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
