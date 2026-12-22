import { describe, expect, it } from "vitest";
import { isStorePlanExempt } from "@/lib/architecture/module-plan-governance";
import { resolveStorePlanScope } from "@/lib/architecture/vertical-entitlement";
import { getAllowedLocationIds } from "@/lib/identity-core";
import { resolveCanonicalCookieDomain, getLegacyCookieDomainsToPurge } from "@/lib/auth-cookie-sanitizer";
import { isAllowedOAuthOrigin, normalizeInternalReturnPath } from "@/lib/return-path";
import { resolveBrandContextFromHost } from "@/lib/multi-brand-engine";
import { generateBarcodeSVG } from "@/lib/barcode-generator";
import { buildIngestCorsHeaders } from "@/lib/travel-operator-sync";

describe("Security Audit P0/P1 Regressions — Auth, Tenant, Vertical & XSS", () => {
  it("blocks plan exemption spoofing via store name or slug containing 'excelencia tour'", () => {
    expect(
      isStorePlanExempt({
        id: "store-attacker",
        name: "Padaria Excelencia Tour",
        slug: "excelencia-tour",
        settings: {},
      } as any),
    ).toBe(false);

    expect(
      isStorePlanExempt({
        id: "store-root",
        name: "Root",
        slug: "root",
        is_platform_root: true,
        settings: {},
      } as any),
    ).toBe(true);
  });

  it("blocks free-tier brand_origin='waesy_studio' or 'pro' from granting all-vertical access", () => {
    const scope = resolveStorePlanScope({
      subscription_tier: "free",
      brand_origin: "waesy_studio",
      vertical_sku: "waesy_retail_commerce",
    } as any);
    expect(scope.hasAllAccess).toBe(false);

    const proScope = resolveStorePlanScope({
      subscription_tier: "free",
      brand_origin: "pro",
    } as any);
    expect(proScope.hasAllAccess).toBe(false);
  });

  it("fails closed in getAllowedLocationIds when storeId or membership is missing", () => {
    expect(
      getAllowedLocationIds(
        { id: "u1", role: "staff", store_id: null, memberships: [] } as any,
        "store-other",
      ),
    ).toEqual([]);
  });

  it("prevents cookie domain spoofing via substring match (evil-waesy.com.br)", () => {
    expect(resolveCanonicalCookieDomain("turis.waesy.com.br")).toBe(".waesy.com.br");
    expect(resolveCanonicalCookieDomain("waesy.com.br")).toBe(".waesy.com.br");
    expect(resolveCanonicalCookieDomain("evil-waesy.com.br")).toBeUndefined();
    expect(resolveCanonicalCookieDomain("waesy.com.br.attacker.com")).toBeUndefined();
    expect(getLegacyCookieDomainsToPurge("evil-waesy.com.br")).not.toContain(".waesy.com.br");
  });

  it("blocks open redirects, http:// downgrade on prod hosts, and control chars", () => {
    expect(normalizeInternalReturnPath("/workspace", "/")).toBe("/workspace");
    expect(normalizeInternalReturnPath("//evil.example", "/")).toBe("/");
    expect(normalizeInternalReturnPath("https://evil.example", "/")).toBe("/");
    expect(normalizeInternalReturnPath("/ok\r\nSet-Cookie:x", "/")).toBe("/");
    expect(normalizeInternalReturnPath("/foo://bar", "/")).toBe("/");

    expect(isAllowedOAuthOrigin("https://turis.waesy.com.br")).toBe(true);
    expect(isAllowedOAuthOrigin("http://turis.waesy.com.br")).toBe(false);
    expect(isAllowedOAuthOrigin("http://waesy.com.br")).toBe(false);
    expect(isAllowedOAuthOrigin("http://localhost:3000")).toBe(true);
    expect(isAllowedOAuthOrigin("https://waesy.com.br.evil.com")).toBe(false);
  });

  it("prevents spoofed hosts from matching SaaS vertical brand contexts", () => {
    expect(resolveBrandContextFromHost("turis.waesy.com.br").id).toBe("turis");
    expect(resolveBrandContextFromHost("turis.attacker.com").id).toBe("waesy");
  });

  it("strictly validates origins in buildIngestCorsHeaders", () => {
    const ok = buildIngestCorsHeaders(
      new Request("https://waesy.com.br/api/v1/ingest/infotravel-quotes", {
        headers: { origin: "https://turis.waesy.com.br" },
      }),
    );
    expect(ok["access-control-allow-origin"]).toBe("https://turis.waesy.com.br");

    const bad = buildIngestCorsHeaders(
      new Request("https://waesy.com.br/api/v1/ingest/infotravel-quotes", {
        headers: { origin: "https://waesy.com.br.evil.example" },
      }),
    );
    expect(bad["access-control-allow-origin"]).toBe("null");
  });

  it("escapes XML/HTML inside generateBarcodeSVG to prevent XSS", () => {
    const svg = generateBarcodeSVG('<script>alert(1)</script>');
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;");
  });
});
