import { describe, expect, it } from "vitest";
import {
  ShareTargetDTOSchema,
  isCouponEligibleAt,
  isSafeDistributionUrl,
} from "../model/distribution.schema";

describe("Onda 12 — Distribuição, Cupons e Links Seguros", () => {
  it("rejeita URLs inseguras e aceita URLs canônicas https", () => {
    expect(isSafeDistributionUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeDistributionUrl("https://usewaesy.pages.dev/app/loja")).toBe(true);
    expect(ShareTargetDTOSchema.safeParse({ canonicalUrl: "https://usewaesy.pages.dev/app/loja" }).success).toBe(true);
  });

  it("valida elegibilidade temporal e pedido mínimo de cupons reais", () => {
    const now = Date.parse("2026-12-19T12:00:00Z");
    const coupon = {
      isActive: true,
      startsAt: "2026-12-01T00:00:00Z",
      endsAt: "2026-12-31T23:59:59Z",
      minOrderCents: 10000,
    };
    expect(isCouponEligibleAt(coupon, 15000, now)).toBe(true);
    expect(isCouponEligibleAt(coupon, 5000, now)).toBe(false);
    expect(isCouponEligibleAt({ ...coupon, isActive: false }, 15000, now)).toBe(false);
  });
});
