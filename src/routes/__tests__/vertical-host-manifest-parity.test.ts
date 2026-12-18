import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  CANONICAL_VERTICAL_SUBSYSTEMS,
  resolveSubsystemFromHost,
  resolveSubsystemHref,
} from "@/lib/vertical-subsystems";
import { resolveBrandContextFromHost } from "@/lib/multi-brand-engine";

describe("Vertical Host, Brand & PWA Manifest End-to-End Parity", () => {
  it("resolveSubsystemFromHost normalizes protocol, uppercase, port, path, and trailing dot for every canonical vertical", () => {
    for (const sub of CANONICAL_VERTICAL_SUBSYSTEMS) {
      const variants = [
        sub.canonicalDomain,
        sub.canonicalDomain.toUpperCase(),
        `${sub.canonicalDomain}:443`,
        `${sub.canonicalDomain}.`,
        `https://${sub.canonicalDomain}/painel`,
      ];
      for (const v of variants) {
        const resolved = resolveSubsystemFromHost(v);
        expect(resolved?.id, `Expected ${v} to resolve to ${sub.id}`).toBe(sub.id);
      }
    }
  });

  it("resolveBrandContextFromHost agrees with resolveSubsystemFromHost for all saas_brand verticals with brandVerticalId", () => {
    const branded = CANONICAL_VERTICAL_SUBSYSTEMS.filter(
      (s) => s.category === "saas_brand" && s.brandVerticalId && s.brandVerticalId !== "waesy_studio",
    );
    expect(branded.length).toBeGreaterThanOrEqual(7);
    for (const sub of branded) {
      const brand = resolveBrandContextFromHost(sub.canonicalDomain);
      expect(brand.id, `Brand mismatch for ${sub.canonicalDomain}`).toBe(sub.brandVerticalId);
      const brandUpper = resolveBrandContextFromHost(`HTTPS://${sub.canonicalDomain.toUpperCase()}:443/`);
      expect(brandUpper.id).toBe(sub.brandVerticalId);
    }
  });

  it("resolveSubsystemHref emits external subdomain URL on *.waesy.com.br and internal path on localhost", () => {
    const turis = CANONICAL_VERTICAL_SUBSYSTEMS.find((s) => s.id === "turis")!;
    expect(resolveSubsystemHref(turis, "https://waesy.com.br/")).toEqual({
      href: "https://turis.waesy.com.br",
      external: true,
    });
    expect(resolveSubsystemHref(turis, "turis.waesy.com.br.")).toEqual({
      href: "https://turis.waesy.com.br",
      external: false,
    });
    expect(resolveSubsystemHref(turis, "localhost:3000")).toEqual({
      href: "/painel?vertical=turis",
      external: false,
    });
  });

  it("guards platform root leakage across __root.tsx, _store.tsx, api.pwa.manifest[.]json.ts, app.$slug.tsx, painel.tsx and _store.index.tsx", () => {
    const rootSrc = fs.readFileSync(path.resolve(process.cwd(), "src/routes/__root.tsx"), "utf8");
    const storeSrc = fs.readFileSync(path.resolve(process.cwd(), "src/routes/_store.tsx"), "utf8");
    const manifestSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/api.pwa.manifest[.]json.ts"),
      "utf8",
    );
    const appSlugSrc = fs.readFileSync(path.resolve(process.cwd(), "src/routes/app.$slug.tsx"), "utf8");
    const painelSrc = fs.readFileSync(path.resolve(process.cwd(), "src/routes/painel.tsx"), "utf8");
    const indexSrc = fs.readFileSync(path.resolve(process.cwd(), "src/routes/_store.index.tsx"), "utf8");

    expect(rootSrc).toContain("store?.resolved_by_host && !store?.is_platform_root");
    expect(storeSrc).toContain("storeData?.resolved_by_host && !storeData?.is_platform_root");
    expect(storeSrc).toContain("isPublicVerticalLanding");
    expect(manifestSrc).toContain("isFetchedPlatformRoot");
    expect(manifestSrc).toContain("resolveSubsystemFromHost");
    expect(appSlugSrc).toContain("waesy-matriz");
    expect(appSlugSrc).toContain("Ir para o Início");
    expect(painelSrc).toContain("loaderDeps:");
    expect(indexSrc).toContain("if (hostVertical?.landing && !forceVitrineMode)");
    expect(indexSrc).toContain("if (willShowSalesLanding)");
  });
});
