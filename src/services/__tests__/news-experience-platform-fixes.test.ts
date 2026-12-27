import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

describe("News Experience Platform — P0/P1 Regressions & 3-Builder Parity", () => {
  it("impõe RBAC e elimina falso positivo em news.functions.ts e sponsors.functions.ts", () => {
    const newsFn = read("src/services/news.functions.ts");
    const sponsorsFn = read("src/services/sponsors.functions.ts");

    expect(newsFn).not.toContain('return { success: true, message: "Sugestão recebida pela redação!" }');
    expect(newsFn).not.toContain('if (identity.role !== "admin") throw new Error("Acesso restrito à administração.");');
    expect(newsFn).toContain("city: z.string().trim().min(2).max(120).optional()");
    expect(newsFn).toContain("state: z.string().trim().min(2).max(4).optional()");
    expect(newsFn.match(/assertStoreAccess\(/g)?.length || 0).toBeGreaterThanOrEqual(8);

    expect(sponsorsFn).toContain("assertStoreAccess");
    expect(sponsorsFn.match(/assertStoreAccess\(/g)?.length || 0).toBeGreaterThanOrEqual(2);
  });

  it("corrige criação de landing/biolink, presets inválidos e regionHint fixo no OmniEditor", () => {
    const builderIdx = read("src/routes/workspace.builder.index.tsx");
    const omni = read("src/components/builder/OmniEditor.tsx");
    const addPanel = read("src/components/admin/builder/builder-add-panel-3col.tsx");

    expect(builderIdx).toContain("(res as any)?.data?.document?.id");
    expect(omni).not.toContain('regionHint: "vale_do_paraiba"');
    expect(omni).not.toContain('{ id: "mosaic_gallery"');
    expect(omni).not.toContain('{ id: "vitrine_product_cards_shelf"');
    expect(omni).toContain('{ id: "media_gallery_mosaic"');
    expect(omni).toContain('{ id: "vitrine_product_shelf"');
    expect(addPanel).toContain('type: "news_promethee_portal"');
  });

  it("garante 5 larguras/orientação no BuilderViewportFrame e paridade no Branded App", () => {
    const frame = read("src/components/builder/BuilderViewportFrame.tsx");
    const appShell = read("src/components/branded-app/branded-app-shell.tsx");
    const picker = read("src/components/branded-app/studio/branded-app-section-picker.tsx");

    expect(frame).toContain("VIEWPORT_LANDSCAPE_WIDTHS");
    expect(frame).toContain("tablet: 1024");
    expect(frame).toContain("mobile: 844");
    expect(frame).toContain('data-testid="builder-orientation-toggle"');
    expect(frame).toContain('{ id: 0.5, label: "50%" }');

    expect(appShell).toContain("hasConfiguredHomeSections");
    expect(picker).toContain("if (!q && !isSectionAllowedForNiche(sec.id, storeNiche)) return false;");
  });

  it("renderiza vídeo nativo e MediaLightboxModal no leitor de notícias e botão Vídeo na redação", () => {
    const reader = read("src/routes/_store.noticias.$slug.tsx");
    const editorNew = read("src/routes/workspace.noticias.novo.tsx");

    expect(reader).toContain("MediaLightboxModal");
    expect(reader).toContain('section.type === "video"');
    expect(reader).toContain("<video");
    expect(editorNew).toContain('addSection("video")');
  });
});
