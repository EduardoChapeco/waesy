import { describe, expect, it } from "vitest";
import {
  calculateHomeServiceTravelFeeCents,
  isHomeServiceEnabled,
  resolveEffectiveHomeServiceHours,
  resolveNicheExecutionDocumentKind,
  shouldShowGpsRoutesTab,
} from "./home-service-rules";

describe("home-service-rules (SSOT de Atendimento a Domicílio / In-Loco)", () => {
  it("bifurca corretamente Comanda vs OS vs Reserva por nicho", () => {
    expect(resolveNicheExecutionDocumentKind("beauty_salon")).toBe("comanda");
    expect(resolveNicheExecutionDocumentKind("barbershop")).toBe("comanda");
    expect(resolveNicheExecutionDocumentKind("aesthetics_clinic")).toBe("comanda");
    expect(resolveNicheExecutionDocumentKind("healthcare")).toBe("comanda");
    expect(resolveNicheExecutionDocumentKind("vet_petshop")).toBe("comanda");

    expect(resolveNicheExecutionDocumentKind("automotive")).toBe("service_order");
    expect(resolveNicheExecutionDocumentKind("tech_repair")).toBe("service_order");
    expect(resolveNicheExecutionDocumentKind("services")).toBe("service_order");
    expect(resolveNicheExecutionDocumentKind("rental")).toBe("service_order");

    expect(resolveNicheExecutionDocumentKind("law_firm")).toBe("booking");
    expect(resolveNicheExecutionDocumentKind("education")).toBe("booking");
  });

  it("oculta Rotas GPS em salão/clínica presencial e exibe somente quando domicílio/in-loco está ativo", () => {
    expect(
      shouldShowGpsRoutesTab({ nicheId: "beauty_salon", storeSettings: { order_types: { in_person: true } } }),
    ).toBe(false);
    expect(
      shouldShowGpsRoutesTab({ nicheId: "beauty_salon", storeSettings: { order_types: { at_home: true } } }),
    ).toBe(true);
    expect(
      shouldShowGpsRoutesTab({ nicheId: "barbershop", storeSettings: { home_service: { enabled: true } } }),
    ).toBe(true);
    expect(
      shouldShowGpsRoutesTab({ nicheId: "healthcare", storeSettings: {} }),
    ).toBe(false);
    expect(
      shouldShowGpsRoutesTab({ nicheId: "wholesale", storeSettings: {} }),
    ).toBe(true);
    expect(isHomeServiceEnabled({ order_types: { in_loco: true } })).toBe(true);
  });

  it("calcula taxa de deslocamento por distância, raio grátis, zonas, isenção e override do profissional", () => {
    // 1. Raio grátis + adicional por km
    const dist = calculateHomeServiceTravelFeeCents({
      distanceKm: 7,
      storePolicy: {
        pricingModel: "free_radius_plus_per_km",
        baseFeeCents: 1500,
        freeRadiusKm: 3,
        perKmCents: 400,
        maxRadiusKm: 15,
      },
    });
    expect(dist.allowed).toBe(true);
    expect(dist.feeCents).toBe(1500 + 4 * 400); // 3100
    expect(dist.appliedOwner).toBe("store");

    // 2. Fora do raio máximo
    const out = calculateHomeServiceTravelFeeCents({
      distanceKm: 20,
      storePolicy: { maxRadiusKm: 15, baseFeeCents: 1500 },
    });
    expect(out.allowed).toBe(false);

    // 3. Isenção por pedido mínimo
    const waived = calculateHomeServiceTravelFeeCents({
      distanceKm: 5,
      orderSubtotalCents: 30000,
      storePolicy: { minOrderFreeCents: 25000, baseFeeCents: 2000 },
    });
    expect(waived.allowed).toBe(true);
    expect(waived.feeCents).toBe(0);
    expect(waived.appliedSource).toBe("free_waiver");

    // 4. Profissional bloqueia domicílio
    const blocked = calculateHomeServiceTravelFeeCents({
      distanceKm: 2,
      storePolicy: { baseFeeCents: 1000 },
      professionalOverride: { offers_home_service: false },
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.appliedOwner).toBe("professional");

    // 5. Override de taxa pelo profissional
    const profOverride = calculateHomeServiceTravelFeeCents({
      distanceKm: 5,
      storePolicy: { baseFeeCents: 1000 },
      professionalOverride: { offers_home_service: true, home_service_base_fee_cents: 2500 },
    });
    expect(profOverride.feeCents).toBe(2500);
    expect(profOverride.appliedOwner).toBe("professional");

    // 6. Zonas de distância
    const zone = calculateHomeServiceTravelFeeCents({
      distanceKm: 6,
      storePolicy: {
        pricingModel: "distance_zones",
        zones: [
          { id: "z1", label: "Centro", maxKm: 3, feeCents: 1000 },
          { id: "z2", label: "Bairros", maxKm: 8, feeCents: 2200 },
        ],
      },
    });
    expect(zone.feeCents).toBe(2200);
    expect(zone.appliedSource).toBe("zone");
  });

  it("herda horário padrão da loja ou usa grade dedicada do profissional", () => {
    const storeHours = [{ dayOfWeek: 1, enabled: true, startTime: "09:00", endTime: "18:00" }];
    const customHours = [{ dayOfWeek: 2, enabled: true, startTime: "14:00", endTime: "20:00" }];

    expect(
      resolveEffectiveHomeServiceHours(storeHours, {
        offers_home_service: true,
        home_service_use_store_hours: true,
        home_service_hours: customHours,
      }).source,
    ).toBe("store");

    const custom = resolveEffectiveHomeServiceHours(storeHours, {
      offers_home_service: true,
      home_service_use_store_hours: false,
      home_service_hours: customHours,
    });
    expect(custom.source).toBe("professional");
    expect(custom.hours).toEqual(customHours);
  });

  it("permite override gratuito explícito R$ 0 no profissional", () => {
    const res = calculateHomeServiceTravelFeeCents({
      distanceKm: 8,
      orderSubtotalCents: 10000,
      storePolicy: {
        pricingModel: "free_radius_plus_per_km",
        baseFeeCents: 2000,
        freeRadiusKm: 2,
        perKmCents: 300,
      },
      professionalOverride: {
        offers_home_service: true,
        home_service_base_fee_cents: 0,
        home_service_per_km_cents: 0,
      },
    });
    expect(res.allowed).toBe(true);
    expect(res.feeCents).toBe(0);
    expect(res.appliedOwner).toBe("professional");
  });

  it("rejeita distância negativa ou NaN em calculateHomeServiceTravelFeeCents", () => {
    expect(
      calculateHomeServiceTravelFeeCents({
        distanceKm: -3,
        storePolicy: { pricingModel: "fixed", baseFeeCents: 1500 },
      }).allowed,
    ).toBe(false);

    expect(
      calculateHomeServiceTravelFeeCents({
        distanceKm: Number.NaN,
        storePolicy: { pricingModel: "fixed", baseFeeCents: 1500 },
      }).allowed,
    ).toBe(false);
  });

  it("resolve rental_events, wholesale e b2b corretamente mesmo com objeto store", () => {
    expect(resolveNicheExecutionDocumentKind({ primary_niche_id: "rental_events" })).toBe("service_order");
    expect(shouldShowGpsRoutesTab({ store: { primary_niche_id: "wholesale", settings: {} } })).toBe(true);
    expect(shouldShowGpsRoutesTab({ store: { primary_niche_id: "b2b", settings: {} } })).toBe(true);
    expect(resolveNicheExecutionDocumentKind("dental")).toBe("comanda");
    expect(resolveNicheExecutionDocumentKind("psychology")).toBe("comanda");
    expect(resolveNicheExecutionDocumentKind("pet")).toBe("comanda");
    expect(resolveNicheExecutionDocumentKind("real_estate")).toBe("booking");
    expect(shouldShowGpsRoutesTab({ nicheId: "real_estate", storeSettings: {} })).toBe(true);
    expect(resolveNicheExecutionDocumentKind("petshop")).toBe("comanda");
    expect(resolveNicheExecutionDocumentKind("oficina")).toBe("service_order");
  });
});
