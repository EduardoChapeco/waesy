import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const EDITOR_PATH = path.resolve(
  process.cwd(),
  "src/components/branded-app/branded-app-workspace-editor.tsx",
);

describe("Lote 3 — Estado Vazio do Inspetor (ref. images 24) & Conflito de Revisão", () => {
  const src = fs.readFileSync(EDITOR_PATH, "utf8");

  it("L3-01: exibe estado vazio acionável no inspetor direito quando nada está selecionado", () => {
    expect(src).toContain('data-testid="studio-empty-inspector"');
    expect(src).toContain("Selecione uma seção");
    expect(src).toContain("Editar Cabeçalho");
    expect(src).toContain("Editar Barra Inferior");
    expect(src).toContain("Adicionar Seção");
    expect(src).toContain("Tema &amp; Botões");
  });

  it("L3-02: exibe alerta de conflito de revisão com ação real de recarregar versão publicada", () => {
    expect(src).toContain("saveConflictMessage");
    expect(src).toContain('role="alert"');
    expect(src).toContain('data-testid="studio-save-conflict-banner"');
    expect(src).toContain("/conflito de revisão/i.test(message)");
    expect(src).toContain("Recarregar Versão Publicada");
    expect(src).toContain("void refetch();");
  });

  it("L3-03: grade desktop do App Studio mantém 4 colunas explícitas e 1 linha sem wrap do inspetor", () => {
    const stylesPath = path.resolve(process.cwd(), "src/styles.css");
    const stylesSrc = fs.readFileSync(stylesPath, "utf8");
    const stagePath = path.resolve(
      process.cwd(),
      "src/components/branded-app/branded-app-device-stage.tsx",
    );
    const stageSrc = fs.readFileSync(stagePath, "utf8");

    const studioCssStart = stylesSrc.indexOf(".waesy-app-studio-split {");
    const studioCssEnd = stylesSrc.indexOf(".waesy-splash-dot-delay-1", studioCssStart);
    expect(studioCssStart).toBeGreaterThan(-1);
    expect(studioCssEnd).toBeGreaterThan(studioCssStart);
    const studioCss = stylesSrc.slice(studioCssStart, studioCssEnd);

    expect(studioCss).toContain("grid-template-rows: minmax(0, 1fr);");
    expect(studioCss).toContain("grid-column: 1;");
    expect(studioCss).toContain("grid-column: 2;");
    expect(studioCss).toContain("grid-column: 3;");
    expect(studioCss).toContain("grid-column: 4;");
    expect(studioCss).toContain("overflow-x: hidden;");

    const columnDecls = studioCss.match(/grid-template-columns:\s*[^;]+;/g) || [];
    expect(columnDecls.length).toBe(12);
    for (const decl of columnDecls) {
      // Todos os estados (incluindo inspetor vazio e drawer recolhido) precisam reservar a 4a coluna
      const topLevelTokens = decl
        .replace(/^grid-template-columns:\s*/, "")
        .replace(/;$/, "")
        .replace(/minmax\([^)]*\)/g, "TRACK")
        .trim()
        .split(/\s+/);
      expect(topLevelTokens).toHaveLength(4);
    }

    expect(src).toContain("if (restorableDraft.verticalPresetId) setVerticalPresetId");
    expect(studioCss).toContain('.waesy-app-studio-inspector[data-testid="studio-empty-inspector"]');
    expect(studioCss).toContain("overscroll-behavior: contain;");
    expect(stageSrc).toContain("h - 56");
    expect(stageSrc).toContain("relative shrink-0 my-auto");
  });
});
