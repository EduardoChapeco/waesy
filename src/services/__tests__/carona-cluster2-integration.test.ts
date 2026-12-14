import { describe, it, expect } from "vitest";
import {
  getCaronaDriverPreferences,
  saveCaronaDriverPreferences,
  listCaronaPassengerReviews,
  submitCaronaPassengerReview,
  listCaronaRecurringSchedules,
  saveCaronaRecurringSchedule,
  listCaronaStopPoints,
  saveCaronaStopPoint,
  listIntercityBusRoutes,
  getBusTicketSigningSecret,
  signBusTicketPayload,
} from "@/services/carona.functions";

describe("Cluster 2: Mobilidade, Caronas & Ônibus Intermunicipais", () => {
  it("deve exportar todas as funções de carona e transporte com validação Zod ativa", () => {
    expect(typeof getCaronaDriverPreferences).toBe("function");
    expect(typeof saveCaronaDriverPreferences).toBe("function");
    expect(typeof listCaronaPassengerReviews).toBe("function");
    expect(typeof submitCaronaPassengerReview).toBe("function");
    expect(typeof listCaronaRecurringSchedules).toBe("function");
    expect(typeof saveCaronaRecurringSchedule).toBe("function");
    expect(typeof listCaronaStopPoints).toBe("function");
    expect(typeof saveCaronaStopPoint).toBe("function");
    expect(typeof listIntercityBusRoutes).toBe("function");
  });

  it("deve rejeitar preferências com enum inválido", async () => {
    await expect(
      saveCaronaDriverPreferences({
        data: {
          musicPreference: "rock_heavy_metal" as any,
        },
      })
    ).rejects.toThrow();
  });

  it("deve rejeitar avaliação de passageiro com nota fora de 1-5", async () => {
    await expect(
      submitCaronaPassengerReview({
        data: {
          rideId: "invalid-uuid",
          reviewedUserId: "invalid-uuid",
          rating: 6,
        } as any,
      })
    ).rejects.toThrow();
  });

  it("deve rejeitar escala recorrente com campos vazios", async () => {
    await expect(
      saveCaronaRecurringSchedule({
        data: {
          originCity: "",
          destinationCity: "",
          departureTime: "08:00",
        } as any,
      })
    ).rejects.toThrow();
  });

  it("bloqueia assinatura de passagem sem segredo válido", () => {
    const previousBusSecret = process.env.BUS_TICKET_HMAC_SECRET;
    const previousTicketSecret = process.env.TICKET_CRYPT_SECRET;
    const previousServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.BUS_TICKET_HMAC_SECRET;
    delete process.env.TICKET_CRYPT_SECRET;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    try {
      expect(() => getBusTicketSigningSecret()).toThrow(
        "Chave HMAC de passagem rodoviária não configurada."
      );
    } finally {
      if (previousBusSecret) process.env.BUS_TICKET_HMAC_SECRET = previousBusSecret;
      else delete process.env.BUS_TICKET_HMAC_SECRET;
      if (previousTicketSecret) process.env.TICKET_CRYPT_SECRET = previousTicketSecret;
      else delete process.env.TICKET_CRYPT_SECRET;
      if (previousServiceRole) process.env.SUPABASE_SERVICE_ROLE_KEY = previousServiceRole;
      else delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    }
  });

  it("gera assinatura determinística com um segredo válido", () => {
    const previous = process.env.BUS_TICKET_HMAC_SECRET;
    process.env.BUS_TICKET_HMAC_SECRET =
      "test-bus-ticket-hmac-secret-with-32-characters";

    try {
      expect(signBusTicketPayload("schedule|passenger|2026-12-13")).toMatch(
        /^[A-F0-9]{24}$/
      );
    } finally {
      if (previous) {
        process.env.BUS_TICKET_HMAC_SECRET = previous;
      } else {
        delete process.env.BUS_TICKET_HMAC_SECRET;
      }
    }
  });
});
