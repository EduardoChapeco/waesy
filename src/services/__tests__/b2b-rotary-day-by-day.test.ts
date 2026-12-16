import { describe, it, expect } from "vitest";
import {
  computeNextAttentionCycle,
  upsertPortfolioAssignmentSchema,
  addRouteStopSchema,
  updateRouteStopResolutionSchema,
  recordFieldVisitCheckInSchema,
  calculateHaversineDistanceMeters,
} from "../b2b-portfolio-routes.functions";

describe("CRM Dia a Dia & Rotas GPS — Carteira Rotativa e Campo", () => {
  describe("computeNextAttentionCycle", () => {
    it("retorna risk e 999 dias quando nunca houve pedido", () => {
      const res = computeNextAttentionCycle(null, 14);
      expect(res.daysSinceLastOrder).toBe(999);
      expect(res.slaStatus).toBe("risk");
      expect(res.nextAttentionDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it("trata data futura sem gerar atraso positivo falso", () => {
      const future = new Date(Date.now() + 5 * 86400000).toISOString();
      const res = computeNextAttentionCycle(future, 14);
      expect(res.daysSinceLastOrder).toBe(0);
      expect(res.slaStatus).toBe("on_track");
    });

    it("classifica corretamente on_track, attention, risk e churn_loss", () => {
      const daysAgo = (d: number) => new Date(Date.now() - d * 86400000).toISOString();

      expect(computeNextAttentionCycle(daysAgo(5), 14).slaStatus).toBe("on_track");
      expect(computeNextAttentionCycle(daysAgo(12), 14).slaStatus).toBe("attention");
      expect(computeNextAttentionCycle(daysAgo(16), 14).slaStatus).toBe("risk");
      expect(computeNextAttentionCycle(daysAgo(25), 14).slaStatus).toBe("churn_loss");
    });
  });

  describe("upsertPortfolioAssignmentSchema", () => {
    it("valida payload completo com crmCustomerId e parâmetros opcionais", () => {
      const parsed = upsertPortfolioAssignmentSchema.parse({
        crmCustomerId: "11111111-1111-4111-8111-111111111111",
        visitWeekdays: [1, 3, 5],
        avgRepurchaseDays: 14,
        notes: "Entregar pela manhã",
      });
      expect(parsed.visitWeekdays).toEqual([1, 3, 5]);
      expect(parsed.avgRepurchaseDays).toBe(14);
    });

    it("aceita notes nulo ou ausente", () => {
      const withNull = upsertPortfolioAssignmentSchema.parse({
        crmCustomerId: "11111111-1111-4111-8111-111111111111",
        visitWeekdays: [2],
        notes: null,
      });
      expect(withNull.notes).toBeNull();
      expect(withNull.avgRepurchaseDays).toBe(14);
    });

    it("rejeita lista de dias vazia ou dia fora de 1..7", () => {
      expect(() =>
        upsertPortfolioAssignmentSchema.parse({
          crmCustomerId: "11111111-1111-4111-8111-111111111111",
          visitWeekdays: [],
        })
      ).toThrow();

      expect(() =>
        upsertPortfolioAssignmentSchema.parse({
          crmCustomerId: "11111111-1111-4111-8111-111111111111",
          visitWeekdays: [8],
        })
      ).toThrow();
    });
  });

  describe("Rotas GPS — Paradas, Clientes Externos e Justificativas", () => {
    it("aceita parada com cliente externo (sem CRM/profile) e coordenadas", () => {
      const parsed = addRouteStopSchema.parse({
        weekday: 2,
        externalName: "Hotel Central",
        externalPhone: "49999990000",
        address: "Av. Brasil, 120",
        lat: -27.1004,
        lng: -52.6152,
        plannedTime: "14:30",
      });
      expect(parsed.externalName).toBe("Hotel Central");
      expect(parsed.lat).toBe(-27.1004);
    });

    it("rejeita parada sem cliente CRM, profile ou nome externo", () => {
      expect(() =>
        addRouteStopSchema.parse({
          weekday: 1,
          address: "Rua X",
        })
      ).toThrow();
    });

    it("valida resolução remota (WhatsApp/Site) e justificativa (nao_visitado)", () => {
      const remote = updateRouteStopResolutionSchema.parse({
        stopId: "22222222-2222-4222-8222-222222222222",
        attentionChannel: "whatsapp",
        resolutionNotes: "Pedido fechado pelo WhatsApp",
      });
      expect(remote.attentionChannel).toBe("whatsapp");

      const skipped = updateRouteStopResolutionSchema.parse({
        stopId: "22222222-2222-4222-8222-222222222222",
        attentionChannel: "nao_visitado",
        skipReason: "Responsável ausente",
      });
      expect(skipped.skipReason).toBe("Responsável ausente");
    });

    it("valida check-in GPS para cliente externo e calcula Haversine <= 200m", () => {
      const checkin = recordFieldVisitCheckInSchema.parse({
        externalName: "Reunião Obra Sul",
        lat: -27.1004,
        lng: -52.6152,
        customerExpectedLat: -27.1005,
        customerExpectedLng: -52.6152,
      });
      expect(checkin.externalName).toBe("Reunião Obra Sul");

      const dist = calculateHaversineDistanceMeters(
        checkin.lat,
        checkin.lng,
        checkin.customerExpectedLat!,
        checkin.customerExpectedLng!
      );
      expect(dist).toBeLessThan(20);
    });
  });
});
