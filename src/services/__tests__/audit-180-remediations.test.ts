import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizePrometheeArticle } from "@/lib/news/news-studio-templates";
import { resolveStoreContext } from "@/services/builder.functions";

describe("Auditoria Independente 180 MF/CF — Regressões B1 (P0/P1/P2)", () => {
  it("P0: resolveStoreContext rejeita targetStoreId de outro tenant (sem fallback silencioso)", async () => {
    await expect(
      resolveStoreContext(
        {
          id: "user-a",
          role: "owner",
          store_id: "store-a",
          memberships: [{ store_id: "store-a", role: "owner" }],
        },
        "store-b",
      ),
    ).rejects.toThrow("Acesso negado à loja solicitada.");
  });

  it("P0: resolveStoreContext permite targetStoreId quando pertence às memberships ou admin global", async () => {
    const allowedMember = await resolveStoreContext(
      {
        id: "user-a",
        role: "manager",
        store_id: "store-a",
        memberships: [{ store_id: "store-b", role: "editor" }],
      },
      "store-b",
    );
    expect(allowedMember).toBe("store-b");

    const allowedAdmin = await resolveStoreContext(
      {
        id: "admin-1",
        role: "platform_admin",
        store_id: "store-a",
      },
      "store-c",
    );
    expect(allowedAdmin).toBe("store-c");
  });

  it("P0: builder.functions remove fallback global de news_articles e protege listExperienceDocuments", () => {
    const src = fs.readFileSync(path.resolve("src/services/builder.functions.ts"), "utf8");
    expect(src).not.toContain("if (hydratedNewsArticles.length === 0)");
    expect(src).toContain("requestedStoreId: input?.store_id || undefined,");
  });

  it("P0: news.functions isola sponsors públicos, exige storeId em social schedules e filtra scheduled/oculto", () => {
    const src = fs.readFileSync(path.resolve("src/services/news.functions.ts"), "utf8");
    expect(src).toContain("export const PUBLIC_SPONSOR_COLUMNS =");
    expect(src).not.toContain("magic_token,");
    expect(src).toContain('assertStoreAccess(identity, ["owner", "admin", "manager", "editor"], storeId)');
    expect(src).toContain('assertStoreAccess(identity, ["owner", "admin", "manager", "editor"], identity.store_id)');
    expect(src).toContain('or("editorial_stage.is.null,editorial_stage.neq.oculto")');
    expect(src).toContain('contentType === "image/svg+xml"');
    expect(src).toContain('redirect: "manual"');
    expect(src).toContain("internal_notes: _internalNotes");
    expect(src).toContain("document_id: _documentId");
  });

  it("P0: sponsors.functions valida URLs contra javascript: e checa dono do sponsor em createSponsorCreativeFn", () => {
    const src = fs.readFileSync(path.resolve("src/services/sponsors.functions.ts"), "utf8");
    expect(src).toContain("isSafeUrlString");
    expect(src).toContain('parsed.protocol === "https:" || parsed.protocol === "http:"');
    const occurrences = src.split("parentSponsor").length - 1;
    // Deve existir apenas dentro de createSponsorCreativeFn (1 declaração + 1 check)
    expect(occurrences).toBe(2);
  });

  it("P0: studio.functions remove UUID nil fallback, exige auth em IA e falha honesto em publish", () => {
    const src = fs.readFileSync(path.resolve("src/services/studio.functions.ts"), "utf8");
    expect(src).not.toContain("00000000-0000-0000-0000-000000000000");
    expect(src).toContain("Autenticação necessária para gerar carrossel.");
    expect(src).toContain("Autenticação necessária para refinar slide com IA.");
    expect(src).toContain("Falha ao publicar carrossel no Feed Social.");
  });

  it("P0/P1: lead-forms exige consentimento explícito em quick signup e barra ingestão de spam", () => {
    const src = fs.readFileSync(path.resolve("src/services/lead-forms.functions.ts"), "utf8");
    expect(src).toContain("consentAccepted: z.boolean().optional()");
    expect(src).toContain("is_consent_lgpd: data.consentAccepted === true");
    expect(src).toContain('if (routingTarget !== "task_inbox" && !isSpam)');
  });

  it("P0/P1: SEO JSON-LD escapa '<', notFound não é engolido e embed suporta YouTube/Vimeo/audio", () => {
    const seoSrc = fs.readFileSync(path.resolve("src/lib/seo/universal-seo-head.ts"), "utf8");
    expect(seoSrc).toContain('JSON.stringify(jsonLd).replace(/</g, "\\\\u003c")');

    const slugSrc = fs.readFileSync(path.resolve("src/routes/_store.noticias.$slug.tsx"), "utf8");
    expect(slugSrc).toContain('JSON.stringify(jsonLd).replace(/</g, "\\\\u003c")');
    expect(slugSrc).toContain("renderArticleVideoEmbed");
    expect(slugSrc).toContain("youtube-nocookie.com/embed/");
    expect(slugSrc).toContain("player.vimeo.com/video/");
    expect(slugSrc).toContain("muted={isCover}");
    expect(slugSrc).toContain("isSafeExternalHref((article as any).source_url)");
    expect(slugSrc.indexOf("throw notFound()")).toBeGreaterThan(slugSrc.indexOf("} catch (err) {"));
  });

  it("P1: normalizePrometheeArticle não fabrica cidade, breaking flag nem likesCount a partir de views", () => {
    const art = normalizePrometheeArticle(
      {
        title: "Nota de teste sem cidade",
        category: "Economia",
        views_count: 999,
      },
      0,
    );
    expect(art.city).toBe("");
    expect(art.state).toBe("");
    expect(art.isBreaking).toBe(false);
    expect(art.likesCount).toBe(0);
  });

  it("P1: renderNewsArtToPngDataUrl usa baseWidth (nunca width escalado) após ctx.scale", () => {
    const src = fs.readFileSync(path.resolve("src/lib/news/news-studio-templates.ts"), "utf8");
    expect(src).not.toContain("width - 184");
    expect(src).not.toContain("width - 192");
    expect(src).not.toContain("width - 240");
    expect(src).not.toContain("width - 250");
    expect(src).toContain("baseWidth - 184");
    expect(src).toContain("baseWidth - 192");
    expect(src).toContain("baseWidth - 250");
  });

  it("P1/P2: BrandedApp, Studio Marketing, Lightbox, FeedBlock e Sitemap corrigidos", () => {
    const marketingStudio = fs.readFileSync(path.resolve("src/routes/workspace.marketing.studio.tsx"), "utf8");
    expect(marketingStudio).not.toContain('regionHint: "vale_do_paraiba"');
    expect(marketingStudio).toContain('ratio === "4:5" ? 4 / 5');

    const appShell = fs.readFileSync(path.resolve("src/components/branded-app/branded-app-shell.tsx"), "utf8");
    expect(appShell).toContain("initialSponsors={bundle.sponsors || []}");

    const picker = fs.readFileSync(
      path.resolve("src/components/branded-app/studio/branded-app-section-picker.tsx"),
      "utf8",
    );
    expect(picker).toContain("[allSections, category, search, storeNiche]");

    const views = fs.readFileSync(
      path.resolve("src/components/branded-app/renderers/native-interactive-views.tsx"),
      "utf8",
    );
    expect(views).toContain("const [consent, setConsent] = useState(false);");

    const lightbox = fs.readFileSync(path.resolve("src/components/community/media-lightbox-modal.tsx"), "utf8");
    expect(lightbox).toContain("enabled: isOpen && isRealPostId");
    expect(lightbox).toContain('role="dialog"');
    expect(lightbox).toContain('e.key === "Escape"');

    const feedBlock = fs.readFileSync(
      path.resolve("src/components/builder/blocks/PrometheeNewsFeedBlock.tsx"),
      "utf8",
    );
    expect(feedBlock).not.toContain("minedRaw.length > 0 ? minedRaw : customRaw");
    expect(feedBlock).not.toContain("customRaw.length > 0 ? customRaw : minedRaw");

    const adSlot = fs.readFileSync(path.resolve("src/components/news/editorial-ad-slot.tsx"), "utf8");
    expect(adSlot).toContain("if (!isValidStoreUuid)");

    const sitemap = fs.readFileSync(path.resolve("src/services/sitemap-data.server.ts"), "utf8");
    expect(sitemap).toContain("fortyEightHoursAgo");
    expect(sitemap).not.toContain("fallbackArticles");
  });
});
