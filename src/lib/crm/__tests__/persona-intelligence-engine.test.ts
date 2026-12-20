import { describe, expect, it } from "vitest";
import { computeDeterministicPersona } from "../persona-intelligence-engine";

const NOW_MS = Date.parse("2026-12-14T12:00:00Z");

describe("computeDeterministicPersona", () => {
  it("classifies empty/new visitor as discovery + curious with low propensity", () => {
    const res = computeDeterministicPersona({ nowMs: NOW_MS });
    expect(res.buyingStage).toBe("discovery");
    expect(res.intent).toBe("curious");
    expect(res.priceBracket).toBe("balanced");
    expect(res.propensityScore).toBeLessThanOrEqual(25);
  });

  it("classifies visitor with dwell >= 20s and searches as consideration + warm", () => {
    const res = computeDeterministicPersona({
      nowMs: NOW_MS,
      searches: [
        { query: "pacote gramado", resultsCount: 5, createdAt: "2026-12-14T10:00:00Z" },
        { query: "hotel centro gramado", resultsCount: 0, createdAt: "2026-12-14T11:00:00Z" },
      ],
      events: [
        {
          eventType: "dwell",
          dwellTimeMs: 32000,
          entityType: "tourism",
          entityId: "trip-1",
          priceCents: 150_000,
          createdAt: "2026-12-14T11:10:00Z",
        },
      ],
    });
    expect(res.buyingStage).toBe("consideration");
    expect(res.intent).toBe("warm");
    expect(res.priceBracket).toBe("premium");
    expect(res.unmetSearches).toEqual(["hotel centro gramado"]);
    expect(res.nextBestAction).toContain("hotel centro gramado");
  });

  it("classifies add_to_cart / pending order / proposal lead as decision + ready_to_buy", () => {
    const res = computeDeterministicPersona({
      nowMs: NOW_MS,
      orders: [{ status: "pending", totalCents: 25_000, createdAt: "2026-12-14T09:00:00Z" }],
      events: [
        {
          eventType: "add_to_cart",
          entityType: "product",
          entityId: "prod-1",
          priceCents: 25_000,
          createdAt: "2026-12-14T09:05:00Z",
        },
      ],
    });
    expect(res.buyingStage).toBe("decision");
    expect(res.intent).toBe("ready_to_buy");
    expect(res.propensityScore).toBeGreaterThanOrEqual(80);
    expect(res.recommendedTone).toBe("agile");
  });

  it("classifies completed 1st purchase within niche window as post_purchase (not ready_to_buy)", () => {
    const res = computeDeterministicPersona({
      nowMs: NOW_MS,
      nicheId: "retail",
      orders: [{ status: "paid", totalCents: 18_000, createdAt: "2026-12-10T12:00:00Z" }],
      customer: {
        totalOrders: 1,
        totalSpentCents: 18_000,
        lastOrderAt: "2026-12-10T12:00:00Z",
      },
    });
    expect(res.buyingStage).toBe("post_purchase");
    expect(res.rfvStage).toBe("first_purchase");
    expect(res.totalPurchases).toBe(1);
    expect(res.avgTicketCents).toBe(18_000);
  });

  it("classifies recurring / promoter / high-ticket customer as retention_vip + vip", () => {
    const res = computeDeterministicPersona({
      nowMs: NOW_MS,
      nicheId: "tourism",
      customer: {
        totalOrders: 3,
        totalSpentCents: 1_500_000,
        lastOrderAt: "2026-11-20T12:00:00Z",
        lastNpsScore: 10,
      },
    });
    expect(res.buyingStage).toBe("retention_vip");
    expect(res.intent).toBe("vip");
    expect(res.rfvStage).toBe("promoter");
    expect(res.priceBracket).toBe("premium");
    expect(res.recommendedTone).toBe("exclusive");
  });

  it("classifies inactive customer beyond niche churn window as churn_risk with recency decay", () => {
    const res = computeDeterministicPersona({
      nowMs: NOW_MS,
      nicheId: "gastronomy", // 45 days churn threshold
      customer: {
        totalOrders: 2,
        totalSpentCents: 12_000,
        lastOrderAt: "2026-08-01T12:00:00Z",
      },
    });
    expect(res.buyingStage).toBe("churn_risk");
    expect(res.rfvStage).toBe("ex_client");
    expect(res.propensityScore).toBeLessThan(35);
    expect(res.recommendedTone).toBe("promotional");
  });

  it("detects bargain_hunter from discount-oriented searches", () => {
    const res = computeDeterministicPersona({
      nowMs: NOW_MS,
      searches: [
        { query: "celular barato promocao", resultsCount: 3, createdAt: "2026-12-14T10:00:00Z" },
      ],
    });
    expect(res.intent).toBe("bargain_hunter");
    expect(res.recommendedTone).toBe("promotional");
  });
});
