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
});
