import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { calculateAppointmentCheckoutTotals } from "@/lib/booking/belasis-booking-rules";
import { haversineDistanceKm, resolveOpenSourceDrivingDistanceKm } from "@/lib/booking/home-service-rules";

const root = resolve(process.cwd());
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

describe("home-service-e2e-regressions", () => {
  it("exclui travelFeeCents da base de comissão e soma no total líquido da comanda", () => {
    const totals = calculateAppointmentCheckoutTotals({
      baseServiceCents: 10000,
      hasActivePass: false,
      extraItems: [],
      travelFeeCents: 2500,
      discountCents: 1000,
      tipCents: 500,
    });
    expect(totals.subtotalCents).toBe(12500);
    expect(totals.netChargeCents).toBe(12000);
    expect(totals.commissionBaseCents).toBe(10000);
  });

  it("appointment-checkout-modal calcula desconto percentual sem incidir sobre deslocamento", () => {
    const src = read("src/components/booking/appointment-checkout-modal.tsx");
    expect(src).toContain("appointment?.travel_fee_cents");
    expect(src).toContain("discountableSubtotal");
    expect(src).toContain("Math.round((discountableSubtotal * Math.min(100, pct)) / 100)");
  });

  it("_store.agendar.$id.tsx não contém travelFeeResult colado em ErrorComponent ou guard !service", () => {
    const src = read("src/routes/_store.agendar.$id.tsx");
    const matches = src.match(/const travelFeeResult =/g) || [];
    expect(matches.length).toBe(1);
    expect(src).not.toContain('"São Miguel do Oeste, SC"');
  });

  it("store.functions.ts persiste order_types.at_home, in_loco e home_service", () => {
    const src = read("src/services/store.functions.ts");
    expect(src).toContain("at_home: z.boolean().optional()");
    expect(src).toContain("in_loco: z.boolean().optional()");
    expect(src).toContain("home_service:");
  });

  it("booking.functions.ts mantém guards anti-fraude, fallback location_id e allowed_modalities", () => {
    const src = read("src/services/booking.functions.ts");
    expect(src).toContain("if (selectedResourceRow && selectedResourceRow.offers_home_service === false)");
    expect(src).toContain("bulkBookingServicesActionSchema");
    expect(src).toContain("allowed_modalities: z.array");
  });

  it("auth.functions.ts retorna hideLocation/isAnonymous/privacyMode sem fallbacks sintéticos de cidade/IP", () => {
    const src = read("src/services/auth.functions.ts");
    expect(src).toContain("hideLocation: Boolean(profile?.hide_location)");
    expect(src).toContain("isAnonymous: Boolean(profile?.is_anonymous)");
    expect(src).not.toContain('"177.136.241.12"');
  });

  it("calcula distância Haversine em km corretamente entre duas coordenadas", () => {
    const zero = haversineDistanceKm({ lat: -27.1, lng: -52.6 }, { lat: -27.1, lng: -52.6 });
    expect(zero).toBe(0);
    const short = haversineDistanceKm({ lat: -27.1, lng: -52.6 }, { lat: -27.15, lng: -52.6 });
    expect(short).toBeGreaterThan(5);
    expect(short).toBeLessThan(6);
  });

  it("resolveOpenSourceDrivingDistanceKm cai para Haversine quando offline/erro", async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      throw new Error("offline");
    };
    try {
      const res = await resolveOpenSourceDrivingDistanceKm(
        { lat: -27.1, lng: -52.6 },
        { lat: -27.15, lng: -52.6 },
        50,
      );
      expect(res.engine).toBe("haversine");
      expect(res.distanceKm).toBeGreaterThan(5);
      expect(res.distanceKm).toBeLessThan(6);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("admin-master.tsx possui ação de logout isolada redirecionando para /painel", () => {
    const src = read("src/routes/admin-master.tsx");
    expect(src).toContain("signOut");
    expect(src).toContain('aria-label="Sair"');
    expect(src).toContain('"/painel"');
  });
});
