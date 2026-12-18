import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  Hotel,
  LifeBuoy,
  Plane,
  QrCode,
  Ticket,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import type {
  NormalizedPortalHotel,
  TripCountdownInfo,
  TripTravelScope,
} from "@/lib/tourism/traveler-portal-normalization";

export interface TravelerTripHeroProps {
  destination: string;
  hotelName: string | null;
  roomDescription: string | null;
  reservationCode: string;
  operatorName: string;
  agencyName: string;
  agencyLogoUrl: string | null;
  coverUrl: string | null;
  travelStartBr: string;
  travelEndBr: string;
  nightsCount: number | null;
  passengersCount: number;
  leadPassengerName: string;
  primaryPnr: string;
  primaryVoucherHref: string | null;
  statusBadge: { label: string; tone: "success" | "info" | "warning" | "neutral" };
  travelScope: TripTravelScope;
  countdown: TripCountdownInfo;
  primaryHotel: NormalizedPortalHotel | null;
  flightsCount: number;
  onDownloadCalendar: () => void;
  onOpenSupport: () => void;
  onOpenVouchersTab: () => void;
}

export function TravelerTripHero({
  destination,
  hotelName,
  roomDescription,
  reservationCode,
  operatorName,
  agencyName,
  agencyLogoUrl,
  coverUrl,
  travelStartBr,
  travelEndBr,
  nightsCount,
  passengersCount,
  leadPassengerName,
  primaryPnr,
  primaryVoucherHref,
  statusBadge,
  travelScope,
  countdown,
  primaryHotel,
  flightsCount,
  onDownloadCalendar,
  onOpenSupport,
  onOpenVouchersTab,
}: TravelerTripHeroProps) {
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const statusToneClass =
    statusBadge.tone === "success"
      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
      : statusBadge.tone === "warning"
        ? "bg-warning/15 text-warning-strong border-warning/30"
        : statusBadge.tone === "info"
          ? "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25"
          : "bg-muted text-muted-foreground border-border";

  const copyText = (value: string, label: string) => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    toast.success(`${label} copiado.`);
  };

  return (
    <header className="w-full bg-card border-b border-border">
      {/* Barra Superior de Identidade da Agência & Retorno */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-border/60">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-2 -ml-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Link to="/conta/viagens">
              <ArrowLeft className="size-4 shrink-0" />
              <span>Minhas Viagens</span>
            </Link>
          </Button>

          <span className="h-5 w-px bg-border hidden sm:block" aria-hidden="true" />

          <div className="flex items-center gap-2 min-w-0">
            {agencyLogoUrl ? (
              <img
                src={agencyLogoUrl}
                alt={agencyName}
                className="h-8 w-auto max-w-28 object-contain rounded-md shrink-0"
              />
            ) : (
              <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Compass className="size-4" />
              </div>
            )}
            <div className="min-w-0 hidden sm:block">
              <p className="text-xs font-bold text-foreground truncate">{agencyName}</p>
              {operatorName && operatorName !== agencyName && (
                <p className="text-2xs text-muted-foreground truncate">Operadora: {operatorName}</p>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => copyText(reservationCode, "Código da reserva")}
            className="h-11 min-h-11 px-3 rounded-xl bg-muted/60 hover:bg-muted text-xs font-mono font-semibold text-foreground inline-flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            title="Copiar código da reserva"
          >
            <span>#{reservationCode}</span>
            <Copy className="size-3.5 text-muted-foreground" />
          </button>

          <span
            className={`h-11 px-4 rounded-xl border text-xs font-bold inline-flex items-center gap-2 ${statusToneClass}`}
          >
            <CheckCircle2 className="size-4 shrink-0" />
            <span>{statusBadge.label}</span>
          </span>
        </div>
      </div>

      {/* Corpo Editorial do Hero */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        <div
          className={`grid gap-6 items-center ${
            coverUrl ? "grid-cols-1 lg:grid-cols-12" : "grid-cols-1"
          }`}
        >
          {/* Coluna Editorial Esquerda */}
          <div className={`space-y-4 ${coverUrl ? "lg:col-span-7" : ""}`}>
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="secondary"
                className="px-3 py-1 rounded-full text-xs font-semibold gap-2 inline-flex items-center"
              >
                <Clock className="size-3.5 text-primary" />
                <span>{countdown.label}</span>
              </Badge>
              <Badge variant="outline" className="px-3 py-1 rounded-full text-xs font-semibold">
                {travelScope === "international" ? "Viagem Internacional" : "Viagem Nacional"}
              </Badge>
              {nightsCount !== null && (
                <Badge variant="outline" className="px-3 py-1 rounded-full text-xs font-semibold">
                  {nightsCount} {nightsCount === 1 ? "noite" : "noites"}
                </Badge>
              )}
              {flightsCount > 0 && (
                <Badge variant="outline" className="px-3 py-1 rounded-full text-xs font-semibold gap-1 inline-flex items-center">
                  <Plane className="size-3 text-sky-600 dark:text-sky-400" />
                  <span>{flightsCount} {flightsCount === 1 ? "trecho aéreo" : "trechos aéreos"}</span>
                </Badge>
              )}
            </div>

            <div className="space-y-2">
              <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-foreground leading-tight break-words">
                {destination}
              </h1>
              {hotelName && (
                <p className="text-base sm:text-lg font-medium text-muted-foreground break-words">
                  {hotelName}
                </p>
              )}
              {roomDescription && (
                <p className="text-xs sm:text-sm text-muted-foreground break-words">
                  {roomDescription}
                </p>
              )}
            </div>

            {/* Ações Principais do Viajante (1 Primária + Secundárias Limpas) */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {primaryVoucherHref ? (
                <Button
                  asChild
                  className="h-11 min-h-11 px-5 rounded-xl text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <a href={primaryVoucherHref} target="_blank" rel="noopener noreferrer">
                    <Ticket className="size-4 shrink-0" />
                    <span>Abrir Voucher Oficial</span>
                  </a>
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={onOpenVouchersTab}
                  className="h-11 min-h-11 px-5 rounded-xl text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <QrCode className="size-4 shrink-0" />
                  <span>Acessar Voucher & QR</span>
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                onClick={onDownloadCalendar}
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Calendar className="size-4 text-primary shrink-0" />
                <span>Salvar na Agenda</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={onOpenSupport}
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <LifeBuoy className="size-4 text-warning-strong shrink-0" />
                <span>Plantão 24h</span>
              </Button>
            </div>
          </div>

          {/* Coluna Visual Direita (Foto Real da Viagem / Hotel — Zero Stock Fake) */}
          {coverUrl && (
            <div className="lg:col-span-5">
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                className="w-full aspect-video rounded-2xl overflow-hidden bg-muted block cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                aria-label={`Ampliar foto de ${destination}`}
              >
                <img
                  src={coverUrl}
                  alt={destination}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              </button>
            </div>
          )}
        </div>

        {/* Faixa de Resumo Imediato (4 KPIs sem Containeritis — 1 superfície dividida) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-border/60">
          <div className="p-4 rounded-xl bg-muted/40 space-y-1">
            <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
              <Calendar className="size-3.5 text-primary shrink-0" />
              <span>Período</span>
            </span>
            <p className="text-xs sm:text-sm font-bold text-foreground tabular-nums">
              {travelStartBr}
              {travelEndBr && travelEndBr !== "A definir" ? ` → ${travelEndBr}` : ""}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-muted/40 space-y-1">
            <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
              <Hotel className="size-3.5 text-rose-500 shrink-0" />
              <span>Hospedagem</span>
            </span>
            <p className="text-xs sm:text-sm font-bold text-foreground break-words">
              {primaryHotel?.mealPlan || primaryHotel?.name || "Conforme itinerário"}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-muted/40 space-y-1">
            <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
              <Users className="size-3.5 text-primary shrink-0" />
              <span>Viajantes</span>
            </span>
            <p className="text-xs sm:text-sm font-bold text-foreground break-words">
              {passengersCount} {passengersCount === 1 ? "passageiro" : "passageiros"} · {leadPassengerName}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-muted/40 space-y-1">
            <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
              <Plane className="size-3.5 text-sky-500 shrink-0" />
              <span>Localizador Aéreo</span>
            </span>
            {primaryPnr ? (
              <button
                type="button"
                onClick={() => copyText(primaryPnr, "Localizador aéreo")}
                className="text-xs sm:text-sm font-mono font-bold text-primary inline-flex items-center gap-2 cursor-pointer hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
              >
                <span>{primaryPnr}</span>
                <Copy className="size-3.5" />
              </button>
            ) : (
              <p className="text-xs sm:text-sm font-semibold text-muted-foreground">
                Em processamento
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Lightbox Simples da Foto de Capa */}
      {lightboxOpen && coverUrl && (
        <div
          className="fixed inset-0 z-50 bg-overlay flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Foto ampliada de ${destination}`}
        >
          <div className="relative max-w-4xl w-full rounded-2xl overflow-hidden bg-card border border-border">
            <Button
              type="button"
              variant="secondary"
              size="icon"
              onClick={() => setLightboxOpen(false)}
              className="absolute top-3 right-3 z-10 size-11 min-h-11 min-w-11 rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              aria-label="Fechar imagem"
            >
              <X className="size-5" />
            </Button>
            <img
              src={coverUrl}
              alt={destination}
              className="w-full max-h-screen-dvh object-contain bg-muted"
            />
          </div>
        </div>
      )}
    </header>
  );
}
