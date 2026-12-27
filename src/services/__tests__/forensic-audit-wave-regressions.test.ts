import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { resolveEffectiveHomeServiceHours } from "@/lib/booking/home-service-rules";
import { calculateAppointmentCheckoutTotals } from "@/lib/booking/belasis-booking-rules";
import { resolveKanbanNicheId } from "@/lib/niches/kanban-niche-taxonomy";
import { getNicheTranslation } from "@/lib/niches/niche-dictionary";

describe("Regressões da Auditoria Forense (2026-12-27)", () => {
  it("resolveHomeServiceDistanceAndFee usa latitude/longitude de lookupCep (não lat/lng indefinidos)", () => {
    const src = fs.readFileSync(path.resolve("src/services/booking.functions.ts"), "utf8");
    expect(src).toContain("cepData.latitude");
    expect(src).toContain("cepData.longitude");
    expect(src).not.toMatch(/\bcepData\.lat\b/);
    expect(src).not.toMatch(/\bcepData\.lng\b/);
  });

  it("listComandasHistory seleciona modalidade, endereço, distância e travel_fee_cents", () => {
    const src = fs.readFileSync(path.resolve("src/services/booking.functions.ts"), "utf8");
    expect(src).toContain("modality, service_address, distance_km, travel_fee_cents,");
  });

  it("createAppointment fallback pré-migration preserva modality", () => {
    const src = fs.readFileSync(path.resolve("src/services/booking.functions.ts"), "utf8");
    const fallbackIdx = src.indexOf("const fallbackAppt = await db");
    expect(fallbackIdx).toBeGreaterThan(-1);
    const slice = src.slice(fallbackIdx, fallbackIdx + 600);
    expect(slice).toContain("modality: effectiveModality");
    // Primary insert não deve duplicar chave modality
    const primaryStart = src.indexOf(".from(\"booking_appointments\")\n .insert({", fallbackIdx - 900);
    if (primaryStart > -1) {
      const primarySlice = src.slice(primaryStart, fallbackIdx);
      expect((primarySlice.match(/modality:\s*effectiveModality/g) || []).length).toBeLessThanOrEqual(1);
    }
  });

  it("resolveEffectiveHomeServiceHours não herda horário da loja quando profissional desliga padrão e deixa grade vazia", () => {
    const storeHours = [
      { dayOfWeek: 1, enabled: true, startTime: "09:00", endTime: "18:00" },
    ];
    const resolved = resolveEffectiveHomeServiceHours(storeHours, {
      offers_home_service: true,
      home_service_use_store_hours: false,
      home_service_hours: [],
    });
    expect(resolved.source).toBe("professional");
    expect(resolved.hours).toEqual([]);
  });

  it("calculateAppointmentCheckoutTotals impede desconto fixo de abater travelFeeCents", () => {
    const totals = calculateAppointmentCheckoutTotals({
      baseServiceCents: 10000,
      travelFeeCents: 2500,
      discountCents: 99999,
      tipCents: 0,
    });
    expect(totals.discountCents).toBe(10000);
    expect(totals.netChargeCents).toBe(2500);
    expect(totals.commissionBaseCents).toBe(10000);
  });

  it("resolveKanbanNicheId e getNicheTranslation refinam services para beauty_salon (Rafaella Beauty Studio)", () => {
    const store = { name: "Rafaella Beauty Studio", segment: "services" };
    expect(resolveKanbanNicheId(store)).toBe("beauty_salon");
    expect(getNicheTranslation(store).nicheId).toBe("beauty_salon");
  });

  it("b2b-portfolio-routes não faz early return antes de buscar paradas at_home e usa status válido", () => {
    const src = fs.readFileSync(path.resolve("src/services/b2b-portfolio-routes.functions.ts"), "utf8");
    expect(src).not.toContain('return { route: null, stops: [], currentWeekday: todayWeekday };');
    expect(src).not.toContain('status: appt.status === "completed" ? "visited" : "pending"');
  });

  it("news.functions protege analytics cross-tenant com assertStoreAccess", () => {
    const src = fs.readFileSync(path.resolve("src/services/news.functions.ts"), "utf8");
    expect(src).toContain('throw new Error("Acesso negado às métricas de outra empresa.");');
  });
});
