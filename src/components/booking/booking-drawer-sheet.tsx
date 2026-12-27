import React from "react";
import { Link } from "@tanstack/react-router";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { CalendarDots, CheckCircle, CircleNotch, Ticket, Phone, User, ChatCircleDots } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { resolveBookingDepositCents, type BookingDepositResolution } from "@/lib/billing-recurrence";
import { BookingDepositGuaranteeCard } from "./BookingDepositGuaranteeCard";

export interface BookingDrawerSheetProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  service: any;
  selectedDate: string;
  setSelectedDate: (d: string) => void;
  nextDays: Array<{ iso: string; weekday: string; dayNum: number }>;
  resources?: Array<{
    id: string;
    name: string;
    resource_type: string;
    avatar_url?: string | null;
    specialty?: string | null;
    offers_home_service?: boolean | null;
  }>;
  selectedResourceId?: string | null;
  setSelectedResourceId?: (id: string | null) => void;
  slots: string[];
  isLoadingSlots: boolean;
  selectedSlot: string | null;
  setSelectedSlot: (s: string | null) => void;
  activePasses?: any[];
  selectedPassId: string | null;
  setSelectedPassId: (p: string | null) => void;
  guestName: string;
  setGuestName: (n: string) => void;
  guestPhone: string;
  setGuestPhone: (p: string) => void;
  notes: string;
  setNotes: (n: string) => void;
  isSuccess: boolean;
  onSubmit: (e: React.FormEvent) => void;
  isPending: boolean;
  onViewAppointments?: () => void;
  storePaymentPolicy?: string | null;
  storeDepositPercent?: number | null;
  storePhone?: string | null;
  confirmedDeposit?: BookingDepositResolution | null;
  selectedModality?: "in_store" | "at_home" | "online";
  setSelectedModality?: (m: "in_store" | "at_home" | "online") => void;
  serviceAddressStreet?: string;
  setServiceAddressStreet?: (v: string) => void;
  serviceAddressNeighborhood?: string;
  setServiceAddressNeighborhood?: (v: string) => void;
  distanceKm?: string;
  setDistanceKm?: (v: string) => void;
  estimatedTravelFeeCents?: number;
  travelFeeAllowed?: boolean;
  travelFeeReason?: string | null;
  travelFeeSource?: "free_waiver" | "zone" | "fixed" | "distance" | "quote";
  serviceZipCode?: string;
  setServiceZipCode?: (v: string) => void;
  onValidateCep?: () => void;
  onUseGps?: () => void;
  isResolvingLocation?: boolean;
  distanceVerificationLabel?: string | null;
}

export function BookingDrawerSheet({
  isOpen,
  onOpenChange,
  service,
  selectedDate,
  setSelectedDate,
  nextDays,
  resources = [],
  selectedResourceId = null,
  setSelectedResourceId,
  slots,
  isLoadingSlots,
  selectedSlot,
  setSelectedSlot,
  activePasses = [],
  selectedPassId,
  setSelectedPassId,
  guestName,
  setGuestName,
  guestPhone,
  setGuestPhone,
  notes,
  setNotes,
  isSuccess,
  onSubmit,
  isPending,
  onViewAppointments,
  storePaymentPolicy = null,
  storeDepositPercent = null,
  storePhone = null,
  confirmedDeposit = null,
  selectedModality = "in_store",
  setSelectedModality,
  serviceAddressStreet = "",
  setServiceAddressStreet,
  serviceAddressNeighborhood = "",
  setServiceAddressNeighborhood,
  distanceKm = "",
  setDistanceKm,
  estimatedTravelFeeCents = 0,
  travelFeeAllowed = true,
  travelFeeReason = null,
  travelFeeSource,
  serviceZipCode = "",
  setServiceZipCode,
  onValidateCep,
  onUseGps,
  isResolvingLocation = false,
  distanceVerificationLabel = null,
}: BookingDrawerSheetProps) {
  const effectiveDeposit =
    confirmedDeposit ||
    resolveBookingDepositCents({
      priceCents: Number(service?.price_cents || 0),
      requiresDeposit: Boolean(service?.requires_deposit),
      depositCents: service?.deposit_cents != null ? Number(service.deposit_cents) : null,
      depositPercent: service?.deposit_percent != null ? Number(service.deposit_percent) : null,
      storePaymentPolicy,
      storeDepositPercent,
      waivedByPass: Boolean(selectedPassId),
    });

  const scheduleTimeLabel = selectedSlot
    ? new Date(selectedSlot).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : "horário comercial";
  const scheduleSummary = `${selectedDate}, ${scheduleTimeLabel}`;
  const cleanStorePhone = (storePhone || "").replace(/\D/g, "");
  const whatsappUrl = cleanStorePhone
    ? `https://wa.me/${cleanStorePhone.startsWith("55") ? cleanStorePhone : `55${cleanStorePhone}`}?text=${encodeURIComponent(
        `Olá! Pré-reservei "${service?.title || "serviço"}" para ${scheduleSummary} e gostaria de realizar o pagamento do sinal de ${formatMoney(effectiveDeposit.depositCents)} para confirmar o horário.`,
      )}`
    : null;

  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-xl md:max-w-2xl p-0 flex flex-col justify-between bg-card border-l border-border/80 shadow-overlay"
      >
        <div className="p-5 pb-4 border-b border-border/40 shrink-0">
          <SheetHeader className="text-left space-y-1">
            <SheetTitle className="text-lg font-black text-foreground flex items-center gap-2">
              <CalendarDots size={20} className="text-primary" />
              <span>Reservar Horário</span>
            </SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              {service.title} • {formatMoney(service.price_cents)} ({service.duration_minutes || 60} min)
            </SheetDescription>
          </SheetHeader>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 flex-1 no-scrollbar">
          {isSuccess ? (
            effectiveDeposit.requiresDeposit && !selectedPassId ? (
              <div className="py-6 space-y-5">
                <BookingDepositGuaranteeCard
                  serviceTitle={service.title}
                  clientName={guestName || null}
                  scheduleLabel={scheduleSummary}
                  depositCents={effectiveDeposit.depositCents}
                  balanceCents={effectiveDeposit.balanceCents}
                  stage="awaiting_deposit"
                  ctaLabel={whatsappUrl ? "Pagar Sinal e Confirmar" : undefined}
                  onCtaClick={
                    whatsappUrl
                      ? () => {
                          window.open(whatsappUrl, "_blank", "noopener,noreferrer");
                        }
                      : undefined
                  }
                />
                <div className="flex flex-col gap-2">
                  {onViewAppointments ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        onOpenChange(false);
                        onViewAppointments();
                      }}
                      className="rounded-lg font-bold text-xs h-11 min-h-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Ver Meus Agendamentos
                    </Button>
                  ) : (
                    <Button asChild variant="outline" className="rounded-lg font-bold text-xs h-11 min-h-11">
                      <Link to="/conta/agendamentos">Ver Meus Agendamentos</Link>
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    onClick={() => onOpenChange(false)}
                    className="rounded-lg font-bold text-xs h-11 min-h-11"
                  >
                    Fechar
                  </Button>
                </div>
              </div>
            ) : (
              <div className="py-12 text-center space-y-4">
                <div className="size-16 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto shadow-xs">
                  <CheckCircle size={36} weight="bold" />
                </div>
                <h3 className="text-lg font-bold text-foreground">
                  {selectedPassId ? "Agendamento Confirmado!" : "Horário Solicitado!"}
                </h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto leading-relaxed">
                  Seu horário para <strong>{service.title}</strong> foi registrado para o dia{" "}
                  <strong>{selectedDate}</strong> às <strong>{scheduleTimeLabel}</strong>.
                </p>
                <div className="pt-4 flex flex-col gap-2">
                  {onViewAppointments ? (
                    <Button
                      type="button"
                      onClick={() => {
                        onOpenChange(false);
                        onViewAppointments();
                      }}
                      className="rounded-lg font-bold text-xs h-11 min-h-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Ver Meus Agendamentos
                    </Button>
                  ) : (
                    <Button asChild className="rounded-lg font-bold text-xs h-11 min-h-11">
                      <Link to="/conta/agendamentos">Ver Meus Agendamentos</Link>
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    onClick={() => onOpenChange(false)}
                    className="rounded-lg font-bold text-xs h-11 min-h-11"
                  >
                    Fechar
                  </Button>
                </div>
              </div>
            )
          ) : (
            <form id="booking-form" onSubmit={onSubmit} className="space-y-5">
              {/* 1. Escolha do Dia */}
              <div className="space-y-2">
                <Label className="text-xs font-bold text-foreground">1. Escolha a Data</Label>
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-2"> {/* design-lint-ignore DL-29 reason:"Grade compacta intencional de calendario, swatches, barra inferior ou controles do editor" expiry:"2027-12-31" */}
                  {nextDays.map((day) => {
                    const isSelected = selectedDate === day.iso;
                    return (
                      <button
                        key={day.iso}
                        type="button"
                        onClick={() => {
                          setSelectedDate(day.iso);
                          setSelectedSlot(null);
                        }}
                        className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                          "p-2 rounded-lg text-center border transition-colors duration-200 cursor-pointer flex flex-col items-center justify-center",
                          isSelected
                            ? "bg-foreground text-background border-foreground font-bold shadow-xs"
                            : "bg-muted/30 border-border/50 text-muted-foreground hover:bg-muted"
                        )}
                      >
                        <span className="text-3xs font-mono tracking-wider">{day.weekday}</span>
                        <span className="text-sm font-bold mt-1">{day.dayNum}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              
              {/* Seção de Seleção de Profissional (ou Espaço quando não há profissionais cadastrados) */}
              {resources && resources.length > 0 && setSelectedResourceId && (() => {
                const professionals = resources.filter((r) => {
                  const isPerson = !r.resource_type || r.resource_type === "person";
                  if (!isPerson) return false;
                  if (selectedModality === "at_home" && r.offers_home_service === false) return false;
                  return true;
                });
                const selectableList = professionals.length > 0 ? professionals : resources.filter((r) => selectedModality !== "at_home" || r.offers_home_service !== false);
                const hasProfessionals = professionals.length > 0;
                return (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-foreground">
                      {hasProfessionals ? "Profissional" : "Sala / Espaço"}
                    </Label>
                    <span className="text-2xs text-muted-foreground font-mono">Opcional</span>
                  </div>
                  <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel pb-1 no-scrollbar">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedResourceId(null);
                        setSelectedSlot(null);
                      }}
                      className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                        "min-h-11 px-3 rounded-lg text-xs font-medium border shrink-0 transition-colors duration-200 cursor-pointer",
                        !selectedResourceId
                          ? "bg-foreground text-background border-foreground font-bold"
                          : "bg-muted/40 border-border/50 text-muted-foreground hover:bg-muted"
                      )}
                    >
                      {hasProfessionals ? "Qualquer Profissional" : "Qualquer Espaço"}
                    </button>
                    {selectableList.map((res) => {
                      const isSelected = selectedResourceId === res.id;
                      const initials = (res.name || "P").trim().slice(0, 2).toUpperCase();
                      return (
                        <button
                          key={res.id}
                          type="button"
                          onClick={() => {
                            setSelectedResourceId(res.id);
                            setSelectedSlot(null);
                          }}
                          className={cn(
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            "min-h-11 px-3 py-2 rounded-lg text-xs font-medium border shrink-0 transition-colors duration-200 cursor-pointer flex items-center gap-2 text-left",
                            isSelected
                              ? "bg-primary text-primary-foreground border-primary font-bold shadow-xs"
                              : "bg-muted/40 border-border/50 text-muted-foreground hover:bg-muted",
                          )}
                        >
                          {res.avatar_url ? (
                            <img
                              src={res.avatar_url}
                              alt={res.name}
                              className="size-7 rounded-full object-cover shrink-0 bg-muted"
                            />
                          ) : (
                            <span
                              className={cn(
                                "size-7 rounded-full flex items-center justify-center text-2xs font-bold shrink-0",
                                isSelected ? "bg-primary-foreground/20 text-primary-foreground" : "bg-muted text-foreground",
                              )}
                            >
                              {initials}
                            </span>
                          )}
                          <span className="min-w-0">
                            <span className="block leading-tight">{res.name}</span>
                            {res.specialty && (
                              <span
                                className={cn(
                                  "block text-2xs leading-tight font-normal",
                                  isSelected ? "text-primary-foreground/80" : "text-muted-foreground",
                                )}
                              >
                                {res.specialty}
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                );
              })()}

              {/* 2. Horários Disponíveis */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold text-foreground">2. Horário Disponível</Label>
                  <span className="text-2xs text-muted-foreground font-mono">
                    {slots.length} opções disponíveis
                  </span>
                </div>

                {isLoadingSlots ? (
                  <div className="flex items-center justify-center py-6">
                    <CircleNotch size={24} className="animate-spin motion-reduce:animate-none text-muted-foreground" />
                  </div>
                ) : slots.length === 0 ? (
                  <div className="p-4 rounded-lg bg-muted/40 text-center text-xs text-muted-foreground">
                    Nenhum horário disponível para esta data. Selecione outro dia.
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto pr-1"> {/* design-lint-ignore DL-29 reason:"Grade compacta intencional de calendario, swatches, barra inferior ou controles do editor" expiry:"2027-12-31" */}
                    {slots.map((slotIso: string) => {
                      const timeStr = new Date(slotIso).toLocaleTimeString("pt-BR", {
                        hour: "2-digit",
                        minute: "2-digit",
                      });
                      const isSelected = selectedSlot === slotIso;

                      return (
                        <button
                          key={slotIso}
                          type="button"
                          onClick={() => setSelectedSlot(slotIso)}
                          className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                            "min-h-11 rounded-lg text-xs font-mono font-bold border transition-colors duration-200 cursor-pointer flex items-center justify-center",
                            isSelected
                              ? "bg-primary text-primary-foreground border-primary shadow-xs"
                              : "bg-card border-border/60 hover:bg-muted text-foreground"
                          )}
                        >
                          {timeStr}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 3. Pacotes de Sessões Ativos do Usuário */}
              {activePasses && activePasses.length > 0 && (
                <div className="p-4 rounded-lg bg-primary/5 border border-primary/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-primary flex items-center gap-2">
                      <Ticket size={15} weight="bold" />
                      Usar Crédito de Pacote
                    </span>
                  </div>
                  {activePasses.map((pass: any) => (
                    <label
                      key={pass.id}
                      className="flex items-center gap-2 text-xs text-foreground cursor-pointer"
                    >
                      <input
                        type="radio"
                        name="service_pass"
                        checked={selectedPassId === pass.id}
                        onChange={() => setSelectedPassId(pass.id)}
                        className="text-primary"
                      />
                      <span>
                        {pass.service_packages?.title} ({pass.remaining_credits} créditos restantes)
                      </span>
                    </label>
                  ))}
                </div>
              )}

              {/* 4. Dados Pessoais do Cliente */}
              <div className="space-y-3 pt-1">
                <Label className="text-xs font-bold text-foreground">3. Seus Dados de Contato</Label>
                <div className="space-y-2">
                  <div>
                    <Label className="text-2xs text-muted-foreground flex items-center gap-1 mb-1">
                      <User size={13} />
                      Nome Completo *
                    </Label>
                    <Input
                      required
                      placeholder="Nome do cliente"
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      className="h-10 text-base sm:text-xs rounded-lg"
                    />
                  </div>
                  <div>
                    <Label className="text-2xs text-muted-foreground flex items-center gap-1 mb-1">
                      <Phone size={13} />
                      WhatsApp / Telefone para Confirmação *
                    </Label>
                    <Input
                      required
                      type="tel"
                      placeholder="(00) 00000-0000"
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                      className="h-10 text-base sm:text-xs rounded-lg"
                    />
                  </div>
                  <div>
                    <Label className="text-2xs text-muted-foreground flex items-center gap-1 mb-1">
                      <ChatCircleDots size={13} />
                      Observações / Pedido Especial (Opcional)
                    </Label>
                    <Textarea
                      placeholder="Ex: Preferência por profissional, detalhes adicionais..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      rows={2}
                      className="text-base sm:text-xs rounded-lg resize-none"
                    />
                  </div>
                </div>
              </div>

              {(() => {
                const rawAllowed = Array.isArray(service?.allowed_modalities) && service.allowed_modalities.length > 0
                  ? (service.allowed_modalities as Array<"in_store" | "at_home" | "online">)
                  : [((service?.modality || "in_store") as "in_store" | "at_home" | "online")];
                const showModalityPicker = rawAllowed.length > 1 && setSelectedModality;
                const isAtHomeSelected = selectedModality === "at_home";
                if (!showModalityPicker && !isAtHomeSelected) return null;
                return (
                  <div className="rounded-xl border border-border bg-card p-4 space-y-3">
                    {showModalityPicker && (
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold text-foreground">
                          Local de Atendimento
                        </Label>
                        <div className="flex flex-wrap gap-2">
                          {rawAllowed.map((mod) => {
                            const label =
                              mod === "at_home" ? "A Domicílio" : mod === "online" ? "Online" : "Na Loja";
                            const active = selectedModality === mod;
                            return (
                              <button
                                key={mod}
                                type="button"
                                onClick={() => setSelectedModality(mod)}
                                className={cn(
                                  "min-h-11 px-3 rounded-lg border text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                  active
                                    ? "border-primary bg-primary/10 text-primary"
                                    : "border-border bg-card text-muted-foreground hover:text-foreground",
                                )}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {isAtHomeSelected && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                          <div className="space-y-1 sm:col-span-2">
                            <Label className="text-xs font-semibold text-foreground">
                              CEP (validação automática)
                            </Label>
                            <Input
                              placeholder="00000-000"
                              value={serviceZipCode}
                              onChange={(e) => setServiceZipCode?.(e.target.value)}
                              className="h-11 min-h-11 text-base sm:text-xs font-mono rounded-lg"
                            />
                          </div>
                          <div className="flex gap-2">
                            {onValidateCep && (
                              <Button
                                type="button"
                                variant="outline"
                                disabled={isResolvingLocation}
                                onClick={onValidateCep}
                                className="h-11 min-h-11 px-3 text-xs font-semibold flex-1"
                              >
                                Validar CEP
                              </Button>
                            )}
                            {onUseGps && (
                              <Button
                                type="button"
                                variant="outline"
                                disabled={isResolvingLocation}
                                onClick={onUseGps}
                                className="h-11 min-h-11 px-3 text-xs font-semibold flex-1"
                              >
                                GPS
                              </Button>
                            )}
                          </div>
                        </div>
                        {distanceVerificationLabel && (
                          <p className="text-xs text-muted-foreground font-mono">
                            {distanceVerificationLabel}
                          </p>
                        )}
                        <div className="space-y-1">
                          <Label className="text-xs font-semibold text-foreground">
                            Endereço do Atendimento *
                          </Label>
                          <Input
                            required
                            placeholder="Rua, número e complemento"
                            value={serviceAddressStreet}
                            onChange={(e) => setServiceAddressStreet?.(e.target.value)}
                            className="h-11 min-h-11 text-base sm:text-xs rounded-lg"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Bairro</Label>
                            <Input
                              placeholder="Centro"
                              value={serviceAddressNeighborhood}
                              onChange={(e) => setServiceAddressNeighborhood?.(e.target.value)}
                              className="h-11 min-h-11 text-base sm:text-xs rounded-lg"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Distância estimada (km)</Label>
                            <Input
                              type="number"
                              min={0}
                              step="0.5"
                              placeholder="0"
                              value={distanceKm}
                              onChange={(e) => setDistanceKm?.(e.target.value)}
                              className="h-11 min-h-11 text-base sm:text-xs font-mono rounded-lg"
                            />
                          </div>
                        </div>
                        {!travelFeeAllowed && travelFeeReason ? (
                          <div className="text-xs font-medium text-destructive pt-2 border-t border-border/60">
                            {travelFeeReason}
                          </div>
                        ) : travelFeeSource === "free_waiver" ? (
                          <div className="flex items-center justify-between text-xs pt-2 border-t border-border/60">
                            <span className="text-muted-foreground">Taxa de deslocamento</span>
                            <span className="font-semibold text-success-strong">Isento</span>
                          </div>
                        ) : travelFeeSource === "quote" ? (
                          <div className="flex items-center justify-between text-xs pt-2 border-t border-border/60">
                            <span className="text-muted-foreground">Taxa de deslocamento</span>
                            <span className="font-semibold text-warning-strong">Sob consulta</span>
                          </div>
                        ) : estimatedTravelFeeCents > 0 ? (
                          <div className="flex items-center justify-between text-xs pt-2 border-t border-border/60">
                            <span className="text-muted-foreground">Taxa de deslocamento estimada</span>
                            <span className="font-mono font-semibold text-foreground">
                              +{formatMoney(estimatedTravelFeeCents)}
                            </span>
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>
                );
              })()}

              {effectiveDeposit.requiresDeposit && !selectedPassId && (
                <BookingDepositGuaranteeCard
                  serviceTitle={service.title}
                  clientName={guestName || null}
                  scheduleLabel={scheduleSummary}
                  depositCents={effectiveDeposit.depositCents}
                  balanceCents={effectiveDeposit.balanceCents}
                  stage="pre_reserved"
                />
              )}

              {(service.cancellation_policy || service.guidelines) && (
                <div className="rounded-xl bg-muted/40 p-4 space-y-2 text-xs">
                  {service.cancellation_policy && (
                    <p className="text-muted-foreground leading-relaxed">
                      <strong className="text-foreground">Política de cancelamento:</strong> {service.cancellation_policy}
                    </p>
                  )}
                  {service.guidelines && (
                    <p className="text-muted-foreground leading-relaxed">
                      <strong className="text-foreground">Orientações:</strong> {service.guidelines}
                    </p>
                  )}
                </div>
              )}
            </form>
          )}
        </div>

        {!isSuccess && (
          <div className="p-4 border-t border-border/60 bg-background flex items-center justify-between gap-3 shrink-0">
            <div>
              <span className="text-2xs text-muted-foreground font-semibold block">
                {effectiveDeposit.requiresDeposit && !selectedPassId ? "Sinal para confirmar" : "Total"}
              </span>
              <span className="text-base font-black font-mono text-foreground">
                {selectedPassId
                  ? "1 Crédito (Pacote)"
                  : effectiveDeposit.requiresDeposit
                    ? formatMoney(effectiveDeposit.depositCents)
                    : formatMoney(
                        Number(service.price_cents || 0) +
                          (selectedModality === "at_home" && travelFeeAllowed
                            ? Math.max(0, estimatedTravelFeeCents)
                            : 0),
                      )}
              </span>
            </div>
            <Button
              type="submit"
              form="booking-form"
              disabled={isPending || (selectedModality === "at_home" && !travelFeeAllowed)}
              className="h-11 px-6 rounded-lg font-bold text-xs bg-primary text-primary-foreground cursor-pointer shadow-overlay focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {isPending ? (
                <CircleNotch size={16} className="animate-spin motion-reduce:animate-none" />
              ) : effectiveDeposit.requiresDeposit && !selectedPassId ? (
                "Pré-reservar com Sinal"
              ) : (
                "Confirmar Agendamento"
              )}
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
