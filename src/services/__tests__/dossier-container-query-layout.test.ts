import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

describe("Dossiê CRM/Turismo — Layout Adaptativo por Container Queries (Anti-Compressão)", () => {
  it("define Container Queries canônicas em src/styles.css para impedir triplo aninhamento em telas comprimidas", () => {
    const css = read("src/styles.css");
    expect(css).toContain("container-name: dossier-shell;");
    expect(css).toContain("container-name: dossier-main;");
    expect(css).toContain("container-name: dossier-card;");
    expect(css).toContain("container-name: dossier-sidecar;");
    expect(css).toContain("@container dossier-shell (min-width: 1080px)");
    expect(css).toContain("@container dossier-shell (min-width: 1020px)");
    expect(css).toContain("@container dossier-main (min-width: 860px)");
    expect(css).toContain("@container dossier-card (min-width: 440px)");
    expect(css).toContain("@container dossier-sidecar (min-width: 296px)");
  });

  it("elimina colisões de cabeçalho, overflow de botão e grade aninhada viewport-based em TourismPipeCardDossier", () => {
    const dossier = read("src/components/tourism/crm/TourismPipeCardDossier.tsx");
    expect(dossier).toContain("dossier-container");
    expect(dossier).toContain("dossier-header-row");
    expect(dossier).toContain("dossier-workspace-scroll");
    expect(dossier).toContain("dossier-outer-grid");
    expect(dossier).toContain("dossier-main-pane");
    expect(dossier).toContain("dossier-sidecar-pane");
    expect(dossier).toContain("dossier-form-columns");
    expect(dossier).toContain("dossier-form-col");
    expect(dossier).toContain("dossier-field-pair");
    expect(dossier).toContain("dossier-sidecar-btn-grid");

    // Proibições de regressão detectadas na tela comprimida:
    expect(dossier).not.toContain("flex-wrap sm:flex-nowrap shrink-0");
    expect(dossier).not.toContain("grid grid-cols-1 lg:grid-cols-12 lg:grid-rows-1");
    expect(dossier).not.toContain('"grid grid-cols-1 lg:grid-cols-2 gap-6"');
    expect(dossier).toContain("whitespace-normal text-center leading-snug");
  });

  it("garante empilhamento limpo nos subcomponentes internos (datas, tags e lembretes)", () => {
    const period = read("src/components/tourism/shared/travel-period-tags-picker.tsx");
    const tags = read("src/components/tourism/crm/advanced-lead-tags-picker.tsx");
    const reminders = read("src/components/tourism/crm/lead-reminders-manager.tsx");

    expect(period).toContain("dossier-card-container");
    expect(period).toContain("dossier-field-pair");
    expect(period).toContain("col-span-full");

    expect(tags).toContain("flex flex-wrap items-center justify-between gap-2");
    expect(reminders).toContain("flex flex-wrap items-center justify-between gap-2");
    expect(reminders).toContain("dossier-field-pair");
  });
});
