import { describe, expect, it } from "vitest";
import {
  CheckInInputSchema,
  evaluatePassRedemption,
  maskSensitiveValue,
} from "../model/digital-pass.schema";

describe("Onda 11 — Passes Digitais QR/PIN e Privacidade", () => {
  it("bloqueia reuso, expiração e revogação de passes", () => {
    const now = Date.parse("2026-12-19T12:00:00Z");
    expect(evaluatePassRedemption({ status: "active", validUntil: "2026-12-20T00:00:00Z" }, now)).toEqual({ allowed: true, reason: "ok" });
    expect(evaluatePassRedemption({ status: "used", validUntil: "2026-12-20T00:00:00Z" }, now)).toEqual({ allowed: false, reason: "used" });
    expect(evaluatePassRedemption({ status: "revoked", validUntil: null }, now)).toEqual({ allowed: false, reason: "revoked" });
    expect(evaluatePassRedemption({ status: "active", validUntil: "2026-12-10T00:00:00Z" }, now)).toEqual({ allowed: false, reason: "expired" });
  });

  it("mascara valores quando modo privacidade está ativo e valida check-in", () => {
    expect(maskSensitiveValue("R$ 1.250,00", true)).toBe("••••••");
    expect(maskSensitiveValue("R$ 1.250,00", false)).toBe("R$ 1.250,00");
    expect(CheckInInputSchema.safeParse({ passId: "p1", tokenOrPin: "082444", idempotencyKey: "idem_123456" }).success).toBe(true);
  });
});
