import { useState, useMemo } from "react";
import {
  Car,
  Compass,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Hotel,
  LayoutGrid,
  List,
  Luggage,
  MapPin,
  Plane,
  Sparkles,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { groupTravelersByFamilyOrRoom } from "@/lib/travel/traveler-family-scoping";
import { FlightRouteMap } from "@/components/tourism/shared/FlightRouteMap";
import { ProposalHotelMediaGallery } from "@/components/tourism/proposals/templates/blocks/UI";
import { PaxAnamnesisCard } from "@/components/turismo/pax-anamnesis-card";
import {
  SectionPolicyInfoButton,
  type SectionPolicyPayload,
} from "@/components/turismo/trip-policies-and-penalty-modal";
import type { PaxAnamnesisDTO } from "@/lib/travel/pax-anamnesis-and-accessibility";
import {
  normalizeEntityMediaList,
  resolveTransferDisplayTitle,
  resolveTransferKindBadge,
} from "@/lib/tourism/proposal-normalization";
import {
  formatPortalDateBr,
  toSafePortalHref,
  type NormalizedPortalFlight,
  type NormalizedPortalHotel,
  type NormalizedPortalTip,
} from "@/lib/tourism/traveler-portal-normalization";

export interface PortalDocumentCardItem {
  id: string;
  categoryLabel: string;
  title: string;
  code: string;
  fileName: string;
  fileUrl: string | null;
}

interface TravelerOverviewTabProps {
  trip: any;
  agencyName: string;
  destination: string;
  cancellationRulesText: string;
  totalTripCents: number;
  flightsData: {
    items: NormalizedPortalFlight[];
    outbound: NormalizedPortalFlight[];
    inbound: NormalizedPortalFlight[];
    other: NormalizedPortalFlight[];
    primaryPnr: string;
  };
  hotels: NormalizedPortalHotel[];
  passengers: any[];
  documentsList: PortalDocumentCardItem[];
  portalTips: NormalizedPortalTip[];
  leadAnamnesis: PaxAnamnesisDTO;
  onOpenPolicyModal: (payload: SectionPolicyPayload) => void;
  onRequestExtraService: (message: string) => void;
  onAskAboutItem?: (question: string) => void;
}

export function TravelerOverviewTab({
  trip,
  agencyName,
  destination,
  cancellationRulesText,
  totalTripCents,
  flightsData,
  hotels,
  passengers,
  documentsList,
  portalTips,
  leadAnamnesis,
  onOpenPolicyModal,
  onRequestExtraService,
  onAskAboutItem,
}: TravelerOverviewTabProps) {
  const hasFlights =
    flightsData.items.length > 0 &&
    flightsData.items.some((f) => f.flightNumber || f.pnr || f.departureTime);
  const hasHotels = hotels.length > 0;
  const transfers = Array.isArray(trip?.transfers) ? trip.transfers : [];
  const tours = Array.isArray(trip?.tours) ? trip.tours : [];
  const portalContent =
    trip?.portal_content && typeof trip.portal_content === "object"
      ? trip.portal_content
      : {};
  const welcomeNote: string | null = portalContent.welcome_note || null;
  const portalMedia = normalizeEntityMediaList({ media: portalContent.portal_media });

  const copyCode = (value: string, label: string) => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    toast.success(`${label} copiado.`);
  };

  const renderFlightSegment = (fl: NormalizedPortalFlight) => {
    const isOutbound = fl.direction === "ida";
    const isInbound = fl.direction === "volta";
    const dirBadgeClass = isOutbound
      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
      : isInbound
        ? "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30"
        : "bg-warning/15 text-warning-strong border-warning/30";

  return (
      <div
        key={fl.id}
        className="py-5 first:pt-2 last:pb-1 space-y-4"
      >
        {/* Linha 1: Direção, Cia Aérea, Número do Voo, Data e Localizador */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className={`text-xs font-bold ${dirBadgeClass}`}>
              {fl.directionLabel}
            </Badge>
            <span className="text-sm font-bold text-foreground">
              {fl.airline} {fl.flightNumber}
            </span>
            {fl.departureDateBr && (
              <span className="text-xs font-mono text-muted-foreground">
                · {fl.departureDateBr}
              </span>
            )}
          </div>

          {fl.pnr && (
            <button
              type="button"
              onClick={() => copyCode(fl.pnr, "Localizador")}
              className="h-11 min-h-11 px-3 rounded-xl bg-muted/60 hover:bg-muted text-xs font-mono font-bold text-primary inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span>LOC: {fl.pnr}</span>
              <Copy className="size-3.5" />
            </button>
          )}
        </div>

        {/* Linha 2: Cartão de Embarque Visual (Origem para Destino) */}
        <div className="p-4 rounded-xl bg-muted/40 grid grid-cols-1 sm:grid-cols-11 items-center gap-3">
          <div className="sm:col-span-4 space-y-1">
            <p className="text-xl sm:text-2xl font-bold tracking-tight text-foreground font-mono">
              {fl.originCode}
            </p>
            <p className="text-xs text-muted-foreground break-words">
              {fl.originLabel}
            </p>
            {fl.departureTime && (
              <p className="text-sm font-bold font-mono text-primary tabular-nums pt-1">
                {fl.departureTime}
              </p>
            )}
          </div>

          <div className="sm:col-span-3 flex flex-col items-center justify-center gap-1 py-1">
            <div className="w-full flex items-center gap-2 text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              <Plane className="size-4 text-primary shrink-0" />
              <span className="h-px flex-1 bg-border" />
            </div>
            {fl.duration && (
              <span className="text-2xs font-mono text-muted-foreground">
                {fl.duration}
              </span>
            )}
          </div>

          <div className="sm:col-span-4 sm:text-right space-y-1">
            <p className="text-xl sm:text-2xl font-bold tracking-tight text-foreground font-mono">
              {fl.destinationCode}
            </p>
            <p className="text-xs text-muted-foreground break-words">
              {fl.destinationLabel}
            </p>
            {fl.arrivalTime && (
              <p className="text-sm font-bold font-mono text-foreground tabular-nums pt-1">
                {fl.arrivalTime}
              </p>
            )}
          </div>
        </div>

        {/* Linha 3: Metadados de Bagagem, Classe, Assento, Terminal */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-2 font-medium text-foreground/90">
            <Luggage className="size-3.5 text-primary shrink-0" />
            <span>{fl.baggageSummary}</span>
          </span>

          <div className="flex flex-wrap items-center gap-2">
            {fl.cabinClass && (
              <Badge variant="secondary" className="text-2xs">
                {fl.cabinClass}
              </Badge>
            )}
            {fl.seat && (
              <Badge variant="outline" className="text-2xs font-mono">
                Assento {fl.seat}
              </Badge>
            )}
            {fl.terminal && (
              <Badge variant="outline" className="text-2xs font-mono">
                Terminal {fl.terminal}
              </Badge>
            )}
            {fl.gate && (
              <Badge variant="outline" className="text-2xs font-mono">
                Portão {fl.gate}
              </Badge>
            )}
          </div>
        </div>
      </div>
    );
  };

  const [paxViewMode, setPaxViewMode] = useState<"card" | "list">("card");
  const travelerGroups = useMemo(
    () => groupTravelersByFamilyOrRoom(passengers || [], trip?.rooms || []),
    [passengers, trip?.rooms],
  );

  return (
    <div className="space-y-8">
      {/* 1. PASSAGENS AÉREAS EM FORMATO BOARDING PASS + MAPA DE ROTA */}
      {hasFlights && (
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border/60">
            <div className="flex items-center gap-3">
              <div className="size-10 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                <Plane className="size-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-foreground">
                  Passagens Aéreas Confirmadas
                </h2>
                <p className="text-xs text-muted-foreground">
                  {flightsData.outbound.length > 0 && flightsData.inbound.length > 0
                    ? `Ida (${flightsData.outbound.length}) e Volta (${flightsData.inbound.length}) organizados por etapa`
                    : `${flightsData.items.length} trecho(s) aéreo(s) no seu bilhete`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {flightsData.primaryPnr && (
                <button
                  type="button"
                  onClick={() => copyCode(flightsData.primaryPnr, "Localizador aéreo")}
                  className="h-11 min-h-11 px-4 rounded-xl bg-muted/60 hover:bg-muted text-xs font-mono font-bold text-foreground inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span>Localizador: {flightsData.primaryPnr}</span>
                  <Copy className="size-3.5 text-muted-foreground" />
                </button>
              )}
              {onAskAboutItem && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    onAskAboutItem(
                      `Explique os horários, bagagem, check-in e regras ANAC 400 dos meus voos (${flightsData.primaryPnr || destination}).`,
                    )
                  }
                  className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Sparkles className="size-3.5 text-primary" />
                  <span>Perguntar à IA</span>
                </Button>
              )}
              <SectionPolicyInfoButton
                label="Tarifas e Políticas"
                onClick={() =>
                  onOpenPolicyModal({
                    category: "flight",
                    title: "Regras Tarifárias e Políticas Aéreas",
                    subtitle: `Trechos confirmados · ${destination}`,
                    summaryText:
                      trip?.tariff_rules?.air_policies ||
                      (trip?.flights || []).map((f: any) => f.fare_rules).filter(Boolean).join("\n\n") ||
                      trip?.tariff_rules?.cancellation_penalty ||
                      cancellationRulesText,
                    fullText: trip?.tariff_rules?.general_operator_policies || null,
                    baggageRules:
                      trip?.tariff_rules?.baggage_rules ||
                      flightsData.items.map((f) => f.baggageSummary).filter(Boolean).join(" · ") ||
                      null,
                    penaltyTiers: trip?.tariff_rules?.penalty_tiers || null,
                    totalPackageCents: totalTripCents,
                    departureDate: trip?.travel_start_date,
                    issuedAt: trip?.created_at,
                    cancellationDeadline: trip?.tariff_rules?.cancellation_deadline || null,
                    agencyPenaltyPct: trip?.tariff_rules?.agency_penalty_pct ?? 30,
                  })
                }
              />
            </div>
          </div>

          <div className="divide-y divide-border/60">
            {flightsData.items.map(renderFlightSegment)}
          </div>

          {flightsData.items.some(
            (f) => f.originCode !== "ORG" && f.destinationCode !== "DST",
          ) && (
            <div className="pt-2">
              <FlightRouteMap
                segments={flightsData.items.map((f) => ({
                  origin_iata: f.originCode,
                  destination_iata: f.destinationCode,
                  airline: f.airline,
                  flight_number: f.flightNumber,
                }))}
                heightClass="h-56 sm:h-64"
              />
            </div>
          )}
        </section>
      )}

      {/* 2. HOSPEDAGEM RESERVADA (VITRINE EDITORIAL SEM CONTAINERITIS) */}
      {hasHotels && (
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border/60">
            <div className="flex items-center gap-3">
              <div className="size-10 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Hotel className="size-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-foreground">
                  {hotels.length > 1
                    ? `Hospedagens Reservadas (${hotels.length})`
                    : "Hospedagem Reservada"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Check-in, regime alimentar, acomodação e localização
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onAskAboutItem && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    onAskAboutItem(
                      `Qual o endereço, horários de check-in/check-out, regime alimentar e política de cancelamento do hotel ${hotels[0]?.name || ""}?`,
                    )
                  }
                  className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Sparkles className="size-3.5 text-primary" />
                  <span>Perguntar à IA</span>
                </Button>
              )}
              <SectionPolicyInfoButton
                label="Políticas do Hotel"
              onClick={() => {
                const first = hotels[0];
                onOpenPolicyModal({
                  category: "hotel",
                  title: `Políticas de Hospedagem — ${first.name}`,
                  subtitle: first.address || first.city || destination,
                  summaryText:
                    first.raw?.cancellation_policy ||
                    trip?.tariff_rules?.hotel_policies ||
                    cancellationRulesText,
                  fullText:
                    [
                      first.raw?.description,
                      first.raw?.child_policy
                        ? `Política de Crianças: ${first.raw.child_policy}`
                        : null,
                      first.raw?.no_show_policy ? `No-Show: ${first.raw.no_show_policy}` : null,
                      first.raw?.general_policies,
                    ]
                      .filter(Boolean)
                      .join("\n\n") || null,
                  extraMeta: [
                    first.checkInTime ? { label: "Horário Check-in", value: first.checkInTime } : null,
                    first.checkOutTime ? { label: "Horário Check-out", value: first.checkOutTime } : null,
                    first.phone ? { label: "Telefone do Hotel", value: first.phone } : null,
                    first.mealPlan ? { label: "Regime", value: first.mealPlan } : null,
                  ].filter(Boolean) as Array<{ label: string; value: string }>,
                  penaltyTiers: trip?.tariff_rules?.penalty_tiers || null,
                  totalPackageCents: totalTripCents,
                  departureDate: trip?.travel_start_date,
                  issuedAt: trip?.created_at,
                  cancellationDeadline: trip?.tariff_rules?.cancellation_deadline || null,
                  agencyPenaltyPct: trip?.tariff_rules?.agency_penalty_pct ?? 30,
                });
              }}
            />
            </div>
          </div>

          <div className="divide-y divide-border/60">
            {hotels.map((h) => {
              const mapQuery = encodeURIComponent(
                [h.name, h.address, h.city || destination].filter(Boolean).join(", "),
              );

  return (
                <div key={h.id} className="py-5 first:pt-1 last:pb-1 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-bold text-foreground break-words">
                          {h.name}
                        </h3>
                        {h.city && (
                          <Badge variant="secondary" className="text-xs">
                            {h.city}
                          </Badge>
                        )}
                      </div>
                      {(h.address || h.city) && (
                        <p className="text-xs text-muted-foreground flex items-start gap-2 break-words">
                          <MapPin className="size-3.5 text-primary shrink-0 mt-1" />
                          <span>{h.address || h.city}</span>
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {h.confirmationId && (
                        <button
                          type="button"
                          onClick={() => copyCode(h.confirmationId, "Reserva do hotel")}
                          className="h-11 min-h-11 px-4 rounded-xl bg-muted/60 hover:bg-muted text-xs font-mono font-bold text-foreground inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <span>Reserva: {h.confirmationId}</span>
                          <Copy className="size-3.5 text-muted-foreground" />
                        </button>
                      )}
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2"
                      >
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${mapQuery}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink className="size-3.5 text-primary" />
                          <span>Ver no Mapa</span>
                        </a>
                      </Button>
                    </div>
                  </div>

                  {/* Faixa de Dados do Hotel (4 colunas limpas, zero nested borders) */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-muted/40">
                    <div className="space-y-1">
                      <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground block">
                        Check-in
                      </span>
                      <span className="text-sm font-bold text-foreground tabular-nums block">
                        {h.checkInBr}
                      </span>
                      {h.checkInTime && (
                        <span className="text-2xs text-muted-foreground block">
                          A partir de {h.checkInTime}
                        </span>
                      )}
                    </div>

                    <div className="space-y-1">
                      <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground block">
                        Check-out
                      </span>
                      <span className="text-sm font-bold text-foreground tabular-nums block">
                        {h.checkOutBr}
                      </span>
                      {h.checkOutTime && (
                        <span className="text-2xs text-muted-foreground block">
                          Até {h.checkOutTime}
                        </span>
                      )}
                    </div>

                    <div className="space-y-1">
                      <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground block">
                        Acomodação
                      </span>
                      <span className="text-xs sm:text-sm font-bold text-foreground break-words block">
                        {h.roomType || "Conforme reserva"}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground block">
                        Regime Alimentar
                      </span>
                      <span className="text-xs sm:text-sm font-bold text-foreground break-words block">
                        {h.mealPlan || "Conforme contrato"}
                      </span>
                    </div>
                  </div>

                  {(h.images.length > 0 || h.media.length > 0) && (
                    <ProposalHotelMediaGallery
                      images={h.images}
                      media={h.media}
                      title={h.name}
                      objectPosition={h.objectPosition}
                      scale={h.imageScale}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. VIAJANTES & GRUPOS FAMILIARES */}
      {Array.isArray(passengers) && passengers.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Users className="size-4" />
              </div>
              <h2 className="text-base font-bold text-foreground">
                Viajantes &amp; Grupos Familiares ({passengers.length})
              </h2>
            </div>
            <div className="inline-flex rounded-lg border border-border bg-muted/40 p-1" role="group" aria-label="Modo de visualização dos viajantes">
              <button
                type="button"
                onClick={() => setPaxViewMode("card")}
                aria-pressed={paxViewMode === "card"}
                className={`h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 rounded-md inline-flex items-center gap-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  paxViewMode === "card" ? "bg-background text-foreground" : "text-muted-foreground"
                }`}
              >
                <LayoutGrid className="size-4" aria-hidden="true" />
                <span>Cards</span>
              </button>
              <button
                type="button"
                onClick={() => setPaxViewMode("list")}
                aria-pressed={paxViewMode === "list"}
                className={`h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 rounded-md inline-flex items-center gap-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  paxViewMode === "list" ? "bg-background text-foreground" : "text-muted-foreground"
                }`}
              >
                <List className="size-4" aria-hidden="true" />
                <span>Lista</span>
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {travelerGroups.map((grp) => (
              <div key={grp.groupKey} className="space-y-2">
                <div className="flex items-center justify-between border-b border-border/60 pb-1">
                  <span className="text-xs font-bold uppercase tracking-wider text-primary">
                    {grp.title}
                  </span>
                  <span className="text-xs font-mono text-muted-foreground">
                    {grp.members.length} {grp.members.length === 1 ? "viajante" : "viajantes"}
                  </span>
                </div>

                {paxViewMode === "card" ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {grp.members.map((m, idx) => (
                      <div
                        key={m.id || `${grp.groupKey}-${idx}`}
                        className="p-4 rounded-xl bg-muted/40 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-foreground break-words">{m.name}</p>
                            <Badge variant={m.isLead ? "default" : "secondary"} className="text-2xs">
                              {m.roleLabel}
                            </Badge>
                          </div>
                          {m.document && (
                            <p className="text-xs font-mono text-muted-foreground">Doc: {m.document}</p>
                          )}
                          {m.birth_date && (
                            <p className="text-xs text-muted-foreground tabular-nums">
                              Nasc.: {formatPortalDateBr(m.birth_date)}
                            </p>
                          )}
                          {m.ticket_number && (
                            <p className="text-xs font-mono text-muted-foreground">Bilhete: {m.ticket_number}</p>
                          )}
                          {m.guardianName && (
                            <p className="text-xs text-muted-foreground">Resp.: {m.guardianName}</p>
                          )}
                        </div>
                        {m.seat && (
                          <Badge variant="outline" className="text-2xs font-mono shrink-0">
                            Assento {m.seat}
                          </Badge>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="divide-y divide-border/60 rounded-xl border border-border/60 overflow-hidden">
                    {grp.members.map((m, idx) => (
                      <div key={m.id || `${grp.groupKey}-l-${idx}`} className="px-4 py-3 bg-muted/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={m.isLead ? "default" : "secondary"} className="text-2xs">
                            {m.roleLabel}
                          </Badge>
                          <span className="font-bold text-foreground">{m.name}</span>
                          {m.guardianName && <span className="text-muted-foreground">· Resp.: {m.guardianName}</span>}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 font-mono text-muted-foreground">
                          {m.document && <span>Doc: {m.document}</span>}
                          {m.birth_date && <span>Nasc.: {formatPortalDateBr(m.birth_date)}</span>}
                          {m.ticket_number && <span>ETK: {m.ticket_number}</span>}
                          {m.seat && <span>Assento {m.seat}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. TRASLADOS E PASSEIOS CONFIRMADOS */}
      {(transfers.length > 0 || tours.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {transfers.length > 0 && (
            <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/60">
                <div className="flex items-center gap-3">
                  <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <Car className="size-4" />
                  </div>
                  <h2 className="text-base font-bold text-foreground">
                    Traslados ({transfers.length})
                  </h2>
                </div>
                <SectionPolicyInfoButton
                  label="Regras"
                  onClick={() => {
                    const firstTr = transfers[0] || {};
                    onOpenPolicyModal({
                      category: "transfer",
                      title: "Políticas e Regras de Traslados",
                      subtitle: firstTr.supplier || "Receptivo Local",
                      summaryText:
                        trip?.tariff_rules?.transfer_tour_policies ||
                        firstTr.observations ||
                        cancellationRulesText,
                      fullText:
                        transfers
                          .map((t: any) => t.description || t.notes)
                          .filter(Boolean)
                          .join("\n\n") || null,
                      baggageRules: firstTr.baggage_rules || null,
                      included: firstTr.included || null,
                      notIncluded: firstTr.not_included || null,
                      whatToBring: firstTr.what_to_bring || null,
                      extraMeta: [
                        firstTr.emergency_phone
                          ? { label: "Plantão Receptivo", value: firstTr.emergency_phone }
                          : null,
                        firstTr.address ? { label: "Endereço Base", value: firstTr.address } : null,
                      ].filter(Boolean) as Array<{ label: string; value: string }>,
                      penaltyTiers: trip?.tariff_rules?.penalty_tiers || null,
                      totalPackageCents: totalTripCents,
                      departureDate: trip?.travel_start_date,
                      issuedAt: trip?.created_at,
                      agencyPenaltyPct: trip?.tariff_rules?.agency_penalty_pct ?? 30,
                    });
                  }}
                />
              </div>

              <div className="space-y-3">
                {transfers.map((tr: any, tIdx: number) => (
                  <div key={tr.id || tIdx} className="p-4 rounded-xl bg-muted/40 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-foreground break-words">
                        {resolveTransferDisplayTitle(tr, tIdx)}
                      </span>
                      <Badge variant="secondary" className="text-2xs shrink-0">
                        {resolveTransferKindBadge(tr.kind || tr.type)}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground">
                      {[
                        tr.vehicle || tr.vehicle_type,
                        tr.date ? formatPortalDateBr(tr.date) : null,
                        tr.pickup_time,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "Receptivo agendado"}
                    </p>
                    {tr.notes && <p className="text-muted-foreground break-words">{tr.notes}</p>}
                  </div>
                ))}
              </div>
            </section>
          )}

          {tours.length > 0 && (
            <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/60">
                <div className="flex items-center gap-3">
                  <div className="size-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Compass className="size-4" />
                  </div>
                  <h2 className="text-base font-bold text-foreground">
                    Passeios & Experiências ({tours.length})
                  </h2>
                </div>
                <SectionPolicyInfoButton
                  label="Detalhes"
                  onClick={() => {
                    const firstTour = tours[0] || {};
                    onOpenPolicyModal({
                      category: "tour",
                      title: "Detalhes e Políticas dos Passeios",
                      subtitle: `${tours.length} passeio(s) vinculados`,
                      summaryText:
                        trip?.tariff_rules?.transfer_tour_policies ||
                        firstTour.observations ||
                        cancellationRulesText,
                      fullText:
                        tours
                          .map((t: any) =>
                            [
                              t.title,
                              t.description,
                              Array.isArray(t.options) && t.options.length > 0
                                ? `Opções: ${t.options.join(" | ")}`
                                : null,
                              t.observations,
                            ]
                              .filter(Boolean)
                              .join("\n"),
                          )
                          .join("\n\n") || null,
                      included: firstTour.included || null,
                      notIncluded: firstTour.not_included || null,
                      whatToBring: firstTour.what_to_bring || null,
                      penaltyTiers: trip?.tariff_rules?.penalty_tiers || null,
                      totalPackageCents: totalTripCents,
                      departureDate: trip?.travel_start_date,
                      issuedAt: trip?.created_at,
                      agencyPenaltyPct: trip?.tariff_rules?.agency_penalty_pct ?? 30,
                    });
                  }}
                />
              </div>

              <div className="space-y-3">
                {tours.map((tu: any, tuIdx: number) => {
                  const tuImages =
                    Array.isArray(tu.images) && tu.images.length > 0
                      ? tu.images.filter(Boolean)
                      : tu.image_url
                        ? [tu.image_url]
                        : [];

  return (
                    <div key={tu.id || tuIdx} className="p-4 rounded-xl bg-muted/40 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-foreground break-words">
                          {tu.title || tu.name || `Passeio ${tuIdx + 1}`}
                        </span>
                        <Badge variant="outline" className="text-2xs shrink-0">
                          {tu.included === false ? "Opcional" : "Incluso"}
                        </Badge>
                      </div>
                      {(tu.date || tu.duration) && (
                        <p className="text-muted-foreground">
                          {[tu.date ? formatPortalDateBr(tu.date) : null, tu.duration]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                      {tu.description && tu.description !== tu.title && (
                        <p className="text-muted-foreground whitespace-pre-line break-words">
                          {tu.description}
                        </p>
                      )}
                      {(tuImages.length > 0 || (Array.isArray(tu.media) && tu.media.length > 0)) && (
                        <ProposalHotelMediaGallery
                          images={tuImages}
                          media={tu.media}
                          title={tu.title}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* 5. ORIENTAÇÕES, MÍDIA & DICAS DA AGÊNCIA */}
      {(welcomeNote || portalMedia.length > 0 || portalTips.length > 0) && (
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-3 pb-3 border-b border-border/60">
            <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Sparkles className="size-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">
                Orientações da {agencyName}
              </h2>
              <p className="text-xs text-muted-foreground">
                Dicas exclusivas e materiais selecionados para sua viagem
              </p>
            </div>
          </div>

          {welcomeNote && (
            <p className="text-sm text-foreground/90 whitespace-pre-line break-words leading-relaxed">
              {welcomeNote}
            </p>
          )}

          {portalMedia.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {portalMedia.map((m, mIdx) => (
                <figure key={m.id || mIdx} className="rounded-xl overflow-hidden bg-muted/40">
                  {m.type === "video" ? (
                    <video
                      src={m.url}
                      controls
                      preload="metadata"
                      className="w-full aspect-video object-cover bg-muted"
                    />
                  ) : (
                    <div className="aspect-video w-full overflow-hidden">
                      <img
                        src={m.url}
                        alt={m.caption || `${destination} — Mídia ${mIdx + 1}`}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    </div>
                  )}
                  {m.caption && (
                    <figcaption className="px-3 py-2 text-xs text-muted-foreground break-words">
                      {m.caption}
                    </figcaption>
                  )}
                </figure>
              ))}
            </div>
          )}

          {portalTips.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {portalTips.map((tip) => (
                <div key={tip.id} className="p-4 rounded-xl bg-muted/40 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-foreground">{tip.title}</span>
                    {tip.category && (
                      <Badge variant="outline" className="text-2xs uppercase">
                        {tip.category}
                      </Badge>
                    )}
                  </div>
                  <p className="text-muted-foreground whitespace-pre-line break-words leading-relaxed">
                    {tip.description}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 6. DOCUMENTOS E VOUCHERS OFICIAIS */}
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-border/60">
          <div className="flex items-center gap-3">
            <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <FileText className="size-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">
                Documentos e Vouchers
              </h2>
              <p className="text-xs text-muted-foreground">
                Contratos, bilhetes, confirmações e arquivos liberados pela agência
              </p>
            </div>
          </div>
          {documentsList.length > 0 && (
            <Badge variant="secondary" className="text-xs font-mono">
              {documentsList.length} arquivo(s)
            </Badge>
          )}
        </div>

        {documentsList.length === 0 ? (
          <div className="p-6 rounded-xl bg-muted/30 text-center space-y-1 text-xs">
            <p className="font-semibold text-foreground">
              Nenhum documento publicado até o momento
            </p>
            <p className="text-muted-foreground">
              Assim que o contrato, voucher oficial ou confirmação da operadora for emitido, ele aparecerá aqui.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {documentsList.map((docItem) => {
              const safeDocHref = toSafePortalHref(docItem.fileUrl);

  return (
                <div
                  key={docItem.id}
                  className="p-4 rounded-xl bg-muted/40 flex flex-col justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <span className="text-2xs text-muted-foreground font-semibold uppercase tracking-wider block">
                      {docItem.categoryLabel}
                    </span>
                    <p className="text-sm font-bold text-foreground break-words">
                      {docItem.title}
                    </p>
                  </div>
                  {safeDocHref ? (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-11 min-h-11 w-full rounded-xl text-xs font-semibold gap-2 cursor-pointer"
                    >
                      <a href={safeDocHref} target="_blank" rel="noopener noreferrer">
                        <Download className="size-4" />
                        <span>Abrir Documento</span>
                      </a>
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground italic">
                      Aguardando emissão
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 7. ACESSIBILIDADE & ANAMNESE */}
      <PaxAnamnesisCard anamnesis={leadAnamnesis} />

      {/* 8. SERVIÇOS COMPLEMENTARES */}
      <section className="rounded-2xl border border-dashed border-border bg-muted/20 p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="space-y-1">
          <p className="text-sm font-bold text-foreground">
            Deseja complementar sua viagem?
          </p>
          <p className="text-xs text-muted-foreground">
            Solicite cotações extras direto com o consultor da {agencyName}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!hasHotels && (
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                onRequestExtraService(
                  `Olá! Gostaria de cotar opções de hotel para minha viagem a ${destination}.`,
                )
              }
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Hotel className="size-4 text-rose-500" />
              <span>Adicionar Hotel</span>
            </Button>
          )}
          {!hasFlights && (
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                onRequestExtraService(
                  `Olá! Gostaria de cotar passagens aéreas para minha viagem a ${destination}.`,
                )
              }
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Plane className="size-4 text-sky-500" />
              <span>Adicionar Voo</span>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              onRequestExtraService(
                `Olá! Gostaria de cotar aluguel de carro ou transfer para minha viagem a ${destination}.`,
              )
            }
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Luggage className="size-4 text-warning-strong" />
            <span>Alugar Carro / Transfer</span>
          </Button>
        </div>
      </section>
    </div>
  );
}
