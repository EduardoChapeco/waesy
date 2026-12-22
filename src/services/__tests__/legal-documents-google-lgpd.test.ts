import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_POLICIES_BY_SLUG } from "@/lib/legal/canonical-legal-docs";

describe("Canonical Legal Documents v4.0 (Google OAuth, Ads, Limited Use, LGPD & Test Data)", () => {
  const root = process.cwd();

  it("exposes all 5 fallback policy slugs in DEFAULT_POLICIES_BY_SLUG with version 4.0", () => {
    for (const slug of ["cookies", "isencao", "uso-de-ia", "lojistas", "entregadores"]) {
      const doc = DEFAULT_POLICIES_BY_SLUG[slug];
      expect(doc, slug).toBeDefined();
      expect(doc.version).toBe("4.0");
      expect(doc.content_markdown.length).toBeGreaterThan(150);
    }
  });

  it("includes Google OAuth, Ads, Data Manager, Limited Use, revocation, trackers and test data disclosures", () => {
    const priv = fs.readFileSync(path.resolve(root, "src/routes/_store.privacidade.tsx"), "utf8");
    const termos = fs.readFileSync(path.resolve(root, "src/routes/_store.termos.tsx"), "utf8");
    const privacyEn = fs.readFileSync(path.resolve(root, "src/routes/_store.privacy.tsx"), "utf8");
    const migration = fs.readFileSync(
      path.resolve(root, "supabase/migrations/20271001000000_update_legal_documents_google_oauth_lgpd_v4.sql"),
      "utf8",
    );

    for (const src of [priv, privacyEn, migration]) {
      expect(src).toContain("Limited Use");
      expect(src).toContain("adwords");
      expect(src).toContain("myaccount.google.com/permissions");
      expect(src).toContain("waesy_cookie_consent");
      expect(src).toContain("Supabase");
      expect(src).toContain("Cloudflare");
    }

    expect(termos).toContain("Google API Services User Data Policy");
    expect(termos).toContain("/politicas/isencao");
    expect(termos).toContain("/politicas/uso-de-ia");
    expect(termos).toContain("/politicas/cookies");

    for (const slug of ["termos", "privacidade", "cookies", "isencao", "uso-de-ia", "lojistas", "entregadores"]) {
      expect(migration).toContain(`'${slug}'`);
    }
  });

  it("guards VITE_*_API_KEY and literal AIza keys in check-client-server-leak.mjs", () => {
    const guard = fs.readFileSync(path.resolve(root, "scripts/check-client-server-leak.mjs"), "utf8");
    expect(guard).toContain("VITE_(GEMINI|FIRECRAWL|STEEL|OPENAI|ANTHROPIC|GROQ|OPENROUTER)_API_KEY");
    expect(guard).toContain("AIza[0-9A-Za-z_-]{35}");
  });
});
