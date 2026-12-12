import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  escapePostgrestLikePattern,
  sanitizePublicStoreSettings,
} from "@/services/branded-app/branded-app-queries.server";
import { sanitizeBrandedAppHref } from "@/lib/branded-app-links";

describe("Fase 2 & 4 — Blindagem Zero-Trust, Anti-Vazamento e Multi-Tenant (Adversarial)", () => {
  it("sanitizePublicStoreSettings remove 100% de segredos, tokens, webhooks e PII (Projection Allowlist)", () => {
    const rawSettings = {
      bio: "Agência oficial de viagens",
      business_hours: "Seg-Sex 08h-18h",
      delivery_fee_cents: 500,
      meta_pixel_id: "123456789",
      // Chaves proibidas / sensíveis
      stripe_secret_key: "sk_live_secret",
      evolution_api_key: "evo_123",
      wasender_token: "ws_tok",
      webhook_secret: "whsec_999",
      infotravel_password: "secret_password",
      wooba_credential: "wooba_cred",
      pix_key: "123.456.789-00",
      cpf: "12345678900",
      bank_account: "0001-9",
      unknown_internal_flag: true,
    };

    const safe = sanitizePublicStoreSettings(rawSettings);
    expect(safe.bio).toBe("Agência oficial de viagens");
    expect(safe.business_hours).toBe("Seg-Sex 08h-18h");
    expect(safe.delivery_fee_cents).toBe(500);
    expect(safe.meta_pixel_id).toBe("123456789");

    expect(safe).not.toHaveProperty("stripe_secret_key");
    expect(safe).not.toHaveProperty("evolution_api_key");
    expect(safe).not.toHaveProperty("wasender_token");
    expect(safe).not.toHaveProperty("webhook_secret");
    expect(safe).not.toHaveProperty("infotravel_password");
    expect(safe).not.toHaveProperty("wooba_credential");
    expect(safe).not.toHaveProperty("pix_key");
    expect(safe).not.toHaveProperty("cpf");
    expect(safe).not.toHaveProperty("bank_account");
    expect(safe).not.toHaveProperty("unknown_internal_flag");
  });

  it("escapePostgrestLikePattern neutraliza curingas LIKE e injeção de filtro .or()", () => {
    expect(escapePostgrestLikePattern("pacote%barato_2026")).toBe("pacote\\%barato\\_2026");
    expect(escapePostgrestLikePattern("a,id.eq.1,b)")).toBe("a id.eq.1 b");
    expect(escapePostgrestLikePattern("bad\x00input")).toBe("");
    expect(escapePostgrestLikePattern("   ")).toBe("");
  });

  it("sanitizeBrandedAppHref bloqueia XSS, protocolos perigosos, open-redirect e rotas cross-tenant", () => {
    expect(sanitizeBrandedAppHref("javascript:alert(1)", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("data:text/html,<script>alert(1)</script>", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("//evil.com/phish", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("https://user:pass@evil.com", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("/conta", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("/mercado", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("/app/outra-loja", { storeSlug: "minha-loja" })).toBeNull();

    expect(sanitizeBrandedAppHref("/app/minha-loja", { storeSlug: "minha-loja" })).toBe("/app/minha-loja");
    expect(sanitizeBrandedAppHref("#ofertas", { storeSlug: "minha-loja" })).toBe("#ofertas");
    expect(sanitizeBrandedAppHref("https://parceiro.com.br/info", { storeSlug: "minha-loja" })).toBe(
      "https://parceiro.com.br/info",
    );
  });

  it("migration Zero-Trust aplica FORCE ROW LEVEL SECURITY e isolamento de tenant em store-assets sem SVG", () => {
    const sqlPath = path.resolve(
      process.cwd(),
      "supabase/migrations/20270803000000_branded_app_zero_trust_rls_and_storage_tenant_isolation.sql",
    );
    const sql = fs.readFileSync(sqlPath, "utf8");
    expect(sql).toContain("FORCE ROW LEVEL SECURITY");
    expect(sql).toContain("store_pwa_configs");
    expect(sql).toContain("store_page_sections");
    expect(sql).toContain("store_app_client_tokens");
    expect(sql).toContain("store_support_tickets");
    expect(sql).toContain("storage.foldername(name)");
    expect(sql).not.toContain("'image/svg+xml'");
  });

  it("verifica contratos modulares criados e validação .strict() no SaveAppSectionSchema", () => {
    const root = process.cwd();
    const expectedFiles = [
      "src/components/branded-app/renderers/BlocksLayoutWrapper.tsx",
      "src/components/branded-app/studio/BrandedAppAiPanel.tsx",
      "src/services/branded-app/branded-app-queries.server.ts",
      "src/services/branded-app/public-runtime.functions.ts",
      "src/services/branded-app/client-portal.functions.ts",
      "src/services/branded-app/studio-admin.functions.ts",
    ];
    for (const rel of expectedFiles) {
      expect(fs.existsSync(path.join(root, rel)), `Missing modular file: ${rel}`).toBe(true);
    }

    const bffSrc = fs.readFileSync(path.join(root, "src/services/branded-app.functions.ts"), "utf8");
    expect(bffSrc).toContain("}).strict();");
  });
});
