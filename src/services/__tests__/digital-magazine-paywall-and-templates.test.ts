import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  buildDefaultTabsForTemplate,
  buildDefaultSectionsForTemplate,
} from "@/lib/branded-app-defaults";
import { BRANDED_APP_TEMPLATE_OPTIONS } from "@/components/branded-app/template-wireframe-preview";
import { BRANDED_APP_VERTICAL_PRESETS } from "@/components/branded-app/studio/template-live-token-preview";
import { resolveBrandedAppTemplateForNiche } from "@/services/branded-app.functions";

const mockIdentity = vi.fn();
const mockFrom = vi.fn();

vi.mock("@/lib/server-access", () => ({
  getServerIdentity: () => mockIdentity(),
  assertStoreAccess: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({ from: mockFrom }),
  getAnonServerClient: () => ({ from: mockFrom }),
}));

import { checkReaderAccessToStoreContent } from "@/services/magazine.functions";

describe("Templates news_portal e digital_magazine no App Próprio", () => {
  it("gera abas padrão para news_portal com Notícias, Revista e Assinante", () => {
    const tabs = buildDefaultTabsForTemplate("news_portal");
    const kinds = tabs.map((t) => t.kind);
    expect(kinds).toContain("home");
    expect(kinds).toContain("news");
    expect(kinds).toContain("magazine");
    expect(kinds).toContain("client_portal");
    expect(kinds).toContain("about");
  });

  it("gera abas e todas as 3 seções de revista para digital_magazine e news_portal", () => {
    const tabs = buildDefaultTabsForTemplate("digital_magazine");
    expect(tabs.map((t) => t.kind)).toContain("magazine");

    const magSections = buildDefaultSectionsForTemplate("11111111-1111-1111-1111-111111111111", "digital_magazine");
    const magTypes = magSections.map((s) => s.section_type);
    expect(magTypes).toContain("magazine_issues_rail");
    expect(magTypes).toContain("magazine_next_issue_promo");
    expect(magTypes).toContain("magazine_subscription_cta");
    expect(magTypes).toContain("news_feed");

    const newsSections = buildDefaultSectionsForTemplate("11111111-1111-1111-1111-111111111111", "news_portal");
    const newsTypes = newsSections.map((s) => s.section_type);
    expect(newsTypes).toContain("news_feed");
    expect(newsTypes).toContain("magazine_issues_rail");
    expect(newsTypes).toContain("magazine_next_issue_promo");
    expect(newsTypes).toContain("magazine_subscription_cta");
  });

  it("alinha migration SQL e Zod BFF para templates e 3 blocos de revista", () => {
    const migSql = fs.readFileSync(
      path.resolve("supabase/migrations/20270721000001_magazine_editor_enhancements_and_app_sections.sql"),
      "utf8",
    );
    expect(migSql).toContain("'magazine_issues_rail'");
    expect(migSql).toContain("'magazine_subscription_cta'");
    expect(migSql).toContain("'magazine_next_issue_promo'");
    expect(migSql).toContain("'magazine'");
    expect(migSql).toContain("back_cover_image_url");
    expect(migSql).toContain("is_next_issue_promo");

    const bffSrc = [
      fs.readFileSync(path.resolve("src/services/branded-app.functions.ts"), "utf8"),
      fs.readFileSync(path.resolve("src/lib/branded-app-sections-registry.ts"), "utf8"),
      fs.readFileSync(path.resolve("src/lib/branded-app-templates-library.ts"), "utf8"),
    ].join("\n");
    expect(bffSrc).toContain('"magazine_issues_rail"');
    expect(bffSrc).toContain('"magazine_subscription_cta"');
    expect(bffSrc).toContain('"magazine_next_issue_promo"');
    expect(bffSrc).toContain('"editorial_ad_banner"');
    expect(bffSrc).toContain('"news_portal"');
    expect(bffSrc).toContain('"digital_magazine"');

    const advMigSql = fs.readFileSync(
      path.resolve("supabase/migrations/20270722000001_magazine_advanced_textures_videos_and_layouts.sql"),
      "utf8",
    );
    expect(advMigSql).toContain("'coated_gloss'");
    expect(advMigSql).toContain("'newsprint'");
    expect(advMigSql).toContain("'video_feature'");
    expect(advMigSql).toContain("'editorial_ad_banner'");
    expect(advMigSql).toContain("video_url");
  });

  it("resolve nichos de jornal e revista para os templates corretos", () => {
    expect(resolveBrandedAppTemplateForNiche("jornal regional")).toBe("news_portal");
    expect(resolveBrandedAppTemplateForNiche("portal de notícias")).toBe("news_portal");
    expect(resolveBrandedAppTemplateForNiche("revista mensal")).toBe("digital_magazine");
  });

  it("expõe news_portal e digital_magazine na galeria do App Próprio", () => {
    expect(BRANDED_APP_TEMPLATE_OPTIONS.some((o) => o.id === "news_portal")).toBe(true);
    expect(BRANDED_APP_TEMPLATE_OPTIONS.some((o) => o.id === "digital_magazine")).toBe(true);
    expect(BRANDED_APP_VERTICAL_PRESETS.some((p) => p.id === "news_portal")).toBe(true);
    expect(BRANDED_APP_VERTICAL_PRESETS.some((p) => p.id === "digital_magazine")).toBe(true);
  });
});

describe("Paywall de Assinantes (checkReaderAccessToStoreContent)", () => {
  it("bloqueia visitante não autenticado (prova negativa)", async () => {
    mockIdentity.mockResolvedValue({ user_id: null, store_id: null });
    const res = await checkReaderAccessToStoreContent("store-1");
    expect(res.hasAccess).toBe(false);
    expect(res.reason).toBe("locked");
  });

  it("libera membro do workspace da mesma loja (prova positiva)", async () => {
    mockIdentity.mockResolvedValue({ user_id: "user-1", store_id: "store-1", roles: [] });
    const res = await checkReaderAccessToStoreContent("store-1");
    expect(res.hasAccess).toBe(true);
    expect(res.reason).toBe("member");
  });

  it("libera leitor com assinatura ativa e bloqueia sem assinatura", async () => {
    mockIdentity.mockResolvedValue({ user_id: "reader-1", store_id: null, roles: [] });
    mockFrom.mockImplementation((table: string) => {
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        gt: () => chain,
        limit: () => chain,
        maybeSingle: async () => {
          if (table === "workspace_members") return { data: null };
          if (table === "news_reader_subscriptions") {
            return { data: { id: "sub-1", expires_at: "2099-01-01T00:00:00Z" } };
          }
          return { data: null };
        },
      };
      return chain;
    });

    const activeRes = await checkReaderAccessToStoreContent("store-2");
    expect(activeRes.hasAccess).toBe(true);
    expect(activeRes.reason).toBe("subscriber");

    mockFrom.mockImplementation(() => {
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        gt: () => chain,
        limit: () => chain,
        maybeSingle: async () => ({ data: null }),
      };
      return chain;
    });

    const lockedRes = await checkReaderAccessToStoreContent("store-2");
    expect(lockedRes.hasAccess).toBe(false);
    expect(lockedRes.reason).toBe("locked");
  });
});
