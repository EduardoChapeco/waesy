import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Google P0 Security, XSS, Consent Mode v2 & Ads OAuth origin", () => {
  const root = process.cwd();

  it("sanitizes GTM, GA4, and Google Ads IDs in __root.tsx before SSR script injection", () => {
    const src = fs.readFileSync(path.resolve(root, "src/routes/__root.tsx"), "utf8");
    expect(src).toContain("/^G-[A-Z0-9]+$/i");
    expect(src).toContain("/^AW-\\d+$/");
    expect(src).toContain("/^[A-Za-z0-9_-]+$/");
    expect(src).toContain("/^GTM-[A-Z0-9]+$/i");
  });

  it("does not hardcode GRANTED consent in Data Manager or StoreAnalyticsInjector", () => {
    const ads = fs.readFileSync(path.resolve(root, "src/services/ads.functions.ts"), "utf8");
    const pixels = fs.readFileSync(path.resolve(root, "src/services/pixels.functions.ts"), "utf8");
    const injector = fs.readFileSync(path.resolve(root, "src/components/analytics/StoreAnalyticsInjector.tsx"), "utf8");

    expect(ads).toContain('data.consentGranted === true ? "GRANTED" : "DENIED"');
    expect(pixels).toContain("consentGranted: data.consentGranted === true");
    expect(pixels).not.toContain("consentGranted: true,");
    expect(injector).toContain('waesy_cookie_consent');
    expect(injector).toContain('hasMarketingConsent ? "granted" : "denied"');
  });

  it("passes originUrl from both Ads OAuth UI callers", () => {
    const anuncios = fs.readFileSync(path.resolve(root, "src/routes/workspace.marketing.anuncios.tsx"), "utf8");
    const integracoes = fs.readFileSync(path.resolve(root, "src/routes/workspace.configuracoes.integracoes.tsx"), "utf8");

    expect(anuncios).toContain('originUrl: typeof window !== "undefined" ? window.location.origin : undefined');
    const occurrences = integracoes.match(/originUrl: typeof window !== "undefined" \? window\.location\.origin : undefined/g) || [];
    expect(occurrences.length).toBeGreaterThanOrEqual(2);
  });

  it("removes VITE_*_API_KEY reads from api-orchestrator.functions.ts", () => {
    const orch = fs.readFileSync(path.resolve(root, "src/services/api-orchestrator.functions.ts"), "utf8");
    expect(orch).not.toContain("VITE_GEMINI_API_KEY");
    expect(orch).not.toContain("VITE_FIRECRAWL_API_KEY");
    expect(orch).not.toContain("VITE_STEEL_API_KEY");
  });
});
