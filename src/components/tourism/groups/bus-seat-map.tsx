import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { BusSeatDTO } from "@/services/group-tours.functions";
import type { SeatCell } from "@/services/vehicle-layouts.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, Eye, Loader2, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { formatMoney, parseReaisToCents } from "@/lib/money";
import { BusSeatMap2D } from "./bus-seat-map-2d";
import { GroupTourVoucherDialog } from "./group-tour-workspace-panels";
import {
  GroupTourPassenger360Dialog,
  type Passenger360FormState,
  type Passenger360TenderDraft,
} from "./group-tour-passenger-360-dialog";
import { normalizePaymentMethod, summarizeTenders, validateTenders, type PaymentTender } from "@/lib/payments/tender";
import {
  buildFallbackSnapshotFromLegacySeats,
  computeDocumentValidityStatus,
  resolveSeatFeeCents,
  type SeatPricingPolicy,
  type SeatReservationRecord,
  type SeatViewerRole,
  type TransportMode,
  type VehicleLayoutSnapshot,
} from "@/lib/tourism/bus-seat-engine";
import {
  cancelGroupTourSeatReservationFn,
  createManualSeatReservationFn,
  listGroupTourSeatReservationsFn,
} from "@/services/group-tour-seats-and-closing.functions";

interface BusSeatMapProps {
  tourId?: string;
  tourTitle?: string;
  destination?: string;
  departureDate?: string | null;
  departureTime?: string | null;
  returnDate?: string | null;
  transportMode?: TransportMode;
  priceCents?: number;
  seats: BusSeatDTO[];
  layoutSnapshot?: VehicleLayoutSnapshot | null;
  pricingPolicy?: Partial<SeatPricingPolicy> | null;
  viewerRole?: SeatViewerRole;
  onSeatsChange: (updatedSeats: BusSeatDTO[]) => void;
  readOnly?: boolean;
  toolbarAction?: React.ReactNode;
}

export function BusSeatMap({
  tourId,
  tourTitle = "Excursão",
  destination = "",
  departureDate = null,
  departureTime = null,
  returnDate = null,
  transportMode = "bus",
  priceCents = 0,
  seats,
  layoutSnapshot,
  pricingPolicy,
  viewerRole = "manager",
  onSeatsChange,
  readOnly = false,
  toolbarAction,
}: BusSeatMapProps) {
  const [serverReservations, setServerReservations] = useState<SeatReservationRecord[]>([]);
  const [effectiveRole, setEffectiveRole] = useState<SeatViewerRole>(viewerRole);
  const [loadingServer, setLoadingServer] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [seatSearch, setSeatSearch] = useState("");
  const [seatFilter, setSeatFilter] = useState<"all" | "occupied" | "free" | "doc_alert" | "pending_pay">("all");
  const [focusedSeatNum, setFocusedSeatNum] = useState<number | null>(null);
  const [showFreeSeats, setShowFreeSeats] = useState(false);

  // Modal 360° de Reserva / Documentos / WhatsApp
  const [selectedSeatNum, setSelectedSeatNum] = useState<number | null>(null);
  const [selectedCell, setSelectedCell] = useState<SeatCell | null>(null);
  const [selectedReservation, setSelectedReservation] = useState<SeatReservationRecord | null>(null);
  const [selectedFeeCents, setSelectedFeeCents] = useState(0);

  const [passengerName, setPassengerName] = useState("");
  const [passengerDoc, setPassengerDoc] = useState("");
  const [passengerPhone, setPassengerPhone] = useState("");
  const [passengerEmail, setPassengerEmail] = useState("");
  const [passengerBirthDate, setPassengerBirthDate] = useState("");
  const [documentType, setDocumentType] = useState("rg");
  const [documentExpiry, setDocumentExpiry] = useState("");
  const [documentStatus, setDocumentStatus] = useState<"missing" | "valid" | "warning_6m" | "expired">("missing");
  const [boardingPoint, setBoardingPoint] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"pix" | "credit_card" | "cash" | "carne">("pix");
  const [paymentStatus, setPaymentStatus] = useState<"paid" | "deposit_paid" | "pending">("paid");
  const [amountPaidReais, setAmountPaidReais] = useState("");
  const [tenders, setTenders] = useState<Passenger360TenderDraft[]>([]);
  const [chargeSeatFee, setChargeSeatFee] = useState(true);
  const [syncWithCentralCash, setSyncWithCentralCash] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Modal de Voucher emitido
  const [activeVoucher, setActiveVoucher] = useState<any>(null);

  const loadServerReservations = useCallback(async () => {
    if (!tourId) return;
    try {
      setLoadingServer(true);
      setServerError(null);
      const res = await listGroupTourSeatReservationsFn({
        data: { tourId, scope: "workspace" },
      });
      setServerReservations(res.reservations || []);
      setEffectiveRole(res.viewerRole);
    } catch (err: any) {
      setServerError(err?.message || "Não foi possível sincronizar as reservas de poltronas.");
    } finally {
      setLoadingServer(false);
    }
  }, [tourId]);

  useEffect(() => {
    void loadServerReservations();
  }, [loadServerReservations]);

  // Snapshot 2D efetivo: usa snapshot real da frota ou converte assentos legados
  const resolvedLayout: VehicleLayoutSnapshot = useMemo(() => {
    if (layoutSnapshot && Array.isArray(layoutSnapshot.seat_map) && layoutSnapshot.seat_map.length > 0) {
      return layoutSnapshot;
    }
    return buildFallbackSnapshotFromLegacySeats(seats);
  }, [layoutSnapshot, seats]);

  // Combina reservas do servidor com assentos legados ainda não migrados
  const mergedReservations: SeatReservationRecord[] = useMemo(() => {
    const bySeat = new Map<number, SeatReservationRecord>();
    for (const r of serverReservations) {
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
          package_price_cents: priceCents,
          total_amount_cents: priceCents,
          amount_paid_cents: 0,
          status: "confirmed",
          payment_status: "pending",
          booking_source: "manual_seller",
          passenger_name: effectiveRole === "seller" ? null : s.passenger_name || "Ocupada",
          passenger_document: effectiveRole === "seller" ? null : s.passenger_document || null,
          passenger_phone: effectiveRole === "seller" ? null : s.passenger_phone || null,
          boarding_point: effectiveRole === "seller" ? null : s.boarding_point || null,
          masked_for_seller: effectiveRole === "seller",
        });
      }
    }
    return Array.from(bySeat.values());
  }, [serverReservations, seats, priceCents, effectiveRole]);

  const handleInspectSeat = (
    seatNumber: number,
    cell: SeatCell,
    reservation: SeatReservationRecord | null,
    feeCents: number,
  ) => {
    if (readOnly) return;
    if (reservation?.masked_for_seller) {
      toast.info("Esta poltrona está ocupada por outro consultor.");
      return;
    }

    setSelectedSeatNum(seatNumber);
    setFocusedSeatNum(seatNumber);
    setSelectedCell(cell);
    setSelectedReservation(reservation);
    setSelectedFeeCents(feeCents);

    const legacySeat = seats.find((s) => s.seat_number === seatNumber);
    const resolvedDoc = reservation?.passenger_document || legacySeat?.passenger_document || "";
    const resolvedExpiry = reservation?.document_expiry || "";
    setPassengerName(reservation?.passenger_name || legacySeat?.passenger_name || "");
    setPassengerDoc(resolvedDoc);
    setPassengerPhone(reservation?.passenger_phone || legacySeat?.passenger_phone || "");
    setPassengerEmail(reservation?.passenger_email || "");
    setPassengerBirthDate(reservation?.passenger_birth_date || "");
    setDocumentType(reservation?.document_type || "rg");
    setDocumentExpiry(resolvedExpiry);
    setDocumentStatus(
      reservation?.document_status ||
        computeDocumentValidityStatus(resolvedDoc, resolvedExpiry, returnDate || departureDate),
    );
    setBoardingPoint(reservation?.boarding_point || legacySeat?.boarding_point || "");
    setChargeSeatFee(feeCents > 0);
    const defaultTotal = priceCents + feeCents;
    const paid = reservation?.amount_paid_cents ?? defaultTotal;
    setAmountPaidReais(paid > 0 ? (paid / 100).toFixed(2) : "");
    setPaymentStatus((reservation?.payment_status as any) || "paid");
    setPaymentMethod((reservation?.payment_method as any) || "pix");
    const initialMethod = normalizePaymentMethod(reservation?.payment_method || "pix");
    const initialTenderStatus: "paid" | "pending" | "billed" =
      reservation?.payment_status === "pending" ? "pending" : "paid";
    if (Array.isArray(reservation?.tenders) && reservation.tenders.length > 0) {
      setTenders(
        reservation.tenders.map((t, idx) => ({
          id: t.id || `t-${seatNumber}-${idx}`,
          method: normalizePaymentMethod(t.method),
          amountReais: t.amount_cents > 0 ? (t.amount_cents / 100).toFixed(2) : "",
          status: t.status === "billed" ? "billed" : t.status === "pending" ? "pending" : "paid",
          installments: t.installments || 1,
        })),
      );
    } else {
      setTenders([
        {
          id: `t-${seatNumber}-0`,
          method: initialMethod,
          amountReais: paid > 0 ? (paid / 100).toFixed(2) : "",
          status: initialTenderStatus,
          installments: 1,
        },
      ]);
    }
  };

  const handleSaveManualReservation = async () => {
    if (!selectedSeatNum) return;
    if (!passengerName.trim()) {
      toast.error("Informe o nome do passageiro.");
      return;
    }

    const totalDueCents = priceCents + (chargeSeatFee ? selectedFeeCents : 0);
    const parsedTenders: PaymentTender[] = tenders
      .map((t) => ({
        method: t.method,
        amount_cents: Math.max(0, parseReaisToCents(t.amountReais, true) ?? 0),
        status: t.status,
        installments: t.installments || 1,
      }))
      .filter((t) => t.amount_cents > 0);

    const validation = validateTenders(parsedTenders, totalDueCents);
    if (!validation.ok) {
      toast.error(validation.errors.join(" "));
      return;
    }
    const summary = summarizeTenders(parsedTenders, totalDueCents);
    const amountPaidCents =
      parsedTenders.length > 0
        ? summary.paidCents
        : Math.max(0, parseReaisToCents(String(amountPaidReais || "0"), true) ?? 0);

    if (tourId) {
      try {
        setSubmitting(true);
        const res = await createManualSeatReservationFn({
          data: {
            tourId,
            seatNumber: selectedSeatNum,
            seatLabel: `P-${String(selectedSeatNum).padStart(2, "0")}`,
            deck: selectedCell?.deck === 2 ? 2 : 1,
            seatCategory: selectedCell?.category || "executivo",
            passengerName: passengerName.trim(),
            passengerDocument: passengerDoc.trim() || null,
            passengerPhone: passengerPhone.trim() || null,
            passengerEmail: passengerEmail.trim() || null,
            passengerBirthDate: passengerBirthDate.trim() || null,
            documentType: documentType || "rg",
            documentExpiry: documentExpiry.trim() || null,
            documentStatus: computeDocumentValidityStatus(
              passengerDoc,
              documentExpiry,
              returnDate || departureDate,
            ),
            boardingPoint: boardingPoint.trim() || null,
            paymentMethod,
            paymentStatus,
            amountPaidCents,
            tenders: parsedTenders.length > 0 ? parsedTenders.map((t) => ({
              method: t.method,
              amount_cents: t.amount_cents,
              status: t.status === "cancelled" ? "pending" : t.status,
              installments: t.installments,
            })) : undefined,
            chargeSeatFee,
            syncWithCentralCash,
          },
        });

        await loadServerReservations();

        // Sincroniza estado local da tela
        const updated = seats.map((s) =>
          s.seat_number === selectedSeatNum
            ? {
                ...s,
                status: "reserved" as const,
                passenger_name: passengerName.trim(),
                passenger_document: passengerDoc.trim() || null,
                passenger_phone: passengerPhone.trim() || null,
                boarding_point: boardingPoint.trim() || null,
              }
            : s,
        );
        onSeatsChange(updated);

        toast.success(`Poltrona P-${String(selectedSeatNum).padStart(2, "0")} reservada e voucher emitido!`);
        if (Array.isArray(res.warnings) && res.warnings.length > 0) {
          toast.warning(res.warnings.join(" "));
        }
        setActiveVoucher({
          voucherCode: res.voucherCode,
          passengerName: passengerName.trim(),
          passengerDocument: passengerDoc.trim() || null,
          seatLabel: `P-${String(selectedSeatNum).padStart(2, "0")}`,
          deck: selectedCell?.deck || 1,
          boardingPoint: boardingPoint.trim() || null,
          tourTitle,
          destination,
          departureDate,
          departureTime,
          transportMode,
          amountPaidCents,
        });
        setSelectedSeatNum(null);
      } catch (err: any) {
        toast.error(err?.message || "Erro ao registrar reserva manual.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Fallback puramente local se usado sem tourId
    const updated = seats.map((s) =>
      s.seat_number === selectedSeatNum
        ? {
            ...s,
            status: "reserved" as const,
            passenger_name: passengerName.trim(),
            passenger_document: passengerDoc.trim() || null,
            passenger_phone: passengerPhone.trim() || null,
            boarding_point: boardingPoint.trim() || null,
          }
        : s,
    );
    onSeatsChange(updated);
    setSelectedSeatNum(null);
  };

  const handleReleaseSeat = async () => {
    if (!selectedSeatNum) return;

    if (tourId && selectedReservation && !selectedReservation.id.startsWith("legacy-")) {
      try {
        setSubmitting(true);
        await cancelGroupTourSeatReservationFn({
          data: {
            tourId,
            reservationId: selectedReservation.id,
            seatNumber: selectedSeatNum,
          },
        });
        await loadServerReservations();
        toast.success(`Poltrona P-${String(selectedSeatNum).padStart(2, "0")} liberada!`);
      } catch (err: any) {
        toast.error(err?.message || "Erro ao liberar poltrona.");
        return;
      } finally {
        setSubmitting(false);
      }
    }

    const updated = seats.map((s) =>
      s.seat_number === selectedSeatNum
        ? {
            ...s,
            status: "free" as const,
            passenger_name: null,
            passenger_document: null,
            passenger_phone: null,
            boarding_point: null,
          }
        : s,
    );
    onSeatsChange(updated);
    setSelectedSeatNum(null);
  };

  const seatCellsList = useMemo(() => {
    const cells = resolvedLayout.seat_map.filter((c) => c.type === "seat");
    const bySeat = new Map<number, SeatReservationRecord>();
    for (const r of mergedReservations) {
      if (r.status !== "cancelled" && r.status !== "expired") {
        bySeat.set(r.seat_number, r);
      }
    }
    return cells
      .map((cell, idx) => {
        const digits = String(cell.label || "").replace(/\D+/g, "");
        const seatNumber = Number(digits) > 0 ? Number(digits) : idx + 1;
        const reservation = bySeat.get(seatNumber) || null;
        const feeCents = resolveSeatFeeCents(cell, pricingPolicy);
        const isOccupied =
          reservation?.status === "confirmed" ||
          reservation?.status === "boarded" ||
          reservation?.status === "held";
        return { cell, seatNumber, reservation, feeCents, isOccupied };
      })
      .sort((a, b) => a.seatNumber - b.seatNumber);
  }, [resolvedLayout.seat_map, mergedReservations, pricingPolicy]);

  const filteredSeatList = useMemo(() => {
    const q = seatSearch.trim().toLowerCase();
    return seatCellsList.filter((item) => {
      const docSt =
        item.reservation?.document_status ||
        computeDocumentValidityStatus(
          item.reservation?.passenger_document,
          item.reservation?.document_expiry,
          returnDate || departureDate,
        );
      const hasDocAlert =
        item.isOccupied &&
        !item.reservation?.masked_for_seller &&
        (docSt === "missing" || docSt === "expired" || docSt === "warning_6m");
      const hasPendingPay =
        item.isOccupied &&
        !item.reservation?.masked_for_seller &&
        item.reservation?.payment_status !== "paid" &&
        item.reservation?.payment_status !== "exempt";

      if (seatFilter === "occupied" && !item.isOccupied) return false;
      if (seatFilter === "free" && item.isOccupied) return false;
      if (seatFilter === "doc_alert" && !hasDocAlert) return false;
      if (seatFilter === "pending_pay" && !hasPendingPay) return false;
      if (!q) return true;
      const seatCode = `p-${String(item.seatNumber).padStart(2, "0")}`;
      const paxName = (item.reservation?.passenger_name || "").toLowerCase();
      const doc = (item.reservation?.passenger_document || "").toLowerCase();
      return seatCode.includes(q) || String(item.seatNumber).includes(q) || paxName.includes(q) || doc.includes(q);
    });
  }, [seatCellsList, seatFilter, seatSearch, returnDate, departureDate]);

  const occupiedCount = seatCellsList.filter((s) => s.isOccupied).length;
  const hasListFilter = seatFilter !== "all" || seatSearch.trim().length > 0;
  const visibleSeatList =
    hasListFilter || showFreeSeats ? filteredSeatList : filteredSeatList.filter((s) => s.isOccupied);
  const hiddenFreeCount = filteredSeatList.length - visibleSeatList.length;
  const docAlertCount = seatCellsList.filter((s) => {
    if (!s.isOccupied || s.reservation?.masked_for_seller) return false;
    const st =
      s.reservation?.document_status ||
      computeDocumentValidityStatus(
        s.reservation?.passenger_document,
        s.reservation?.document_expiry,
        returnDate || departureDate,
      );
    return st === "missing" || st === "expired" || st === "warning_6m";
  }).length;
  const totalSeatsCount = seatCellsList.length;
  const occupancyPct = totalSeatsCount > 0 ? Math.round((occupiedCount / totalSeatsCount) * 100) : 0;

  const workspaceSidebar = !readOnly ? (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Users className="size-4 text-primary" />
            <h3 className="text-sm font-bold text-foreground">Passageiros</h3>
            <Badge variant="outline" className="text-2xs font-mono">
              {occupiedCount}/{totalSeatsCount} ({occupancyPct}%)
            </Badge>
            {docAlertCount > 0 && (
              <Badge variant="destructive" className="text-2xs gap-1">
                <AlertTriangle className="size-3" /> {docAlertCount} doc
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {occupiedCount} ocupadas · {totalSeatsCount - occupiedCount} livres
          </p>
        </div>
        {toolbarAction}
      </div>

      <div className="space-y-2">
        <div className="relative">
          <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={seatSearch}
            onChange={(e) => setSeatSearch(e.target.value)}
            placeholder="Buscar cliente, poltrona (P-14) ou CPF..."
            className="h-11 pl-9 text-xs rounded-lg bg-background"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: "all", label: "Todas" },
              { id: "occupied", label: "Ocupadas" },
              { id: "free", label: "Livres" },
              { id: "doc_alert", label: `Docs (${docAlertCount})` },
              { id: "pending_pay", label: "Pgto Pend." },
            ] as const
          ).map((tab) => (
            <Button
              key={tab.id}
              type="button"
              variant={seatFilter === tab.id ? "default" : "outline"}
              onClick={() => setSeatFilter(tab.id)}
              className="h-11 min-h-11 px-3 text-2xs font-semibold rounded-lg focus-visible:ring-2"
            >
              {tab.label}
            </Button>
          ))}
        </div>
      </div>

      {!hasListFilter && (showFreeSeats || hiddenFreeCount > 0) && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => setShowFreeSeats((v) => !v)}
          className="h-11 min-h-11 w-full justify-start px-3 text-xs font-semibold focus-visible:ring-2"
        >
          {showFreeSeats ? "Ocultar poltronas livres" : `Mostrar ${hiddenFreeCount} poltronas livres`}
        </Button>
      )}
      <div className="max-h-screen overflow-y-auto divide-y divide-border">
        {visibleSeatList.length === 0 ? (
          <div className="py-10 px-4 text-center text-xs text-muted-foreground">
            Nenhuma poltrona encontrada para o filtro atual.
          </div>
        ) : (
          visibleSeatList.map((item) => {
            const seatLabel = `P-${String(item.seatNumber).padStart(2, "0")}`;
            const isMasked = Boolean(item.reservation?.masked_for_seller);
            const isFocused = focusedSeatNum === item.seatNumber;
            const docSt =
              item.reservation?.document_status ||
              computeDocumentValidityStatus(
                item.reservation?.passenger_document,
                item.reservation?.document_expiry,
                returnDate || departureDate,
              );
            const hasDocIssue =
              item.isOccupied &&
              !isMasked &&
              (docSt === "missing" || docSt === "expired" || docSt === "warning_6m");

            return (
              <div
                key={item.seatNumber}
                className={
                  isFocused
                    ? "px-3 py-2 flex items-center justify-between gap-2 bg-primary/10 transition-colors"
                    : "px-3 py-2 flex items-center justify-between gap-2 hover:bg-muted/40 transition-colors"
                }
              >
                <button
                  type="button"
                  onClick={() => setFocusedSeatNum(item.seatNumber)}
                  className="flex-1 min-w-0 min-h-11 flex items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg px-1"
                >
                  <span
                    className={
                      isFocused
                        ? "inline-flex items-center justify-center w-11 h-8 rounded-md font-mono text-xs font-bold bg-primary text-primary-foreground shrink-0"
                        : item.isOccupied
                          ? "inline-flex items-center justify-center w-11 h-8 rounded-md font-mono text-xs font-bold bg-foreground text-background shrink-0"
                          : "inline-flex items-center justify-center w-11 h-8 rounded-md font-mono text-xs font-bold bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/40 shrink-0"
                    }
                  >
                    {seatLabel}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate flex items-center gap-1">
                      <span className="truncate">
                        {item.isOccupied
                          ? isMasked
                            ? "Ocupada por outro consultor"
                            : item.reservation?.passenger_name || "Ocupada"
                          : "Poltrona livre"}
                      </span>
                      {hasDocIssue && (
                        <AlertTriangle className="size-3 text-warning-strong shrink-0" />
                      )}
                    </p>
                    <p className="text-2xs text-muted-foreground truncate">
                      {item.isOccupied && !isMasked
                        ? item.reservation?.boarding_point ||
                          item.reservation?.passenger_phone ||
                          (docSt === "missing" ? "Sem documento cadastrado" : "Ver detalhes 360°")
                        : item.feeCents > 0
                          ? `Taxa: +${formatMoney(item.feeCents)}`
                          : "Disponível para reserva"}
                    </p>
                  </div>
                </button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    handleInspectSeat(item.seatNumber, item.cell, item.reservation, item.feeCents)
                  }
                  className="h-11 min-h-11 px-3 text-2xs font-bold rounded-lg shrink-0 gap-1 focus-visible:ring-2"
                >
                  <Eye className="size-3" />
                  <span>{item.isOccupied ? "360°" : "Reservar"}</span>
                </Button>
              </div>
            );
          })
        )}
      </div>
    </div>
  ) : undefined;

  const formState: Passenger360FormState = {
    passengerName,
    passengerDoc,
    passengerPhone,
    passengerEmail,
    passengerBirthDate,
    documentType,
    documentExpiry,
    documentStatus,
    boardingPoint,
    paymentMethod,
    paymentStatus,
    amountPaidReais,
    tenders,
    chargeSeatFee,
    syncWithCentralCash,
  };

  const handlePatchForm = (patch: Partial<Passenger360FormState>) => {
    if (patch.passengerName !== undefined) setPassengerName(patch.passengerName);
    if (patch.passengerDoc !== undefined) setPassengerDoc(patch.passengerDoc);
    if (patch.passengerPhone !== undefined) setPassengerPhone(patch.passengerPhone);
    if (patch.passengerEmail !== undefined) setPassengerEmail(patch.passengerEmail);
    if (patch.passengerBirthDate !== undefined) setPassengerBirthDate(patch.passengerBirthDate);
    if (patch.documentType !== undefined) setDocumentType(patch.documentType);
    if (patch.documentExpiry !== undefined) setDocumentExpiry(patch.documentExpiry);
    if (patch.documentStatus !== undefined) setDocumentStatus(patch.documentStatus);
    if (patch.boardingPoint !== undefined) setBoardingPoint(patch.boardingPoint);
    if (patch.paymentMethod !== undefined) setPaymentMethod(patch.paymentMethod);
    if (patch.paymentStatus !== undefined) setPaymentStatus(patch.paymentStatus);
    if (patch.amountPaidReais !== undefined) setAmountPaidReais(patch.amountPaidReais);
    if (patch.tenders !== undefined) setTenders(patch.tenders);
    if (patch.chargeSeatFee !== undefined) setChargeSeatFee(patch.chargeSeatFee);
    if (patch.syncWithCentralCash !== undefined) setSyncWithCentralCash(patch.syncWithCentralCash);
  };

  return (
    <div className="space-y-4">
      {loadingServer && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
          <span>Sincronizando reservas e bloqueios temporários...</span>
        </div>
      )}
      {serverError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive"
        >
          <span>{serverError}</span>
          <Button
            type="button"
            variant="outline"
            onClick={() => void loadServerReservations()}
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold focus-visible:ring-2"
          >
            Tentar novamente
          </Button>
        </div>
      )}

      <BusSeatMap2D
        layout={resolvedLayout}
        reservations={mergedReservations}
        mode={readOnly ? "readonly" : "workspace"}
        viewerRole={effectiveRole}
        pricingPolicy={pricingPolicy}
        highlightedSeatNumbers={focusedSeatNum ? [focusedSeatNum] : []}
        sidebar={workspaceSidebar}
        sidebarPosition="left"
        onInspectSeat={handleInspectSeat}
      />

      <GroupTourPassenger360Dialog
        open={selectedSeatNum !== null}
        onOpenChange={(open) => !open && setSelectedSeatNum(null)}
        tourId={tourId}
        tourTitle={tourTitle}
        destination={destination}
        departureDate={departureDate}
        departureTime={departureTime}
        returnDate={returnDate}
        priceCents={priceCents}
        selectedSeatNum={selectedSeatNum}
        selectedCell={selectedCell}
        selectedReservation={selectedReservation}
        selectedFeeCents={selectedFeeCents}
        form={formState}
        onChangeForm={handlePatchForm}
        submitting={submitting}
        onSave={handleSaveManualReservation}
        onRelease={handleReleaseSeat}
        onOpenVoucher={() => {
          if (!selectedReservation?.voucher_code) return;
          setActiveVoucher({
            voucherCode: selectedReservation.voucher_code,
            passengerName: selectedReservation.passenger_name || passengerName,
            passengerDocument: selectedReservation.passenger_document || passengerDoc,
            seatLabel: selectedReservation.seat_label,
            deck: selectedReservation.deck,
            boardingPoint: selectedReservation.boarding_point || boardingPoint,
            tourTitle,
            destination,
            departureDate,
            departureTime,
            transportMode,
            amountPaidCents: selectedReservation.amount_paid_cents,
          });
        }}
      />

      <GroupTourVoucherDialog
        open={Boolean(activeVoucher)}
        onOpenChange={(open) => !open && setActiveVoucher(null)}
        voucher={activeVoucher}
      />
    </div>
  );
}
