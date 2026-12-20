import { useState } from "react";
import {
  Plane,
  ChevronDown,
  ChevronUp,
  Clock,
  Briefcase,
  Luggage,
  ShoppingBag,
  MapPin,
  ArrowRight,
  CheckCircle2,
  Info,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { FlightRouteMap } from "@/components/tourism/shared/FlightRouteMap";
import {
  CURATED_AIRPORT_COORDINATES,
} from "@/lib/tourism/flight-route-geometry";
import {
  computeLayoverDurationText,
  resolveConnectionLayoverText,
  resolveFlightStopsCount,
  syncFlightConnectionDetails,
  type FlightConnectionDetail,
} from "@/lib/tourism/flight-connections";

export interface FlightLegItem {
  from_iata: string;
  from_city?: string;
  from_airport_name?: string;
  departure_date?: string;
  departure_time: string;
  to_iata: string;
  to_city?: string;
  to_airport_name?: string;
  arrival_date?: string;
  arrival_time: string;
  duration_text?: string;
  airline?: string;
  operating_airline?: string;
  flight_number?: string;
  cabin_class?: string;
  aircraft?: string;
  terminal_from?: string;
  terminal_to?: string;
  baggage_rules?: string;
  layover_duration_after?: string;
  layover_notes?: string;
}

export interface BaggageAllowanceConfig {
  personal_item_count?: number;
  carry_on_count?: number;
  carry_on_weight_kg?: number;
  checked_bag_count?: number;
  checked_bag_weight_kg?: number;
  notes?: string;
}

export interface FlightDirectionSegment {
  direction: "ida" | "volta" | "trecho";
  label?: string;
  date_text?: string;
  airline?: string;
  flight_number?: string;
  cabin_class?: string;
  departure_iata: string;
  departure_city?: string;
  departure_airport?: string;
  departure_time?: string;
  arrival_iata: string;
  arrival_city?: string;
  arrival_airport?: string;
  arrival_time?: string;
  total_duration?: string;
  stops_count?: number;
  connection_wait?: string;
  layover_duration?: string;
  connection_airports?: string[];
  connection_details?: FlightConnectionDetail[];
  legs?: FlightLegItem[];
  baggage?: BaggageAllowanceConfig;
}

function resolveAirportMeta(iata: string, fallbackCity?: string, fallbackName?: string) {
  const code = (iata || "").trim().toUpperCase();
  const known = CURATED_AIRPORT_COORDINATES[code];
  return {
    code: code || "AER",
    city: fallbackCity || known?.city || code,
    name: fallbackName || known?.name || `Aeroporto (${code})`,
  };
}

function formatFlightDuration(dur?: string): string {
  if (!dur) return "Duração prevista";
  const trimmed = dur.trim();
  if (/^\d+$/.test(trimmed)) return `${trimmed}h`;
  return trimmed;
}

function buildSynthesizedLegs(segment: FlightDirectionSegment): FlightLegItem[] {
  if (Array.isArray(segment.legs) && segment.legs.length > 0) {
    return segment.legs.map((leg, idx) => {
      const nextLeg = segment.legs![idx + 1];
      const isLast = idx === segment.legs!.length - 1;
      const resolvedWait =
        leg.layover_duration_after ||
        resolveConnectionLayoverText(idx, segment) ||
        (nextLeg ? computeLayoverDurationText(leg.arrival_time, nextLeg.departure_time) : undefined);
      return {
        ...leg,
        layover_duration_after:
          !isLast && resolvedWait
            ? (resolvedWait.toLowerCase().includes("conex") ? resolvedWait : `Conexão de ${resolvedWait} em`)
            : leg.layover_duration_after,
      };
    });
  }

  const conns = (segment.connection_airports || [])
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
  const resolvedStops = resolveFlightStopsCount(segment);
  const fallbackWait = (segment.connection_wait || segment.layover_duration || "").trim();

  if (conns.length === 0) {
    const fallbackDurationText =
      segment.total_duration ||
      (resolvedStops > 0
        ? fallbackWait
          ? `${resolvedStops} ${resolvedStops === 1 ? "conexão" : "conexões"} · Espera ${fallbackWait}`
          : `${resolvedStops} ${resolvedStops === 1 ? "conexão" : "conexões"}`
        : "Voo direto");
    return [
      {
        from_iata: segment.departure_iata,
        from_city: segment.departure_city,
        from_airport_name: segment.departure_airport,
        departure_time: segment.departure_time || "08:00",
        to_iata: segment.arrival_iata,
        to_city: segment.arrival_city,
        to_airport_name: segment.arrival_airport,
        arrival_time: segment.arrival_time || "11:15",
        duration_text: fallbackDurationText,
        airline: segment.airline,
        flight_number: segment.flight_number,
        cabin_class: segment.cabin_class || "Econômica",
      },
    ];
  }

  // Constrói trechos intermediários quando há conexões informadas (ex: XAP -> GRU -> BPS)
  const stopsChain = [
    segment.departure_iata.toUpperCase(),
    ...conns,
    segment.arrival_iata.toUpperCase(),
  ];

  const generated: FlightLegItem[] = [];
  for (let i = 0; i < stopsChain.length - 1; i++) {
    const fromCode = stopsChain[i];
    const toCode = stopsChain[i + 1];
    const isFirst = i === 0;
    const isLast = i === stopsChain.length - 2;
    const waitForStop = !isLast ? resolveConnectionLayoverText(i, segment) : undefined;
    const detailCity = !isLast ? segment.connection_details?.[i]?.city : undefined;
    const detailNotes = !isLast ? segment.connection_details?.[i]?.notes : undefined;

    generated.push({
      from_iata: fromCode,
      from_city: isFirst ? segment.departure_city : segment.connection_details?.[i - 1]?.city,
      departure_time: isFirst ? segment.departure_time || "09:50" : "Conexão",
      to_iata: toCode,
      to_city: isLast ? segment.arrival_city : detailCity,
      arrival_time: isLast ? segment.arrival_time || "14:15" : "Escala",
      duration_text: `${i + 1}º trecho de ${stopsChain.length - 1}`,
      airline: segment.airline,
      flight_number: segment.flight_number,
      cabin_class: segment.cabin_class || "Econômica",
      layover_duration_after: !isLast
        ? waitForStop
          ? `Conexão de ${waitForStop} em`
          : "Conexão programada em"
        : undefined,
      layover_notes: detailNotes,
    });
  }

  return generated;
}

export interface TravelFlightItineraryCardProps {
  flightDetails: any;
  originCity?: string;
  destinationCity?: string;
  departureDateText?: string;
  returnDateText?: string;
  showRouteMap?: boolean;
  routeMapTone?: "light" | "dark";
  routeMapAccentColor?: string;
}

export function TravelFlightItineraryCard({
  flightDetails,
  originCity,
  destinationCity,
  departureDateText,
  returnDateText,
  showRouteMap = true,
  routeMapTone = "light",
  routeMapAccentColor,
}: TravelFlightItineraryCardProps) {
  const [expandedSegments, setExpandedSegments] = useState<Record<number, boolean>>({});

  if (!flightDetails) return null;

  // Normaliza segmentos de Ida e Volta a partir de flightDetails
  const segments: FlightDirectionSegment[] = [];

  if (Array.isArray(flightDetails.segments) && flightDetails.segments.length > 0) {
    segments.push(...flightDetails.segments);
  } else {
    const depIata =
      flightDetails.departure_iata ||
      flightDetails.combo_flight_from_iata ||
      "XAP";
    const arrIata =
      flightDetails.arrival_iata ||
      flightDetails.combo_flight_to_iata ||
      "DEST";
    const explicitConnectionsCount = Math.max(
      typeof flightDetails.connections === "number" ? flightDetails.connections : 0,
      Number(flightDetails.stops_count ?? flightDetails.connections_count ?? 0) || 0,
    );
    const cityIatas =
      typeof flightDetails.connection_city === "string"
        ? Array.from(flightDetails.connection_city.matchAll(/\b([A-Z]{3})\b/g), (m: RegExpMatchArray) => m[1])
        : [];
    const rawConns: string[] = Array.from(
      new Set(
        [
          ...(Array.isArray(flightDetails.connection_airports) ? flightDetails.connection_airports : []),
          ...(typeof flightDetails.connections === "string"
            ? flightDetails.connections.split(/[,;/]+/)
            : Array.isArray(flightDetails.connections)
              ? flightDetails.connections
              : []),
          ...cityIatas,
        ]
          .map((s: any) => String(s || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, ""))
          .filter((s: string) => s.length === 3 && s !== depIata && s !== arrIata),
      ),
    );
    const waitText =
      typeof (flightDetails.connection_wait || flightDetails.layover_duration) === "string"
        ? String(flightDetails.connection_wait || flightDetails.layover_duration).trim() || undefined
        : undefined;
    const legacyDetails =
      rawConns.length > 0
        ? syncFlightConnectionDetails(
            rawConns,
            Array.isArray(flightDetails.connection_details)
              ? flightDetails.connection_details
              : rawConns.length === 1 && flightDetails.connection_city
                ? [{ iata: rawConns[0], city: String(flightDetails.connection_city).trim(), layover_duration: waitText }]
                : undefined,
            waitText,
          )
        : undefined;
    const resolvedLegacyStops = Math.max(explicitConnectionsCount, rawConns.length);

    const defaultBaggage: BaggageAllowanceConfig = {
      personal_item_count: flightDetails.baggage?.personal_item_count ?? 1,
      carry_on_count: flightDetails.baggage?.carry_on_count ?? 1,
      carry_on_weight_kg: flightDetails.baggage?.carry_on_weight_kg ?? 10,
      checked_bag_count:
        flightDetails.baggage?.checked_bag_count ??
        (flightDetails.checked_baggage_included ? 1 : 0),
      checked_bag_weight_kg: flightDetails.baggage?.checked_bag_weight_kg ?? 23,
    };

    // Segmento 1: IDA
    segments.push({
      direction: "ida",
      label: "Voo de Ida",
      date_text: flightDetails.outbound_date_text || departureDateText || "Embarque de Ida",
      airline: flightDetails.airline || flightDetails.combo_airline || "Cia Aérea Regular",
      flight_number: flightDetails.flight_number || flightDetails.outbound_flight_number || "",
      cabin_class: flightDetails.cabin_class || "Classe Econômica",
      departure_iata: depIata,
      departure_city: originCity,
      departure_time: flightDetails.departure_time || "09:50",
      arrival_iata: arrIata,
      arrival_city: destinationCity,
      arrival_time: flightDetails.arrival_time || "14:15",
      total_duration: flightDetails.duration_text || undefined,
      stops_count: resolvedLegacyStops,
      connection_wait: waitText,
      layover_duration: waitText,
      connection_airports: rawConns,
      connection_details: legacyDetails,
      legs: Array.isArray(flightDetails.outbound_legs) ? flightDetails.outbound_legs : undefined,
      baggage: defaultBaggage,
    });

    // Segmento 2: VOLTA (se houver horário de volta, data de retorno ou round_trip !== false)
    if (
      flightDetails.include_return !== false &&
      (returnDateText ||
        flightDetails.return_departure_time ||
        flightDetails.return_arrival_time ||
        flightDetails.inbound_legs?.length)
    ) {
      const reversedConns = [...rawConns].reverse();
      segments.push({
        direction: "volta",
        label: "Voo de Volta",
        date_text: flightDetails.inbound_date_text || returnDateText || "Embarque de Retorno",
        airline:
          flightDetails.return_airline ||
          flightDetails.airline ||
          flightDetails.combo_airline ||
          "Cia Aérea Regular",
        flight_number: flightDetails.return_flight_number || "",
        cabin_class: flightDetails.cabin_class || "Classe Econômica",
        departure_iata: arrIata,
        departure_city: destinationCity,
        departure_time: flightDetails.return_departure_time || "15:30",
        arrival_iata: depIata,
        arrival_city: originCity,
        arrival_time: flightDetails.return_arrival_time || "20:10",
        total_duration: flightDetails.return_duration_text || flightDetails.duration_text || undefined,
        stops_count: resolvedLegacyStops,
        connection_wait: waitText,
        layover_duration: waitText,
        connection_airports: reversedConns,
        connection_details: legacyDetails ? [...legacyDetails].reverse() : undefined,
        legs: Array.isArray(flightDetails.inbound_legs) ? flightDetails.inbound_legs : undefined,
        baggage: defaultBaggage,
      });
    }
  }

  const primarySeg = segments[0];
  const allRouteAirports = primarySeg
    ? [
        primarySeg.departure_iata.toUpperCase(),
        ...(primarySeg.connection_airports || []).map((c) => c.toUpperCase()),
        primarySeg.arrival_iata.toUpperCase(),
      ]
    : [];

  const baggage = primarySeg?.baggage || {
    personal_item_count: 1,
    carry_on_count: 1,
    carry_on_weight_kg: 10,
    checked_bag_count: 0,
    checked_bag_weight_kg: 23,
  };

  const toggleSegment = (index: number) => {
    setExpandedSegments((prev) => ({
      ...prev,
      [index]: !prev[index],
    }));
  };

  return (
    <div className="rounded-lg border border-border/70 bg-card overflow-hidden space-y-0">
      {/* Cabeçalho Geral do Bloco Aéreo */}
      <div className="p-4 sm:p-5 bg-muted/30 border-b border-border/50 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Plane className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm sm:text-base font-bold text-foreground">
                Malha Aérea & Conexões do Pacote
              </h4>
              <Badge variant="secondary" className="text-xs font-semibold">
                Ida e Volta
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Horários oficiais previstos, escalas detalhadas e franquia de bagagem
            </p>
          </div>
        </div>

        {flightDetails.price_text && (
          <div className="px-3 py-2 rounded-lg bg-primary/10 text-primary text-xs font-bold">
            {flightDetails.price_text}
          </div>
        )}
      </div>

      {/* Mapa Visual Geodésico Interativo da Rota (Aeroportos e Conexões) */}
      {showRouteMap && segments.length > 0 && (
        <div className="p-4 border-b border-border/40 bg-muted/10">
          <FlightRouteMap
            segments={segments}
            tone={routeMapTone}
            accentColor={routeMapAccentColor}
          />
        </div>
      )}

      {/* Trilha Linear Rápida da Rota */}
      {allRouteAirports.length >= 2 && (
        <div className="px-4 py-3 bg-muted/15 border-b border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <MapPin className="size-4 text-primary shrink-0" />
            <span>Rota Aérea Mapeada:</span>
          </div>
          <div className="flex items-center flex-wrap gap-2">
            {allRouteAirports.map((code, idx) => {
              const meta = resolveAirportMeta(code);
              const isLast = idx === allRouteAirports.length - 1;
              const isConnection = idx > 0 && !isLast;
              return (
                <div key={`${code}-${idx}`} className="flex items-center gap-2">
                  <div
                    className={`px-2 py-1 rounded-lg border text-xs font-bold flex items-center gap-2 ${
                      isConnection
                        ? "bg-warning/10 border-warning/30 text-warning-strong "
                        : "bg-card border-border/60 text-foreground"
                    }`}
                  >
                    <span className="font-mono">{meta.code}</span>
                    <span className="font-normal text-muted-foreground hidden sm:inline">
                      ({meta.city})
                    </span>
                  </div>
                  {!isLast && <ArrowRight className="size-3.5 text-muted-foreground shrink-0" />}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Lista de Trechos (Ida / Volta) com Acordeão Estilo Google Flights */}
      <div className="divide-y divide-border/50">
        {segments.map((seg, segIdx) => {
          const isExpanded = Boolean(expandedSegments[segIdx]);
          const legs = buildSynthesizedLegs(seg);
          const stopsCount = resolveFlightStopsCount({ ...seg, legs });
          const segmentWaitSummary = resolveConnectionLayoverText(0, seg);
          const depMeta = resolveAirportMeta(
            seg.departure_iata,
            seg.departure_city,
            seg.departure_airport
          );
          const arrMeta = resolveAirportMeta(
            seg.arrival_iata,
            seg.arrival_city,
            seg.arrival_airport
          );

          return (
            <div key={segIdx} className="p-4 sm:p-5 space-y-4">
              {/* Linha Principal Compacta (Ida ou Volta) */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={seg.direction === "ida" ? "default" : "secondary"}
                      className="text-xs font-bold uppercase tracking-wider"
                    >
                      {seg.label || (seg.direction === "ida" ? "Ida" : "Volta")}
                    </Badge>
                    {seg.date_text && (
                      <span className="text-xs font-semibold text-muted-foreground">
                        {seg.date_text}
                      </span>
                    )}
                    {seg.airline && (
                      <span className="text-xs font-bold text-foreground">
                        • {seg.airline}
                        {seg.flight_number ? ` (${seg.flight_number})` : ""}
                      </span>
                    )}
                  </div>
                </div>

                {/* Botão Tátil "Detalhes do voo" */}
                <button
                  type="button"
                  onClick={() => toggleSegment(segIdx)}
                  className="h-11 min-h-11 px-3 rounded-lg border border-border/60 bg-muted/30 hover:bg-muted text-xs font-bold text-primary flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary self-start sm:self-auto"
                >
                  <span>
                    {isExpanded
                      ? "Ocultar detalhes"
                      : stopsCount > 0
                        ? `Ver ${legs.length > 1 ? `${legs.length} voos` : "conexões"} (${stopsCount} ${stopsCount === 1 ? "parada" : "paradas"})`
                        : "Detalhes do voo"}
                  </span>
                  {isExpanded ? (
                    <ChevronUp className="size-4" />
                  ) : (
                    <ChevronDown className="size-4" />
                  )}
                </button>
              </div>

              {/* Barra Visual de Horários: 09:50 XAP ----(1 parada / 4h 25m)----> 14:15 BPS */}
              <div className="flex items-center justify-between gap-2 sm:gap-4 p-3 sm:p-4 rounded-lg bg-muted/20 border border-border/40">
                {/* Partida */}
                <div className="w-20 sm:w-28 shrink-0 text-left">
                  <p className="text-base sm:text-xl font-black tracking-tight text-foreground font-mono">
                    {seg.departure_time || "09:50"}
                  </p>
                  <p className="text-xs font-bold text-foreground font-mono">{depMeta.code}</p>
                  <p className="text-xs text-muted-foreground break-words">{depMeta.city}</p>
                </div>

                {/* Linha Central com Indicador de Paradas e Duração */}
                <div className="flex-1 min-w-0 flex flex-col items-center justify-center px-1 sm:px-2">
                  <span className="text-xs font-medium text-muted-foreground mb-1 text-center">
                    {formatFlightDuration(seg.total_duration)}
                  </span>
                  <div className="w-full flex items-center gap-1">
                    <span className="size-2 rounded-full bg-primary shrink-0" />
                    <div className="h-0.5 flex-1 bg-border relative flex items-center justify-evenly">
                      {stopsCount > 0 &&
                        Array.from({ length: stopsCount }).map((_, stopIdx) => (
                          <span
                            key={stopIdx}
                            className="size-2.5 rounded-full bg-warning ring-2 ring-background"
                            title="Parada / Conexão"
                          />
                        ))}
                    </div>
                    <Plane className="size-3.5 text-primary shrink-0" />
                  </div>
                  <span
                    className={`text-xs font-bold mt-1 text-center ${
                      stopsCount === 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-warning-strong "
                    }`}
                  >
                    {stopsCount === 0
                      ? "Voo direto"
                      : `${stopsCount} ${stopsCount === 1 ? "parada" : "paradas"}${
                          seg.connection_airports?.length
                            ? ` (${seg.connection_airports
                                .map((code, cIdx) => {
                                  const w = resolveConnectionLayoverText(cIdx, seg);
                                  return w ? `${code} · ${w}` : code;
                                })
                                .join(", ")})`
                            : segmentWaitSummary
                              ? ` (${segmentWaitSummary})`
                              : ""
                        }`}
                  </span>
                </div>

                {/* Chegada */}
                <div className="w-20 sm:w-28 shrink-0 text-right">
                  <p className="text-base sm:text-xl font-black tracking-tight text-foreground font-mono">
                    {seg.arrival_time || "14:15"}
                  </p>
                  <p className="text-xs font-bold text-foreground font-mono">{arrMeta.code}</p>
                  <p className="text-xs text-muted-foreground break-words">{arrMeta.city}</p>
                </div>
              </div>

              {/* Acordeão Expansível de Escalas e Conexões (Estilo Google Flights) */}
              {isExpanded && (
                <div className="pl-2 sm:pl-4 pt-2 space-y-3 animate-in fade-in duration-150">
                  {legs.map((leg, legIdx) => {
                    const fromInfo = resolveAirportMeta(
                      leg.from_iata,
                      leg.from_city,
                      leg.from_airport_name
                    );
                    const toInfo = resolveAirportMeta(
                      leg.to_iata,
                      leg.to_city,
                      leg.to_airport_name
                    );
                    const hasLayoverAfter = legIdx < legs.length - 1;

                    return (
                      <div key={legIdx} className="space-y-3">
                        <div className="relative pl-6 border-l-2 border-primary/40 space-y-3 py-1">
                          {legs.length > 1 && (
                            <div className="text-2xs font-mono font-bold uppercase tracking-wider text-primary">
                              Voo {legIdx + 1} de {legs.length}
                            </div>
                          )}
                          {/* Nó de Partida do Trecho */}
                          <div className="relative">
                            <span className="absolute -left-8 top-1 size-3.5 rounded-full border-2 border-primary bg-background" />
                            <div className="flex flex-wrap items-baseline gap-2">
                              <span className="text-xs font-bold font-mono text-foreground">
                                {leg.departure_time}
                              </span>
                              {leg.departure_date && (
                                <span className="text-2xs font-mono text-muted-foreground">
                                  {leg.departure_date.slice(0, 10).split("-").reverse().slice(0, 2).join("/")}
                                </span>
                              )}
                              <span className="text-xs sm:text-sm font-bold text-foreground">
                                {fromInfo.name} ({fromInfo.code})
                              </span>
                              {leg.terminal_from && (
                                <span className="text-2xs font-medium text-muted-foreground">
                                  Terminal {leg.terminal_from}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Metadados do Voo no Trecho */}
                          <div className="py-2 px-3 rounded-lg bg-muted/30 border border-border/40 inline-flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                            {leg.duration_text && (
                              <span className="inline-flex items-center gap-1 font-medium">
                                <Clock className="size-3.5 text-primary" />
                                {/trecho|conex/i.test(leg.duration_text)
                                  ? leg.duration_text
                                  : `Tempo de viagem: ${leg.duration_text}`}
                              </span>
                            )}
                            {leg.airline && <span>• {leg.airline}</span>}
                            {leg.operating_airline && leg.operating_airline !== leg.airline && (
                              <span>(Operado por {leg.operating_airline})</span>
                            )}
                            {leg.flight_number && (
                              <span className="font-mono font-semibold text-foreground">
                                Voo {leg.flight_number}
                              </span>
                            )}
                            {leg.cabin_class && <span>• {leg.cabin_class}</span>}
                            {leg.aircraft && <span>• {leg.aircraft}</span>}
                            {leg.baggage_rules && <span>• {leg.baggage_rules}</span>}
                          </div>

                          {/* Nó de Chegada do Trecho */}
                          <div className="relative">
                            <span className="absolute -left-8 top-1 size-3.5 rounded-full bg-primary" />
                            <div className="flex flex-wrap items-baseline gap-2">
                              <span className="text-xs font-bold font-mono text-foreground">
                                {leg.arrival_time}
                              </span>
                              {leg.arrival_date && leg.arrival_date !== leg.departure_date && (
                                <span className="text-2xs font-mono text-muted-foreground">
                                  {leg.arrival_date.slice(0, 10).split("-").reverse().slice(0, 2).join("/")}
                                </span>
                              )}
                              <span className="text-xs sm:text-sm font-bold text-foreground">
                                {toInfo.name} ({toInfo.code})
                              </span>
                              {leg.terminal_to && (
                                <span className="text-2xs font-medium text-muted-foreground">
                                  Terminal {leg.terminal_to}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Barra de Tempo de Espera / Conexão entre Voos */}
                        {hasLayoverAfter && (
                          <div className="ml-2 p-3 rounded-lg bg-warning/10 border border-warning/30 flex items-center justify-between gap-2 text-xs text-warning-strong ">
                            <div className="flex items-center gap-2 font-semibold">
                              <Clock className="size-4 shrink-0" />
                              <span>
                                {leg.layover_duration_after || "Conexão em"} {toInfo.city} (
                                {toInfo.code})
                              </span>
                            </div>
                            <span className="text-xs font-medium">
                              {leg.layover_notes || "Troca de aeronave"}
                            </span>
                          </div>
                        )}

                        {/* Barra de Conexão quando paradas > 0 sem aeroportos intermediários detalhados */}
                        {!hasLayoverAfter && stopsCount > 0 && legs.length === 1 && (
                          <div className="ml-2 p-3 rounded-lg bg-warning/10 border border-warning/30 flex flex-wrap items-center justify-between gap-2 text-xs text-warning-strong">
                            <div className="flex items-center gap-2 font-semibold">
                              <Clock className="size-4 shrink-0" />
                              <span>
                                {stopsCount} {stopsCount === 1 ? "parada / conexão" : "paradas / conexões"}
                                {segmentWaitSummary ? ` • Tempo de conexão: ${segmentWaitSummary}` : ""}
                              </span>
                            </div>
                            <span className="text-xs font-medium">
                              {segmentWaitSummary ? "Escala operacional" : "Aeroporto e espera conforme cia aérea"}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Rodapé de Franquia de Bagagem Inclusa (Estilo CVC / Google Flights) */}
      <div className="p-4 sm:p-5 bg-muted/20 border-t border-border/50 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
            <Luggage className="size-4 text-primary" />
            Franquia de Bagagem por Passageiro
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {/* 1. Item Pessoal */}
          <div className="p-3 rounded-lg border border-border/50 bg-card flex items-start gap-2">
            <ShoppingBag className="size-4 text-emerald-600 shrink-0 mt-1" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-xs font-bold text-foreground">
                  {baggage.personal_item_count ?? 1}x Item pessoal
                </p>
                <CheckCircle2 className="size-3.5 text-emerald-600 shrink-0" />
              </div>
              <p className="text-xs text-muted-foreground">
                Bolsa ou mochila sob o assento
              </p>
            </div>
          </div>

          {/* 2. Bagagem de Mão */}
          <div className="p-3 rounded-lg border border-border/50 bg-card flex items-start gap-2">
            <Briefcase className="size-4 text-emerald-600 shrink-0 mt-1" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-xs font-bold text-foreground">
                  {baggage.carry_on_count ?? 1}x Bagagem de mão (
                  {baggage.carry_on_weight_kg ?? 10}kg)
                </p>
                <CheckCircle2 className="size-3.5 text-emerald-600 shrink-0" />
              </div>
              <p className="text-xs text-muted-foreground">
                No compartimento superior da cabine
              </p>
            </div>
          </div>

          {/* 3. Bagagem Despachada */}
          <div className="p-3 rounded-lg border border-border/50 bg-card flex items-start gap-2">
            <Luggage
              className={`size-4 shrink-0 mt-1 ${
                (baggage.checked_bag_count ?? 0) > 0
                  ? "text-emerald-600"
                  : "text-muted-foreground"
              }`}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-xs font-bold text-foreground">
                  {(baggage.checked_bag_count ?? 0) > 0
                    ? `${baggage.checked_bag_count}x Mala despachada (${baggage.checked_bag_weight_kg ?? 23}kg)`
                    : "Bagagem despachada"}
                </p>
              </div>
              <p className="text-xs text-muted-foreground">
                {(baggage.checked_bag_count ?? 0) > 0
                  ? "Inclusa no porão da aeronave"
                  : "Opcional (pode ser adicionada na reserva)"}
              </p>
            </div>
          </div>
        </div>

        {baggage.notes && (
          <p className="text-xs text-muted-foreground flex items-center gap-2 pt-1">
            <Info className="size-3.5 text-primary shrink-0" />
            <span>{baggage.notes}</span>
          </p>
        )}
      </div>
    </div>
  );
}
