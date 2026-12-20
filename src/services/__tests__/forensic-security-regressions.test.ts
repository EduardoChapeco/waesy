import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { AiChatRequestSchema } from "../ai-pool";
import { AppPortalFinancialSummaryDTOSchema } from "@/features/branded-app/model/digital-pass.schema";
import {
  QuickCommerceInstallmentOptionDTOSchema,
  computeInstallmentOptionsFromQuote,
} from "@/features/branded-app/model/quick-commerce.schema";
import { SUPPORTED_ACTIONS } from "../../../supabase/functions/_shared/infotravel";

const readRepoFile = (relPath: string) =>
  fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");

describe("Onda 43 — Forensic P0/P1 Security & Parity Regressions", () => {
  it("B-01: orders.functions.ts enforces targetStoreId in every assertStoreAccess call", () => {
    const src = readRepoFile("src/services/orders.functions.ts");
    const calls = src.match(/assertStoreAccess\([^)]+\)/g) || [];
    expect(calls.length).toBeGreaterThanOrEqual(3);
    for (const call of calls) {
      expect(call).toContain("targetStoreId");
    }
  });

  it("B-02: fiscal-nfe.functions.ts enforces targetStoreId, masks api_token, and avoids Math.random for tokens", () => {
    const src = readRepoFile("src/services/fiscal-nfe.functions.ts");
    expect(src).not.toMatch(/assertStoreAccess\(identity,\s*\["owner",\s*"admin"\]\)/);
    expect(src).toContain('api_token: config.api_token ? "••••••••" : null');
    expect(src).toContain("crypto.getRandomValues");
    expect(src).not.toContain("Math.random().toString(36)");
  });

  it("B-03: billing-ledger.functions.ts requires requirePlatformAdmin on recordMobilityBilateralPlatformFee", () => {
    const src = readRepoFile("src/services/billing-ledger.functions.ts");
    const idx = src.indexOf("export const recordMobilityBilateralPlatformFee");
    expect(idx).toBeGreaterThan(-1);
    const slice = src.slice(idx, idx + 400);
    expect(slice).toContain("await requirePlatformAdmin()");
  });

  it("B-04: cms-collections.functions.ts verifies collection ownership and scopes public queries by store_id", () => {
    const src = readRepoFile("src/services/cms-collections.functions.ts");
    const ownershipChecks = src.match(/coleção CMS não pertence à loja autorizada/g) || [];
    expect(ownershipChecks.length).toBeGreaterThanOrEqual(2);
    expect(src).toMatch(/\.eq\("store_id",\s*targetStoreId\)\s*\.in\("collection_id",\s*colIds\)/);
  });

  it("B-05: lead-forms.functions.ts checks RETURNING id on lead_forms update before modifying lead_form_fields", () => {
    const src = readRepoFile("src/services/lead-forms.functions.ts");
    expect(src).toContain("formulário não pertence à loja autorizada");
  });

  it("B-06/B-10/B-11: classifieds.functions.ts uses isPlatformAdminIdentity, guards expireAbandonedPromotionCheckouts, and restricts subscriber status transitions", () => {
    const src = readRepoFile("src/services/classifieds.functions.ts");
    expect(src).not.toContain('["admin", "master", "superadmin", "platform_admin"].includes(');
    const expireIdx = src.indexOf("export const expireAbandonedPromotionCheckouts");
    expect(src.slice(expireIdx, expireIdx + 500)).toContain("await requirePlatformAdmin()");
    expect(src).toContain('!isSeller && !["canceled", "paused"].includes(input.status)');
  });

  it("B-07/B-08/B-09: pixels, service-packages, condicionais, intranet and store-flyers pass explicit storeId to assertStoreAccess", () => {
    expect(readRepoFile("src/services/pixels.functions.ts")).toContain(
      'assertStoreAccess(identity, ["owner", "admin"], targetStoreId)',
    );
    expect(readRepoFile("src/services/service-packages.functions.ts")).toContain(
      'assertStoreAccess(identity, ["owner", "admin", "manager", "seller"], storeId)',
    );
    expect(readRepoFile("src/services/condicionais.functions.ts")).toContain(
      'assertStoreAccess(identity, ["owner", "admin", "seller", "manager"], targetStoreId)',
    );
    expect(readRepoFile("src/services/store-flyers.functions.ts")).toContain(
      'assertStoreAccess(identity, ["owner", "admin", "manager"], targetStoreId)',
    );
    const intranetSrc = readRepoFile("src/services/intranet.functions.ts");
    expect(intranetSrc).not.toMatch(/assertStoreAccess\(identity,\s*\[[^\]]+\]\);/);
  });

  it("C-01/C-02/C-03/C-04/C-10: Meta webhooks enforce per-entry secret parity, sanitize PostgREST IDs, and restrict Messenger attachment hosts", () => {
    const messenger = readRepoFile("src/routes/api.webhooks.messenger.ts");
    expect(messenger).toContain("timingSafeCompare(entryExpectedSecret, appSecret)");
    expect(messenger).toContain('host.endsWith(".fbcdn.net")');
    expect(messenger).toContain('redirect: "manual"');

    const instagram = readRepoFile("src/services/instagram-webhook.server.ts");
    expect(instagram).toContain("timingSafeCompare(entryExpectedSecret, appSecret)");

    const metaAds = readRepoFile("src/routes/api.webhooks.meta-ads.ts");
    expect(metaAds).toContain("verifiedByokStoreId");

    const whatsapp = readRepoFile("src/routes/api.webhooks.whatsapp.ts");
    expect(whatsapp).toContain("timingSafeCompare(credSecret, appSecret)");
  });

  it("C-05: ai-agent-squad-orchestrator.functions.ts requires authenticated identity and caps prompt length", () => {
    const src = readRepoFile("src/services/ai-agent-squad-orchestrator.functions.ts");
    expect(src).toContain("Autenticação obrigatória para executar Squads de IA.");
    expect(src).toContain(".max(8000");
  });

  it("C-06: multi-domain-payment-settlement.service.ts validates receivable status & amountCents before settling", () => {
    const src = readRepoFile("src/services/multi-domain-payment-settlement.service.ts");
    expect(src).toContain("amountCents < expectedCents");
    expect(src).toContain('.neq("status", "paid")');
  });

  it("C-08: AiChatRequestSchema rejects oversized prompts, oversized maxTokens, and path-traversal model names", () => {
    expect(
      AiChatRequestSchema.safeParse({
        provider: "gemini",
        model: "../../v1/keys",
        messages: [{ role: "user", content: "oi" }],
      }).success,
    ).toBe(false);

    expect(
      AiChatRequestSchema.safeParse({
        provider: "openrouter",
        maxTokens: 999999,
        messages: [{ role: "user", content: "oi" }],
      }).success,
    ).toBe(false);

    expect(
      AiChatRequestSchema.safeParse({
        provider: "gemini",
        model: "gemini-2.5-flash",
        maxTokens: 1024,
        messages: [{ role: "user", content: "olá" }],
      }).success,
    ).toBe(true);
  });

  it("C-11: infotravel SUPPORTED_ACTIONS does not publicly expose authenticate", () => {
    expect((SUPPORTED_ACTIONS as readonly string[]).includes("authenticate")).toBe(false);
    expect((SUPPORTED_ACTIONS as readonly string[]).includes("search_hotels")).toBe(true);
  });

  it("D-03/D-04: disambiguated Branded App DTOs parse valid payloads cleanly", () => {
    expect(
      AppPortalFinancialSummaryDTOSchema.safeParse({
        period: "30d",
        currency: "BRL",
        availableCents: 12000,
        pendingCents: 3000,
        grossRevenueCents: 15000,
        deltaPercent: 5.5,
        asOf: "2026-12-19T12:00:00.000Z",
      }).success,
    ).toBe(true);

    const opts = computeInstallmentOptionsFromQuote({
      quoteId: "q-1",
      totalCents: 10000,
      maxInstallments: 3,
      feeBearer: "merchant",
    });
    expect(opts).toHaveLength(3);
    expect(QuickCommerceInstallmentOptionDTOSchema.safeParse(opts[0]).success).toBe(true);
  });

  it("A-06: trust-badges and size-guide-table do not inject synthetic runtime defaults", () => {
    const trust = readRepoFile("src/components/commerce/dynamic-sections/trust-badges.tsx");
    expect(trust).toContain("const rawList = Array.isArray(explicitList) ? explicitList : [];");
    const size = readRepoFile("src/components/commerce/dynamic-sections/size-guide-table.tsx");
    expect(size).toContain("rows = [],");
    expect(size).toContain("if (!Array.isArray(rows) || rows.length === 0)");
  });
});
