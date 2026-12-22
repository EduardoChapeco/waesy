import React, { useState, useMemo, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "sonner";
import {
  Users,
  Bed,
  Bus,
  CreditCard,
  QrCode,
  Calendar,
  Share2,
  CheckCircle2,
  Loader2,
  DollarSign,
  ShieldCheck,
  Plus,
  Minus,
  Link as LinkIcon,
  Clock,
} from "lucide-react";
import { formatMoney } from "@/lib/money";
import { calcDepositAndBalancePlan } from "@/lib/pricing/price-calculator";
import {
  bookGroupTourReservation,
  type BusSeatDTO,
} from "@/services/group-tours.functions";
import { BusSeatMap2D } from "@/components/tourism/groups/bus-seat-map-2d";
import {
  buildFallbackSnapshotFromLegacySeats,
  formatHoldCountdown,
  type SeatPricingPolicy,
  type SeatReservationRecord,
  type VehicleLayoutSnapshot,
} from "@/lib/tourism/bus-seat-engine";
import {
  confirmGroupTourCheckoutPaymentFn,
  holdGroupTourSeatsFn,
  listGroupTourSeatReservationsFn,
  releaseGroupTourSeatHoldFn,
} from "@/services/group-tour-seats-and-closing.functions";

interface SmartTravelBookingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tourId: string;
  tourTitle: string;
  destination: string;
  basePriceCents: number;
  allowSharedRooms?: boolean;
  singleSupplementCents?: number;
  maxInstallments?: number;
  applyDepositRule?: boolean;
  depositPercent?: number;
  fullPaymentBeforeDeparture?: boolean;
  departureDate?: string | null;
  seats?: BusSeatDTO[];
  layoutSnapshot?: VehicleLayoutSnapshot | null;
  pricingPolicy?: Partial<SeatPricingPolicy> | null;
  onSuccess?: (result: any) => void;
}

export function SmartTravelBookingModal({
  open,
  onOpenChange,
  tourId,
  tourTitle,
  destination,
  basePriceCents,
  allowSharedRooms = true,
  singleSupplementCents = 0,
  maxInstallments = 12,
  applyDepositRule = false,
  depositPercent = 0,
  fullPaymentBeforeDeparture = false,
  departureDate = null,
  seats = [],
  layoutSnapshot = null,
  pricingPolicy = null,
  onSuccess,
}: SmartTravelBookingModalProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 1. Passageiros
  const [adultsCount, setAdultsCount] = useState(1);
  const [childrenCount, setChildrenCount] = useState(0);
  const [childrenAges, setChildrenAges] = useState<number[]>([]);

  // 2. Acomodação
  const [roomPreference, setRoomPreference] = useState<
    "single" | "shared" | "double_couple" | "double_twin" | "triple" | "quadruple"
  >(allowSharedRooms && adultsCount === 1 ? "shared" : "double_couple");

  // 3. Poltronas + Hold Atômico 15min
  const [selectedSeats, setSelectedSeats] = useState<number[]>([]);
  const [selectedSeatFees, setSelectedSeatFees] = useState<Record<number, number>>({});
  const [liveReservations, setLiveReservations] = useState<SeatReservationRecord[]>([]);
  const [holdSessionToken] = useState<string>(() =>
    typeof globalThis !== "undefined" && globalThis.crypto?.randomUUID
      ? globalThis.crypto.randomUUID()
      : `hold-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  const [holdExpiresAt, setHoldExpiresAt] = useState<string | null>(null);
  const [isHoldingSeats, setIsHoldingSeats] = useState(false);
  const [ownHeldSeats, setOwnHeldSeats] = useState<number[]>([]);
  const [holdClockMs, setHoldClockMs] = useState<number>(() => Date.now());
  const [bookingResult, setBookingResult] = useState<any>(null);

  const activeHoldTimer = useMemo(
    () => formatHoldCountdown(holdExpiresAt, holdClockMs),
    [holdExpiresAt, holdClockMs],
  );

  // Cronômetro em tempo real do hold de 15min nas etapas 3, 4 e 5 + auto-expiração
  useEffect(() => {
    if (!open || !holdExpiresAt || bookingResult) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setHoldClockMs(now);
      const exp = Date.parse(holdExpiresAt);
      if (Number.isFinite(exp) && exp <= now) {
        setHoldExpiresAt(null);
        setOwnHeldSeats([]);
        toast.warning("O tempo limite de reserva das poltronas expirou. Selecione novamente.");
        if (step > 3) setStep(3);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, holdExpiresAt, bookingResult, step]);

  // Libera hold ativo ao fechar/cancelar modal sem finalizar reserva
  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && holdExpiresAt && !bookingResult && tourId) {
      void releaseGroupTourSeatHoldFn({
        data: { tourId, holdSessionToken },
      }).catch(() => {});
      setHoldExpiresAt(null);
      setOwnHeldSeats([]);
    }
    onOpenChange(nextOpen);
  };

  useEffect(() => {
    if (!open || !tourId) return;
    let active = true;
    const fetchLive = () => {
      listGroupTourSeatReservationsFn({ data: { tourId, scope: "public" } })
        .then((res) => {
          if (active) setLiveReservations(res.reservations || []);
        })
        .catch(() => {});
    };
    fetchLive();
    const poll = step === 3 ? window.setInterval(fetchLive, 15000) : null;
    return () => {
      active = false;
      if (poll) window.clearInterval(poll);
    };
  }, [open, tourId, step]);

  const resolvedLayout = useMemo(() => {
    if (layoutSnapshot && Array.isArray(layoutSnapshot.seat_map) && layoutSnapshot.seat_map.length > 0) {
      return layoutSnapshot;
    }
    return buildFallbackSnapshotFromLegacySeats(seats);
  }, [layoutSnapshot, seats]);

  const hasSeatMap = seats.length > 0 || resolvedLayout.seat_map.length > 0;

  const mergedPublicReservations = useMemo(() => {
    const bySeat = new Map<number, SeatReservationRecord>();
    for (const r of liveReservations) {
      // Não bloquear as próprias poltronas em hold ao voltar para a etapa 3
      if (r.status === "held" && ownHeldSeats.includes(r.seat_number)) {
        continue;
      }
      bySeat.set(r.seat_number, r);
    }
    for (const s of seats) {
      if (s.status === "reserved" && !bySeat.has(s.seat_number)) {
        bySeat.set(s.seat_number, {
          id: `legacy-${s.seat_number}`,
          seat_number: s.seat_number,
          seat_label: `P-${String(s.seat_number).padStart(2, "0")}`,
          deck: s.floor || 1,
          seat_fee_cents: 0,
          package_price_cents: basePriceCents,
          total_amount_cents: basePriceCents,
          amount_paid_cents: 0,
          status: "confirmed",
          payment_status: "paid",
          booking_source: "online_checkout",
        });
      }
    }
    return Array.from(bySeat.values());
  }, [liveReservations, seats, basePriceCents]);

  // 4. Contato & Delegação
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactDoc, setContactDoc] = useState("");
  const [delegateForms, setDelegateForms] = useState(false);

  // 5. Forma de Pagamento
  const [paymentMethod, setPaymentMethod] = useState<"pix" | "credit_card" | "carne" | "whatsapp">("pix");
  const hasDepositOption = Boolean(applyDepositRule && depositPercent > 0);
  const [paymentMode, setPaymentMode] = useState<"deposit" | "full">(hasDepositOption ? "deposit" : "full");

  const totalPax = adultsCount + childrenCount;

  // Atualização defensiva de idades de crianças
  const handleChildrenCountChange = (delta: number) => {
    const next = Math.max(0, Math.min(6, childrenCount + delta));
    setChildrenCount(next);
    if (next > childrenAges.length) {
      setChildrenAges([...childrenAges, 5]);
    } else if (next < childrenAges.length) {
      setChildrenAges(childrenAges.slice(0, next));
    }
  };

  const handleChildAgeChange = (index: number, age: number) => {
    const next = [...childrenAges];
    next[index] = Math.max(0, Math.min(17, age));
    setChildrenAges(next);
  };

  // Cálculo de assentos selecionados (com taxa opcional por poltrona)
  const handleToggleSeat = (seatNum: number, status: string, feeCents: number = 0) => {
    if (status !== "free") return;
    if (selectedSeats.includes(seatNum)) {
      setSelectedSeats(selectedSeats.filter((s) => s !== seatNum));
      setSelectedSeatFees((prev) => {
        const next = { ...prev };
        delete next[seatNum];
        return next;
      });
    } else {
      if (selectedSeats.length >= totalPax) {
        toast.info(`Você já selecionou ${totalPax} assento(s) para os passageiros.`);
        return;
      }
      setSelectedSeats([...selectedSeats, seatNum]);
      setSelectedSeatFees((prev) => ({ ...prev, [seatNum]: feeCents }));
    }
  };

  const seatFeesTotalCents = useMemo(
    () => selectedSeats.reduce((sum, s) => sum + (selectedSeatFees[s] || 0), 0),
    [selectedSeats, selectedSeatFees],
  );

  // Preço Total
  const basePathPrice = () => {
    // Criança de colo (0 a 4 anos) tem gratuidade em roteiros padrão Waesy
    const payingPax = adultsCount + childrenAges.filter((age) => age >= 5).length;
    return payingPax * basePriceCents;
  };

  const singleSupplementTotal = () => {
    if (adultsCount === 1 && childrenCount === 0 && roomPreference === "single") {
      return singleSupplementCents;
    }
    return 0;
  };

  const totalCents = basePathPrice() + singleSupplementTotal() + seatFeesTotalCents;
  const depositPlan = calcDepositAndBalancePlan({
    totalCents,
    depositPercent: hasDepositOption && paymentMode === "deposit" ? depositPercent : 0,
    applyDepositRule: hasDepositOption && paymentMode === "deposit",
    fullPaymentBeforeDeparture,
    departureDate,
  });

  // Validação do Passo
  const canProceed = useMemo(() => {
    if (step === 1) return adultsCount >= 1;
    if (step === 2) return Boolean(roomPreference);
    if (step === 3) return selectedSeats.length === totalPax;
    if (step === 4) return contactName.trim().length >= 3 && contactDoc.trim().length >= 5;
    return true;
  }, [step, adultsCount, totalPax, roomPreference, selectedSeats.length, contactName, contactDoc]);

  // Submissão Final
  const handleConfirmBooking = async () => {
    if (!contactName || !contactDoc) {
      toast.error("Informe seu nome completo e documento.");
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await bookGroupTourReservation({
        data: {
          tourId,
          primaryContact: { name: contactName, email: contactEmail || "", phone: contactPhone || "", document: contactDoc || undefined },
          adultsCount,
          childrenCount,
          childrenAges,
          roomPreference,
          selectedSeats,
          delegateCompanionForms: delegateForms,
          paymentMethod,
          paymentMode: hasDepositOption ? paymentMode : "full",
        },
      });

      if (!res.success) {
        throw new Error(res.message || "Falha ao processar reserva");
      }

      // Fecha o ciclo E2E: confirma o hold de 15min quando houver transação verificada server-side ou política sem pagamento prévio
      let issuedSeatVouchers: Array<{ seatNumber: number; voucherCode: string; passengerName: string }> = [];
      if (selectedSeats.length > 0 && holdExpiresAt) {
        try {
          const conf = await confirmGroupTourCheckoutPaymentFn({
            data: {
              tourId,
              holdSessionToken,
              paymentMethod,
              paymentTransactionId: (res as any)?.paymentTransactionId || null,
              passengers: selectedSeats.map((seatNumber, idx) => ({
                seatNumber,
                name: idx === 0 ? contactName.trim() : `${contactName.trim()} (Acomp. ${idx})`,
                document: idx === 0 ? contactDoc.trim() : null,
                phone: idx === 0 ? contactPhone.trim() || null : null,
                email: idx === 0 ? contactEmail.trim() || null : null,
              })),
            },
          });
          issuedSeatVouchers = conf.vouchers || [];
        } catch (confErr: any) {
          console.warn("[SmartTravelBookingModal] Confirmação do hold pendente de pagamento:", confErr?.message);
        }
      }

      setHoldExpiresAt(null);
      setOwnHeldSeats([]);
      setBookingResult({ ...res, seatVouchers: issuedSeatVouchers });
      toast.success("Reserva realizada com sucesso!");
      if (onSuccess) onSuccess(res);
    } catch (err: any) {
      toast.error(err.message || "Erro ao efetuar reserva");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent size="lg" className="max-h-screen overflow-y-auto pt-safe-modal">
        <DialogHeader>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-2xs text-primary font-bold uppercase tracking-wider">
              <Bed className="size-3.5" /> Reserva de Viagem
            </div>
            {activeHoldTimer && !bookingResult && step >= 3 && (
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-warning/15 border border-warning/40 text-warning-strong text-xs font-mono font-bold">
                <Clock className="size-3.5 shrink-0" />
                <span>Poltronas reservadas: {activeHoldTimer.label}</span>
              </div>
            )}
          </div>
          <DialogTitle className="text-lg font-bold">{tourTitle}</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Destino: {destination} • Seleção dinâmica de quartos, poltronas e delegação
          </DialogDescription>
        </DialogHeader>

        {/* FEEDBACK DE SUCESSO / PÓS-COMPRA */}
        {bookingResult ? (
          <div className="py-6 space-y-4">
            <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-center space-y-2">
              <CheckCircle2 className="size-10 text-emerald-600 mx-auto" />
              <h3 className="text-sm font-bold text-foreground">Reserva Confirmada!</h3>
              <p className="text-xs text-muted-foreground">
                Inscrição registrada. Código da reserva:{" "}
                <span className="font-mono font-bold text-foreground">
                  {bookingResult.reservationCode || bookingResult.invoiceToken}
                </span>
              </p>
            </div>

            {bookingResult.companionTokens && bookingResult.companionTokens.length > 0 && (
              <div className="p-4 rounded-lg bg-muted/40 border border-border space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                  <Share2 className="size-4 text-primary" />
                  Links Individuais dos Acompanhantes
                </div>
                <p className="text-2xs text-muted-foreground">
                  Compartilhe cada link abaixo com seus acompanhantes para que eles preencham seus dados de RG, CPF e emergência:
                </p>
                <div className="space-y-2">
                  {bookingResult.companionTokens.map((item: any, idx: number) => {
                    const tokenValue = typeof item === "string" ? item : item?.token;
                    const url = `${typeof window !== "undefined" ? window.location.origin : ""}/m/excursao/${tokenValue}`;
                    return (
                      <div
                        key={tokenValue || idx}
                        className="flex items-center justify-between p-2 rounded-md bg-background border border-border text-xs"
                      >
                        <span className="font-medium text-foreground truncate pr-2">
                          Passageiro #{idx + 2} (Acompanhante)
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => {
                            navigator.clipboard.writeText(url);
                            toast.success("Link do acompanhante copiado!");
                          }}
                          className="h-11 min-h-11 px-3 text-2xs font-bold gap-1 shrink-0 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        >
                          <LinkIcon className="size-3" /> Copiar
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="p-4 rounded-lg bg-card border border-border/70 flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Valor Total Contratado:</span>
              <span className="text-xl font-bold font-mono text-primary">{formatMoney(totalCents)}</span>
            </div>

            <Button
              type="button"
              onClick={() => {
                setBookingResult(null);
                onOpenChange(false);
              }}
              className="h-11 min-h-11 px-6 text-xs font-bold w-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              Concluir
            </Button>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Navegador de Passos */}
            <div className="flex items-center justify-between border-b border-border pb-3 text-xs font-semibold text-muted-foreground">
              <button
                type="button"
                onClick={() => setStep(1)}
                className={`flex items-center gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring rounded-sm ${step === 1 ? "text-primary font-bold" : ""}`}
              >
                <Users className="size-4" /> 1. Viajantes
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className={`flex items-center gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring rounded-sm ${step === 2 ? "text-primary font-bold" : ""}`}
              >
                <Bed className="size-4" /> 2. Quarto
              </button>
              {seats.length > 0 && (
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className={`flex items-center gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring rounded-sm ${step === 3 ? "text-primary font-bold" : ""}`}
                >
                  <Bus className="size-4" /> 3. Assentos
                </button>
              )}
              <button
                type="button"
                onClick={() => setStep(4)}
                className={`flex items-center gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring rounded-sm ${step === 4 ? "text-primary font-bold" : ""}`}
              >
                <CreditCard className="size-4" /> 4. Contato
              </button>
              <button
                type="button"
                onClick={() => setStep(5)}
                className={`flex items-center gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring rounded-sm ${step === 5 ? "text-primary font-bold" : ""}`}
              >
                <DollarSign className="size-4" /> 5. Pagamento
              </button>
            </div>

            {/* PASSO 1: VIAJANTES & IDADES */}
            {step === 1 && (
              <div className="space-y-4">
                <div className="p-4 rounded-lg border border-border bg-card space-y-4">
                  {/* Adultos */}
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold text-foreground">Adultos</div>
                      <div className="text-2xs text-muted-foreground">A partir de 12 anos</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        size="iconSm"
                        className="size-11 min-h-11 sm:size-9 sm:min-h-9 rounded-lg border-border/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        disabled={adultsCount <= 1}
                        onClick={() => setAdultsCount(Math.max(1, adultsCount - 1))}
                      >
                        <Minus className="size-4" />
                      </Button>
                      <span className="font-bold text-sm min-w-6 text-center">{adultsCount}</span>
                      <Button
                        type="button"
                        variant="outline"
                        size="iconSm"
                        className="size-11 min-h-11 sm:size-9 sm:min-h-9 rounded-lg border-border/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        disabled={adultsCount >= 10}
                        onClick={() => setAdultsCount(adultsCount + 1)}
                      >
                        <Plus className="size-4" />
                      </Button>
                    </div>
                  </div>

                  {/* Crianças */}
                  <div className="flex items-center justify-between border-t border-border pt-4">
                    <div>
                      <div className="text-xs font-bold text-foreground">Crianças</div>
                      <div className="text-2xs text-muted-foreground">De 0 a 11 anos</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        size="iconSm"
                        className="size-11 min-h-11 sm:size-9 sm:min-h-9 rounded-lg border-border/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        disabled={childrenCount <= 0}
                        onClick={() => handleChildrenCountChange(-1)}
                      >
                        <Minus className="size-4" />
                      </Button>
                      <span className="font-bold text-sm min-w-6 text-center">{childrenCount}</span>
                      <Button
                        type="button"
                        variant="outline"
                        size="iconSm"
                        className="size-11 min-h-11 sm:size-9 sm:min-h-9 rounded-lg border-border/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        disabled={childrenCount >= 6}
                        onClick={() => handleChildrenCountChange(1)}
                      >
                        <Plus className="size-4" />
                      </Button>
                    </div>
                  </div>

                  {/* Detalhe de idades das crianças */}
                  {childrenCount > 0 && (
                    <div className="border-t border-border pt-4 space-y-2">
                      <Label className="text-2xs font-bold uppercase tracking-wider text-muted-foreground">
                        Informe as idades das crianças na data da viagem:
                      </Label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {childrenAges.map((age, i) => (
                          <div key={i} className="flex flex-col gap-2 p-2 rounded-md bg-muted/30">
                            <Label
                              htmlFor={`booking-child-age-${i}`}
                              className="text-2xs font-semibold text-muted-foreground whitespace-nowrap"
                            >
                              Criança #{i + 1}
                            </Label>
                            <Select
                              value={String(Math.max(0, Math.min(11, Number(age) || 0)))}
                              onValueChange={(v) => handleChildAgeChange(i, Number(v))}
                            >
                              <SelectTrigger
                                id={`booking-child-age-${i}`}
                                aria-label={`Idade da criança ${i + 1}`}
                                className="h-11 min-h-11 text-xs font-bold bg-background"
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {Array.from({ length: 12 }, (_, idxAge) => (
                                  <SelectItem key={idxAge} value={String(idxAge)}>
                                    {idxAge === 0 ? "Colo (< 1 ano)" : `${idxAge} anos`}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        ))}
                      </div>
                      <p className="text-3xs text-muted-foreground">
                        * Crianças até 4 anos viajam no colo sem cobrança de pacote de acordo com a política do roteiro.
                      </p>
                    </div>
                  )}

                  {(adultsCount !== 2 || childrenCount > 0) && (
                    <div className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs text-foreground" role="note">
                      <span className="font-semibold">Base Tarifária Dupla (2 adultos):</span>{" "}
                      alterações na quantidade de adultos ou inclusão de crianças passam por cotação e atualização de valor pela agência para seu aceite.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* PASSO 2: CONFIGURAÇÃO DE QUARTO & QUARTO COMPARTILHADO */}
            {step === 2 && (
              <div className="space-y-4">
                <div className="text-xs text-muted-foreground">
                  Escolha como prefere a sua acomodação durante o roteiro:
                </div>

                <RadioGroup
                  value={roomPreference}
                  onValueChange={(val: any) => setRoomPreference(val)}
                  className="space-y-3"
                >
                  {allowSharedRooms && adultsCount === 1 && (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setRoomPreference("shared")}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setRoomPreference("shared");
                        }
                      }}
                      className={`p-4 rounded-lg border transition-colors cursor-pointer space-y-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                        roomPreference === "shared"
                          ? "border-emerald-500 bg-emerald-500/5"
                          : "border-border hover:bg-muted/30"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-foreground flex items-center gap-2">
                          <RadioGroupItem value="shared" id="room-shared" />
                          <Bed className="size-4 text-emerald-600" />
                          Quarto Compartilhado do Grupo (Sem Adicional Single)
                        </span>
                        <Badge className="bg-emerald-600 text-primary-foreground text-2xs">Econômico</Badge>
                      </div>
                      <p className="text-2xs text-muted-foreground pl-6">
                        Você viaja sozinho e divide o quarto com outro passageiro solo do mesmo gênero (ou separado pela agência). Isento de taxa single!
                      </p>
                    </div>
                  )}

                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setRoomPreference("single")}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setRoomPreference("single");
                      }
                    }}
                    className={`p-4 rounded-lg border transition-colors cursor-pointer space-y-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                      roomPreference === "single"
                        ? "border-primary bg-primary/5"
                        : "border-border hover:bg-muted/30"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground flex items-center gap-2">
                        <RadioGroupItem value="single" id="room-single" />
                        Quarto Individual Privativo (Single)
                      </span>
                      {singleSupplementCents > 0 && (
                        <span className="text-xs font-mono font-bold text-primary">
                          +{formatMoney(singleSupplementCents)}
                        </span>
                      )}
                    </div>
                    <p className="text-2xs text-muted-foreground pl-6">
                      Quarto exclusivo só para você durante toda a viagem.
                    </p>
                  </div>

                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setRoomPreference("double_couple")}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setRoomPreference("double_couple");
                      }
                    }}
                    className={`p-4 rounded-lg border transition-colors cursor-pointer space-y-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                      roomPreference === "double_couple"
                        ? "border-primary bg-primary/5"
                        : "border-border hover:bg-muted/30"
                    }`}
                  >
                    <span className="text-xs font-bold text-foreground flex items-center gap-2">
                      <RadioGroupItem value="double_couple" id="room-couple" />
                      Quarto Duplo Casal (1 Cama de Casal)
                    </span>
                  </div>

                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setRoomPreference("double_twin")}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setRoomPreference("double_twin");
                      }
                    }}
                    className={`p-4 rounded-lg border transition-colors cursor-pointer space-y-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                      roomPreference === "double_twin"
                        ? "border-primary bg-primary/5"
                        : "border-border hover:bg-muted/30"
                    }`}
                  >
                    <span className="text-xs font-bold text-foreground flex items-center gap-2">
                      <RadioGroupItem value="double_twin" id="room-twin" />
                      Quarto Duplo Solteiro (2 Camas Separadas)
                    </span>
                  </div>

                  {totalPax >= 3 && (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setRoomPreference("triple")}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setRoomPreference("triple");
                        }
                      }}
                      className={`p-4 rounded-lg border transition-colors cursor-pointer space-y-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                        roomPreference === "triple"
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-muted/30"
                      }`}
                    >
                      <span className="text-xs font-bold text-foreground flex items-center gap-2">
                        <RadioGroupItem value="triple" id="room-triple" />
                        Quarto Triplo / Familiar
                      </span>
                    </div>
                  )}
                </RadioGroup>
              </div>
            )}

            {/* PASSO 3: MAPA 2D DE ASSENTOS RODOVIÁRIOS */}
            {step === 3 && (seats.length > 0 || resolvedLayout.seat_map.length > 0) && (
              <div className="space-y-4">
                <BusSeatMap2D
                  layout={resolvedLayout}
                  reservations={mergedPublicReservations}
                  mode="checkout"
                  viewerRole="public"
                  pricingPolicy={pricingPolicy}
                  selectedSeatNumbers={selectedSeats}
                  maxSelectable={totalPax}
                  activeHoldExpiresAt={holdExpiresAt}
                  onToggleSeat={(seatNum, _cell, feeCents) =>
                    handleToggleSeat(seatNum, "free", feeCents)
                  }
                />
                {seatFeesTotalCents > 0 && (
                  <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-primary/5 border border-primary/20 text-xs">
                    <span className="font-semibold text-foreground">
                      Taxa de marcação de poltrona ({selectedSeats.length}x)
                    </span>
                    <strong className="font-mono text-primary">
                      +{formatMoney(seatFeesTotalCents)}
                    </strong>
                  </div>
                )}
              </div>
            )}

            {/* PASSO 4: DADOS DO PAGADOR PRINCIPAL & DELEGAÇÃO */}
            {step === 4 && (
              <div className="space-y-4">
                <div className="p-4 rounded-lg border border-border bg-card space-y-3">
                  <div className="text-xs font-bold text-foreground flex items-center gap-2">
                    <ShieldCheck className="size-4 text-primary" />
                    Dados do Pagador / Contratante Principal
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="contact-name" className="text-2xs font-semibold">Nome Completo *</Label>
                      <Input
                        id="contact-name"
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="Ex: Carlos Silva"
                        className="h-10 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="contact-doc" className="text-2xs font-semibold">CPF / Passaporte *</Label>
                      <Input
                        id="contact-doc"
                        value={contactDoc}
                        onChange={(e) => setContactDoc(e.target.value)}
                        placeholder="000.000.000-00"
                        className="h-10 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="contact-phone" className="text-2xs font-semibold">WhatsApp / Telefone</Label>
                      <Input
                        id="contact-phone"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        placeholder="(00) 00000-0000"
                        className="h-10 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="contact-email" className="text-2xs font-semibold">E-mail</Label>
                      <Input
                        id="contact-email"
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="carlos@email.com"
                        className="h-10 text-xs"
                      />
                    </div>
                  </div>
                </div>

                {totalPax > 1 && (
                  <div className="p-4 rounded-lg bg-muted/40 border border-border/70 space-y-2">
                    <div className="flex items-start gap-3">
                      <Checkbox
                        id="delegate-forms"
                        checked={delegateForms}
                        onCheckedChange={(c) => setDelegateForms(Boolean(c))}
                        className="mt-1"
                      />
                      <label htmlFor="delegate-forms" className="text-xs text-foreground cursor-pointer select-none space-y-1 block">
                        <span className="font-bold flex items-center gap-2">
                          <Share2 className="size-3.5 text-primary" />
                          Gerar links individuais de preenchimento para acompanhantes
                        </span>
                        <p className="text-2xs text-muted-foreground leading-relaxed">
                          Você paga pelo pacote completo e o sistema gera links para cada acompanhante preencher seus próprios documentos, contatos de emergência e restrições alimentares.
                        </p>
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* PASSO 5: FORMAS DE PAGAMENTO & RESUMO */}
            {step === 5 && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold text-foreground">Forma de Pagamento</Label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setPaymentMethod("pix")}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setPaymentMethod("pix");
                        }
                      }}
                      className={`p-3 rounded-lg border transition-colors cursor-pointer text-center space-y-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                        paymentMethod === "pix" ? "border-emerald-500 bg-emerald-500/5" : "border-border hover:bg-muted/30"
                      }`}
                    >
                      <QrCode className="size-5 mx-auto text-emerald-600" />
                      <span className="text-xs font-bold block">PIX Instantâneo</span>
                      <span className="text-2xs text-emerald-600 font-semibold block">Aprovação imediata</span>
                    </div>

                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setPaymentMethod("credit_card")}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setPaymentMethod("credit_card");
                        }
                      }}
                      className={`p-3 rounded-lg border transition-colors cursor-pointer text-center space-y-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                        paymentMethod === "credit_card" ? "border-primary bg-primary/5" : "border-border hover:bg-muted/30"
                      }`}
                    >
                      <CreditCard className="size-5 mx-auto text-primary" />
                      <span className="text-xs font-bold block">Cartão de Crédito</span>
                      <span className="text-2xs text-muted-foreground block">
                        Até {Math.min(36, Math.max(1, Number(maxInstallments) || 12))}x
                      </span>
                    </div>

                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setPaymentMethod("carne")}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setPaymentMethod("carne");
                        }
                      }}
                      className={`p-3 rounded-lg border transition-colors cursor-pointer text-center space-y-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                        paymentMethod === "carne" ? "border-warning bg-warning/5" : "border-border hover:bg-muted/30"
                      }`}
                    >
                      <Calendar className="size-5 mx-auto text-warning-strong" />
                      <span className="text-xs font-bold block">Carnê da Viagem</span>
                      <span className="text-2xs text-muted-foreground block">Até o embarque</span>
                    </div>
                  </div>
                </div>

                {hasDepositOption && (
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-foreground">Condição de Entrada e Saldo</Label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setPaymentMode("deposit")}
                        className={`p-3 rounded-lg border text-left transition-colors cursor-pointer min-h-11 focus-visible:ring-2 focus-visible:ring-ring ${
                          paymentMode === "deposit" ? "border-primary bg-primary/5" : "border-border hover:bg-muted/30"
                        }`}
                      >
                        <span className="text-xs font-bold block text-foreground">Sinal Antecipado ({depositPercent}%) + Saldo</span>
                        <span className="text-2xs text-muted-foreground block">
                          Entrada agora e saldo {fullPaymentBeforeDeparture ? "até a data do embarque" : "combinado"}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMode("full")}
                        className={`p-3 rounded-lg border text-left transition-colors cursor-pointer min-h-11 focus-visible:ring-2 focus-visible:ring-ring ${
                          paymentMode === "full" ? "border-primary bg-primary/5" : "border-border hover:bg-muted/30"
                        }`}
                      >
                        <span className="text-xs font-bold block text-foreground">Pagamento Integral (100%)</span>
                        <span className="text-2xs text-muted-foreground block">Quitação total imediata</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Resumo da Contratação */}
                <div className="p-4 rounded-lg bg-card border border-border/80 space-y-2 text-xs">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Pacote ({totalPax} passageiro(s)):</span>
                    <span className="font-mono font-medium">{formatMoney(basePathPrice())}</span>
                  </div>
                  {singleSupplementTotal() > 0 && (
                    <div className="flex justify-between text-muted-foreground">
                      <span>Suplemento Quarto Individual (Single):</span>
                      <span className="font-mono font-medium text-primary">+{formatMoney(singleSupplementTotal())}</span>
                    </div>
                  )}
                  {seatFeesTotalCents > 0 && (
                    <div className="flex justify-between text-muted-foreground">
                      <span>Taxa de Marcação de Poltrona ({selectedSeats.length}x):</span>
                      <span className="font-mono font-medium text-primary">+{formatMoney(seatFeesTotalCents)}</span>
                    </div>
                  )}
                  {roomPreference === "shared" && (
                    <div className="flex justify-between text-emerald-600 font-medium">
                      <span>Quarto Compartilhado Solicitado:</span>
                      <span>Isenção de Taxa Single</span>
                    </div>
                  )}
                  {hasDepositOption && paymentMode === "deposit" && (
                    <>
                      <div className="flex justify-between text-primary font-semibold border-t border-border/50 pt-2">
                        <span>Entrada / Sinal ({depositPlan.depositPercent}%):</span>
                        <span className="font-mono">{formatMoney(depositPlan.depositCents)}</span>
                      </div>
                      <div className="flex justify-between text-muted-foreground">
                        <span>Saldo Restante{fullPaymentBeforeDeparture ? " (até o embarque)" : ""}:</span>
                        <span className="font-mono font-medium text-foreground">{formatMoney(depositPlan.balanceCents)}</span>
                      </div>
                    </>
                  )}
                  <div className="border-t border-border pt-2 flex justify-between font-bold text-sm">
                    <span className="text-foreground">Total da Viagem:</span>
                    <span className="font-mono text-primary">{formatMoney(depositPlan.summedTotalCents)}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Navegação Inferior */}
            <DialogFooter className="flex items-center justify-between sm:justify-between pt-2 border-t border-border">
              {step > 1 ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    if (step === 4 && !hasSeatMap) {
                      setStep(2);
                    } else {
                      setStep((step - 1) as any);
                    }
                  }}
                  className="h-11 min-h-11 px-4 text-xs font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  Voltar
                </Button>
              ) : (
                <div />
              )}

              {step < 5 ? (
                <Button
                  type="button"
                  disabled={!canProceed || isHoldingSeats}
                  onClick={async () => {
                    if (step === 2 && !hasSeatMap) {
                      setStep(4);
                      return;
                    }
                    if (step === 3 && selectedSeats.length > 0 && tourId) {
                      try {
                        setIsHoldingSeats(true);
                        const holdRes = await holdGroupTourSeatsFn({
                          data: {
                            tourId,
                            seatNumbers: selectedSeats,
                            holdSessionToken,
                            holdMinutes: pricingPolicy?.seat_hold_minutes || 15,
                          },
                        });
                        if (!holdRes.success) {
                          toast.error(
                            `Poltrona(s) ${holdRes.conflictSeats.map((s) => `P-${String(s).padStart(2, "0")}`).join(", ")} acabaram de ser reservadas. Escolha outra.`,
                          );
                          const refreshed = await listGroupTourSeatReservationsFn({
                            data: { tourId, scope: "public" },
                          }).catch(() => null);
                          if (refreshed) setLiveReservations(refreshed.reservations || []);
                          return;
                        }
                        if (holdRes.holdExpiresAt) {
                          setHoldExpiresAt(holdRes.holdExpiresAt);
                          setOwnHeldSeats([...selectedSeats]);
                          toast.success(
                            `Poltrona(s) bloqueada(s) por ${holdRes.holdMinutes} minutos para efetivar o pagamento.`,
                          );
                        }
                      } catch (holdErr: any) {
                        toast.error(
                          holdErr?.message || "Não foi possível reservar temporariamente as poltronas. Tente novamente.",
                        );
                        return;
                      } finally {
                        setIsHoldingSeats(false);
                      }
                    }
                    setStep((step + 1) as any);
                  }}
                  className="h-11 min-h-11 px-6 text-xs font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  {isHoldingSeats ? "Bloqueando poltronas..." : "Avançar"}
                </Button>
              ) : (
                <Button
                  type="button"
                  disabled={isSubmitting || !contactName || !contactDoc}
                  onClick={handleConfirmBooking}
                  className="h-11 min-h-11 px-6 text-xs font-bold bg-primary text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin motion-reduce:animate-none mr-2" />
                      Processando...
                    </>
                  ) : (
                    "Confirmar e Reservar"
                  )}
                </Button>
              )}
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
