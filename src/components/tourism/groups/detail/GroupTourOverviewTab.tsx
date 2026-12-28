import { Link } from "@tanstack/react-router";
import {
  BedDouble,
  Bus,
  CheckCircle2,
  ChevronRight,
  Circle,
  Clock,
  Compass,
  Copy,
  DollarSign,
  Download,
  ExternalLink,
  Link2,
  MapPin,
  Phone,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import { formatIsoDatePtBr } from "@/lib/travel/trip-dates";
import type { GroupTourDTO } from "@/services/group-tours.functions";

export type GroupTourTabKey =
  | "overview"
  | "onibus"
  | "passengers"
  | "hoteis"
  | "orcamento"
  | "bloqueios"
  | "caixa"
  | "fechamento"
  | "transporte"
  | "conteudo";

interface GroupTourOverviewTabProps {
  tour: GroupTourDTO;
  onNavigateTab: (tab: GroupTourTabKey) => void;
  onOpenFleetModal: () => void;
  onOpenMagicLink: () => void;
  onExportManifest: () => void;
  onCopyPublicUrl: () => void;
}

const SEAT_POLICY_LABELS: Record<string, string> = {
  free: "Escolha livre",
  paid: "Taxa fixa por poltrona",
  paid_by_category: "Taxa por categoria",
  disabled: "Alocação pela agência",
};

export function GroupTourOverviewTab({
  tour,
  onNavigateTab,
  onOpenFleetModal,
  onOpenMagicLink,
  onExportManifest,
  onCopyPublicUrl,
}: GroupTourOverviewTabProps) {
  const seats = Array.isArray(tour.seats) ? tour.seats : [];
  const rooms = Array.isArray(tour.rooms) ? tour.rooms : [];
  const boardingPoints = Array.isArray(tour.boarding_points) ? tour.boarding_points : [];
  const includedItems = Array.isArray(tour.included_items) ? tour.included_items : [];
  const itinerary = Array.isArray(tour.itinerary) ? tour.itinerary : [];

  const reservedSeats = seats.filter((s) => s.status === "reserved");
  const blockedSeats = seats.filter((s) => s.status === "blocked");
  const freeSeats = seats.filter((s) => s.status === "free");
  const totalSeats = Math.max(tour.total_seats || 0, seats.length);

  const missingDocCount = reservedSeats.filter(
    (s) => !s.passenger_document || !s.passenger_document.trim(),
  ).length;

  const totalPaxInRooms = rooms.reduce(
    (acc, r) => acc + (Array.isArray(r.passengers) ? r.passengers.length : 0),
    0,
  );
  const unallocatedRoomsCount = Math.max(0, reservedSeats.length - totalPaxInRooms);

  const hasTransportData = Boolean(
    tour.bus_company_name?.trim() && tour.bus_plate?.trim() && tour.driver_name?.trim(),
  );
  const hasAllDocs = reservedSeats.length > 0 && missingDocCount === 0;
  const hasRoomingReady = reservedSeats.length > 0 && totalPaxInRooms >= reservedSeats.length;
  const hasBoardingPoints = boardingPoints.length > 0;
  const hasWebContent = Boolean(tour.cover_image_url) && includedItems.length > 0;

  const readinessItems: Array<{
    id: string;
    label: string;
    detail: string;
    done: boolean;
    targetTab: GroupTourTabKey;
  }> = [
    {
      id: "transport",
      label: "Veículo e Motorista (ANTT)",
      detail: hasTransportData
        ? `${tour.bus_company_name} · ${tour.bus_plate}`
        : "Informe empresa, placa e motorista",
      done: hasTransportData,
      targetTab: "transporte",
    },
    {
      id: "docs",
      label: "Documentação dos Passageiros",
      detail:
        reservedSeats.length === 0
          ? "Nenhum passageiro alocado"
          : missingDocCount === 0
            ? `${reservedSeats.length} passageiro(s) com RG/CPF`
            : `${missingDocCount} de ${reservedSeats.length} sem documento`,
      done: hasAllDocs,
      targetTab: "passengers",
    },
    {
      id: "rooming",
      label: "Lista de Quartos e Hospedagem",
      detail:
        rooms.length === 0
          ? "Nenhum quarto cadastrado"
          : unallocatedRoomsCount === 0
            ? `${rooms.length} quarto(s) · ${totalPaxInRooms} hóspede(s)`
            : `${unallocatedRoomsCount} passageiro(s) sem quarto`,
      done: hasRoomingReady,
      targetTab: "hoteis",
    },
    {
      id: "boarding",
      label: "Pontos de Embarque",
      detail: hasBoardingPoints
        ? `${boardingPoints.length} ponto(s) configurado(s)`
        : "Cadastre horários e locais de saída",
      done: hasBoardingPoints,
      targetTab: "conteudo",
    },
    {
      id: "web",
      label: "Página Web & Divulgação",
      detail: hasWebContent
        ? "Capa e itens inclusos publicados"
        : "Adicione capa e diferenciais do roteiro",
      done: hasWebContent,
      targetTab: "conteudo",
    },
  ];

  const completedReadiness = readinessItems.filter((item) => item.done).length;
  const estimatedRevenueCents = reservedSeats.length * (tour.price_cents || 0);
  const maxPotentialRevenueCents = totalSeats * (tour.price_cents || 0);

  const copyValue = (value: string, label: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(value);
      toast.success(`${label} copiado.`);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* ── COLUNA PRINCIPAL (8 cols): Operação da Excursão ── */}
      <div className="xl:col-span-8 space-y-6 min-w-0">
        {/* 1. TRANSPORTE & FROTA (ANTT) */}
        <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
          <div className="px-5 py-4 border-b border-border/60 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bus className="size-4 text-primary shrink-0" />
              <h2 className="text-sm font-semibold text-foreground">
                Transporte e Frota (ANTT)
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={onOpenFleetModal}
                className="h-11 min-h-11 px-3 text-xs font-semibold text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Trocar Veículo
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => onNavigateTab("onibus")}
                className="h-11 min-h-11 px-3 text-xs font-semibold text-primary gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>Abrir Mapa</span>
                <ChevronRight className="size-3.5" />
              </Button>
            </div>
          </div>

          <div className="p-5 space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div className="space-y-1">
                <span className="text-muted-foreground block">Fretamento</span>
                <span className="font-semibold text-foreground break-words block">
                  {tour.bus_company_name || "A definir"}
                </span>
              </div>
              <div className="space-y-1">
                <span className="text-muted-foreground block">Placa</span>
                <span className="font-mono font-semibold text-foreground uppercase block">
                  {tour.bus_plate || "Não informada"}
                </span>
              </div>
              <div className="space-y-1">
                <span className="text-muted-foreground block">Motorista</span>
                <span className="font-semibold text-foreground break-words block">
                  {tour.driver_name || "A definir"}
                </span>
                {tour.driver_phone && (
                  <button
                    type="button"
                    onClick={() => copyValue(tour.driver_phone!, "Telefone do motorista")}
                    className="inline-flex items-center gap-1 text-primary hover:underline font-mono cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                  >
                    <Phone className="size-3" />
                    <span>{tour.driver_phone}</span>
                  </button>
                )}
              </div>
              <div className="space-y-1">
                <span className="text-muted-foreground block">Política de Assento</span>
                <span className="font-semibold text-foreground block">
                  {SEAT_POLICY_LABELS[tour.seat_selection_mode || "free"] || "Escolha livre"}
                </span>
              </div>
            </div>

            <div className="pt-4 border-t border-border/50 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex flex-wrap items-center gap-4 tabular-nums">
                <span className="text-foreground font-semibold">
                  {reservedSeats.length} reservadas
                </span>
                <span className="text-muted-foreground">{freeSeats.length} livres</span>
                {blockedSeats.length > 0 && (
                  <span className="text-muted-foreground">{blockedSeats.length} bloqueadas</span>
                )}
              </div>
              {tour.vehicle_layout_name && (
                <Badge variant="secondary" className="text-xs font-medium">
                  {tour.vehicle_layout_name}
                </Badge>
              )}
            </div>
          </div>
        </section>

        {/* 2. PONTOS DE EMBARQUE & LOGÍSTICA */}
        <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
          <div className="px-5 py-4 border-b border-border/60 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="size-4 text-primary shrink-0" />
              <h2 className="text-sm font-semibold text-foreground">
                Pontos de Embarque
              </h2>
            </div>
            <Button
              asChild
              variant="ghost"
              className="h-11 min-h-11 px-3 text-xs font-semibold text-primary gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Link
                to={"/workspace/turismo/grupos/$id/embarque" as any}
                params={{ id: tour.id } as any}
              >
                <span>Painel de Embarque</span>
                <ChevronRight className="size-3.5" />
              </Link>
            </Button>
          </div>

          {boardingPoints.length === 0 ? (
            <div className="px-5 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-1">
                <p className="font-medium text-foreground">
                  Saída principal em {tour.departure_city}
                </p>
                <p className="text-muted-foreground">
                  {formatIsoDatePtBr(tour.departure_date)} às {tour.departure_time}. Adicione paradas
                  intermediárias para organizar o check-in por cidade.
                </p>
              </div>
              <Button
                asChild
                variant="outline"
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Link
                  to={"/workspace/turismo/grupos/$id/embarque" as any}
                  params={{ id: tour.id } as any}
                >
                  Configurar Pontos
                </Link>
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-border/50">
              {boardingPoints.map((bp, idx) => {
                const paxAtPoint = reservedSeats.filter(
                  (s) =>
                    s.boarding_point &&
                    bp.city &&
                    s.boarding_point.toLowerCase().includes(bp.city.toLowerCase()),
                ).length;

                return (
                  <div
                    key={`${bp.city}-${idx}`}
                    className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-muted/20 transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <p className="text-sm font-semibold text-foreground break-words">
                        {bp.city}
                      </p>
                      <p className="text-xs text-muted-foreground break-words">
                        {bp.location || "Local a confirmar"}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {paxAtPoint > 0 && (
                        <Badge variant="secondary" className="text-xs tabular-nums">
                          {paxAtPoint} pax
                        </Badge>
                      )}
                      <span className="inline-flex items-center gap-2 text-xs font-mono font-semibold text-foreground tabular-nums">
                        <Clock className="size-3.5 text-primary" />
                        {bp.time || tour.departure_time}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 3. HOSPEDAGEM & ROOMING LIST */}
        <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
          <div className="px-5 py-4 border-b border-border/60 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BedDouble className="size-4 text-primary shrink-0" />
              <h2 className="text-sm font-semibold text-foreground">
                Hospedagem e Rooming List
              </h2>
            </div>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onNavigateTab("hoteis")}
              className="h-11 min-h-11 px-3 text-xs font-semibold text-primary gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>Gerenciar Quartos</span>
              <ChevronRight className="size-3.5" />
            </Button>
          </div>

          {rooms.length === 0 ? (
            <div className="px-5 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-1">
                <p className="font-medium text-foreground">Nenhum quarto alocado</p>
                <p className="text-muted-foreground">
                  Distribua os {reservedSeats.length} passageiro(s) em quartos individuais, duplos,
                  triplos ou quádruplos para enviar ao hotel.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => onNavigateTab("hoteis")}
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Abrir Rooming List
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-border/50">
              {rooms.slice(0, 5).map((room) => (
                <div
                  key={room.room_id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-muted/20 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-semibold text-foreground break-words">
                      {room.hotel_name}
                      {room.room_number ? ` · Quarto ${room.room_number}` : ""}
                    </p>
                    <p className="text-xs text-muted-foreground break-words">
                      {room.passengers.length > 0
                        ? room.passengers.map((p) => p.name).join(", ")
                        : "Quarto sem hóspedes atribuídos"}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-xs tabular-nums shrink-0 self-start sm:self-center">
                    {room.passengers.length}/{room.capacity} hóspedes
                  </Badge>
                </div>
              ))}
              {rooms.length > 5 && (
                <div className="px-5 py-3 bg-muted/20 text-xs text-muted-foreground">
                  Mais {rooms.length - 5} quarto(s) cadastrados na aba Rooming List.
                </div>
              )}
            </div>
          )}
        </section>

        {/* 4. ROTEIRO & ITENS INCLUSOS (Somente quando preenchido) */}
        {(itinerary.length > 0 || includedItems.length > 0) && (
          <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
            <div className="px-5 py-4 border-b border-border/60 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Compass className="size-4 text-primary shrink-0" />
                <h2 className="text-sm font-semibold text-foreground">
                  Roteiro e Itens Inclusos
                </h2>
              </div>
              <Button
                type="button"
                variant="ghost"
                onClick={() => onNavigateTab("conteudo")}
                className="h-11 min-h-11 px-3 text-xs font-semibold text-primary gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>Editar Conteúdo</span>
                <ChevronRight className="size-3.5" />
              </Button>
            </div>

            <div className="p-5 space-y-4">
              {includedItems.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {includedItems.slice(0, 8).map((item, idx) => (
                    <Badge key={idx} variant="secondary" className="text-xs font-medium py-1 px-3">
                      {item}
                    </Badge>
                  ))}
                </div>
              )}

              {itinerary.length > 0 && (
                <div className="divide-y divide-border/50 border-t border-border/50 pt-2">
                  {itinerary.slice(0, 4).map((day: any, idx: number) => (
                    <div key={idx} className="py-3 space-y-1">
                      <p className="text-xs font-semibold text-foreground">
                        {day.title || day.day_title || `Dia ${idx + 1}`}
                      </p>
                      {(day.description || day.summary) && (
                        <p className="text-xs text-muted-foreground break-words">
                          {day.description || day.summary}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      {/* ── COLUNA LATERAL (4 cols): Prontidão, Financeiro & Atalhos ── */}
      <div className="xl:col-span-4 space-y-6 min-w-0">
        {/* A. PRONTIDÃO DA EXCURSÃO */}
        <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
          <div className="px-5 py-4 border-b border-border/60 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-primary shrink-0" />
              <h2 className="text-sm font-semibold text-foreground">
                Prontidão da Excursão
              </h2>
            </div>
            <span className="text-xs font-mono font-semibold text-muted-foreground tabular-nums">
              {completedReadiness}/{readinessItems.length}
            </span>
          </div>

          <div className="divide-y divide-border/50">
            {readinessItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigateTab(item.targetTab)}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-muted/30 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {item.done ? (
                    <CheckCircle2 className="size-4 text-success shrink-0 mt-1" />
                  ) : (
                    <Circle className="size-4 text-muted-foreground/50 shrink-0 mt-1" />
                  )}
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-semibold text-foreground break-words">
                      {item.label}
                    </p>
                    <p className="text-xs text-muted-foreground break-words">
                      {item.detail}
                    </p>
                  </div>
                </div>
                <ChevronRight className="size-4 text-muted-foreground shrink-0" />
              </button>
            ))}
          </div>
        </section>

        {/* B. RESUMO FINANCEIRO */}
        {tour.can_view_financials !== false && (
          <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
            <div className="px-5 py-4 border-b border-border/60 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <DollarSign className="size-4 text-primary shrink-0" />
                <h2 className="text-sm font-semibold text-foreground">
                  Resumo Financeiro
                </h2>
              </div>
              <Button
                type="button"
                variant="ghost"
                onClick={() => onNavigateTab("orcamento")}
                className="h-11 min-h-11 px-3 text-xs font-semibold text-primary gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>Orçamento</span>
                <ChevronRight className="size-3.5" />
              </Button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Tarifa por Pessoa</span>
                <span className="font-semibold text-foreground tabular-nums">
                  {formatMoney(tour.price_cents || 0)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Potencial 100% Lotado</span>
                <span className="font-semibold text-foreground tabular-nums">
                  {formatMoney(maxPotentialRevenueCents)}
                </span>
              </div>
              {tour.apply_deposit_rule && Number(tour.deposit_percent || 0) > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Regra de Sinal</span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {tour.deposit_percent}% na reserva
                  </span>
                </div>
              )}
              <div className="pt-3 border-t border-border/50 flex items-center justify-between gap-2">
                <span className="font-medium text-foreground">Receita Reservada</span>
                <span className="text-sm font-semibold text-primary tabular-nums">
                  {formatMoney(estimatedRevenueCents)}
                </span>
              </div>
            </div>
          </section>
        )}

        {/* C. OPERAÇÃO RÁPIDA */}
        <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
          <div className="px-5 py-4 border-b border-border/60 flex items-center gap-2">
            <Users className="size-4 text-primary shrink-0" />
            <h2 className="text-sm font-semibold text-foreground">
              Atalhos da Operação
            </h2>
          </div>

          <div className="divide-y divide-border/50 text-xs">
            <Link
              to={"/workspace/turismo/grupos/$id/embarque" as any}
              params={{ id: tour.id } as any}
              className="px-5 py-4 flex items-center justify-between gap-3 hover:bg-muted/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex items-center gap-3 font-medium text-foreground">
                <UserCheck className="size-4 text-primary shrink-0" />
                <span>Check-in na Porta do Ônibus</span>
              </span>
              <ChevronRight className="size-4 text-muted-foreground shrink-0" />
            </Link>

            <button
              type="button"
              onClick={onOpenMagicLink}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-muted/30 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex items-center gap-3 font-medium text-foreground">
                <Link2 className="size-4 text-primary shrink-0" />
                <span>Gerar Link Mágico (Guia / Motorista)</span>
              </span>
              <ChevronRight className="size-4 text-muted-foreground shrink-0" />
            </button>

            <button
              type="button"
              onClick={onExportManifest}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-muted/30 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex items-center gap-3 font-medium text-foreground">
                <Download className="size-4 text-primary shrink-0" />
                <span>Baixar Manifesto ANTT (PDF)</span>
              </span>
              <ChevronRight className="size-4 text-muted-foreground shrink-0" />
            </button>

            <button
              type="button"
              onClick={onCopyPublicUrl}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-muted/30 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex items-center gap-3 font-medium text-foreground">
                <Copy className="size-4 text-primary shrink-0" />
                <span>Copiar Link da Página Pública</span>
              </span>
              <ExternalLink className="size-4 text-muted-foreground shrink-0" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
