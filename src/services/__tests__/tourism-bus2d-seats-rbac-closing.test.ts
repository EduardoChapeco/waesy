import { describe, expect, it } from "vitest";
import {
  buildFallbackSnapshotFromLegacySeats,
  computeDocumentValidityStatus,
  FLEET_MODEL_PRESETS,
  formatHoldCountdown,
  generateDD43LeitoTotalSeatMap,
  generateFleetPresetSeatMap,
  maskSeatReservationForViewer,
  resolveSeatFeeCents,
  type SeatReservationRecord,
} from "@/lib/tourism/bus-seat-engine";

describe("Tourism Bus 2D Engine, Seat Fees, 15-min Hold & Seller RBAC", () => {
  it("gera o croqui DD 43 Lugares Leito Total (2+1) com 31 poltronas superiores, 12 inferiores e comodidades", () => {
    const dd43 = generateDD43LeitoTotalSeatMap();
    expect(dd43.is_double_decker).toBe(true);
    expect(dd43.cols).toBe(4);
    expect(dd43.total_capacity).toBe(43);

    const seats = dd43.seat_map.filter((c) => c.type === "seat");
    expect(seats).toHaveLength(43);

    const upperSeats = seats.filter((c) => c.deck === 2);
    const lowerSeats = seats.filter((c) => c.deck === 1);
    expect(upperSeats).toHaveLength(31);
    expect(lowerSeats).toHaveLength(12);

    const types = new Set(dd43.seat_map.map((c) => c.type));
    expect(types.has("frigobar")).toBe(true);
    expect(types.has("stairs")).toBe(true);
    expect(types.has("cafeteira")).toBe(true);
    expect(types.has("vip_room")).toBe(true);
    expect(types.has("wc")).toBe(true);
    expect(types.has("hall")).toBe(true);
    expect(types.has("geladeira")).toBe(true);
  });

  it("calcula taxa de marcação de assento conforme política gratuita, fixa ou por categoria", () => {
    expect(resolveSeatFeeCents({ category: "leito" }, { seat_selection_mode: "free", default_seat_fee_cents: 5000 })).toBe(0);
    expect(resolveSeatFeeCents({ category: "leito" }, { seat_selection_mode: "disabled", default_seat_fee_cents: 5000 })).toBe(0);
    expect(resolveSeatFeeCents({ category: "leito" }, { seat_selection_mode: "paid", default_seat_fee_cents: 3500 })).toBe(3500);
    expect(
      resolveSeatFeeCents(
        { category: "leito_cama" },
        {
          seat_selection_mode: "paid_by_category",
          default_seat_fee_cents: 2500,
          seat_category_fees: { leito_cama: 6000, semi_leito: 2000 },
        },
      ),
    ).toBe(6000);
    expect(
      resolveSeatFeeCents(
        { category: "leito", fee_cents: 4500 },
        { seat_selection_mode: "paid", default_seat_fee_cents: 2000 },
      ),
    ).toBe(4500);
  });

  it("aplica isolamento RBAC: vendedor vê apenas seus clientes e mascaramento de PII para terceiros", () => {
    const sample: SeatReservationRecord = {
      id: "res-1",
      seat_number: 7,
      seat_label: "P-07",
      deck: 2,
      seat_fee_cents: 3000,
      package_price_cents: 120000,
      total_amount_cents: 123000,
      amount_paid_cents: 123000,
      status: "confirmed",
      payment_status: "paid",
      booking_source: "manual_seller",
      seller_profile_id: "seller-A",
      customer_profile_id: "cust-1",
      passenger_name: "Maria Oliveira",
      passenger_document: "123.456.789-00",
      passenger_phone: "(49) 99999-1111",
      boarding_point: "Rodoviária",
      voucher_code: "WSY-ABCD-P07-123456",
    };

    // Gestor vê tudo
    const asManager = maskSeatReservationForViewer(sample, "manager", "mgr-1");
    expect(asManager.passenger_name).toBe("Maria Oliveira");
    expect(asManager.masked_for_seller).toBe(false);

    // Próprio vendedor vê tudo
    const asOwnSeller = maskSeatReservationForViewer(sample, "seller", "seller-A");
    expect(asOwnSeller.passenger_name).toBe("Maria Oliveira");
    expect(asOwnSeller.voucher_code).toBe("WSY-ABCD-P07-123456");
    expect(asOwnSeller.is_own_reservation).toBe(true);

    // Outro vendedor NÃO vê PII nem hold_session_token nem valores pagos (P0-1)
    const sampleWithToken: SeatReservationRecord = {
      ...sample,
      hold_session_token: "secret-hold-token-9999",
    };
    const asOtherSeller = maskSeatReservationForViewer(sampleWithToken, "seller", "seller-B");
    expect(asOtherSeller.passenger_name).toBeNull();
    expect(asOtherSeller.passenger_document).toBeNull();
    expect(asOtherSeller.passenger_phone).toBeNull();
    expect(asOtherSeller.voucher_code).toBeNull();
    expect(asOtherSeller.hold_session_token).toBeNull();
    expect(asOtherSeller.seller_profile_id).toBeNull();
    expect(asOtherSeller.amount_paid_cents).toBe(0);
    expect(asOtherSeller.masked_for_seller).toBe(true);

    // Público NÃO vê PII nem hold_session_token nem valores (P0-1)
    const asPublic = maskSeatReservationForViewer(sampleWithToken, "public", null);
    expect(asPublic.passenger_name).toBeNull();
    expect(asPublic.voucher_code).toBeNull();
    expect(asPublic.hold_session_token).toBeNull();
    expect(asPublic.seller_profile_id).toBeNull();
    expect(asPublic.customer_profile_id).toBeNull();
    expect(asPublic.amount_paid_cents).toBe(0);

    // Mesmo gestor NUNCA recebe hold_session_token em listagens
    const asManagerToken = maskSeatReservationForViewer(sampleWithToken, "manager", "mgr-1");
    expect(asManagerToken.hold_session_token).toBeNull();
  });

  it("calcula corretamente o countdown de 15min e expira quando vencido", () => {
    const now = Date.parse("2026-12-14T15:00:00.000Z");
    const active = formatHoldCountdown("2026-12-14T15:14:35.000Z", now);
    expect(active).toEqual({ label: "14:35", remainingSeconds: 875 });

    const expired = formatHoldCountdown("2026-12-14T14:59:59.000Z", now);
    expect(expired).toBeNull();
  });

  it("converte assentos legados 2+2 em snapshot 2D válido com corredor e WC", () => {
    const snap = buildFallbackSnapshotFromLegacySeats([
      { seat_number: 1, row: 1, column: "A", floor: 1, status: "free" },
      { seat_number: 2, row: 1, column: "B", floor: 1, status: "reserved" },
      { seat_number: 3, row: 1, column: "C", floor: 1, status: "free" },
      { seat_number: 4, row: 1, column: "D", floor: 1, status: "free" },
    ]);
    expect(snap.cols).toBe(5);
    expect(snap.seat_map.filter((c) => c.type === "seat")).toHaveLength(4);
    expect(snap.seat_map.some((c) => c.type === "wc")).toBe(true);
    expect(snap.seat_map.some((c) => c.type === "driver")).toBe(true);
  });

  it("gera contagem exata de poltronas para todos os 10 presets brasileiros de frota", () => {
    expect(FLEET_MODEL_PRESETS).toHaveLength(10);
    for (const preset of FLEET_MODEL_PRESETS) {
      const built = generateFleetPresetSeatMap(preset.id);
      const seatCount = built.seat_map.filter((c) => c.type === "seat").length;
      expect(seatCount).toBe(preset.capacity);
      expect(built.total_capacity).toBe(preset.capacity);
      expect(built.is_double_decker).toBe(preset.isDoubleDecker);
    }
  });

  it("valida status documental (missing, valid, warning_6m, expired) contra data de retorno da viagem", () => {
    expect(computeDocumentValidityStatus("", "2030-01-01", "2027-06-01")).toBe("missing");
    expect(computeDocumentValidityStatus("12345678900", "2030-01-01", "2027-06-01")).toBe("valid");
    expect(computeDocumentValidityStatus("12345678900", "2027-09-01", "2027-06-01")).toBe("warning_6m");
    expect(computeDocumentValidityStatus("12345678900", "2025-01-01", "2027-06-01")).toBe("expired");
  });
});
