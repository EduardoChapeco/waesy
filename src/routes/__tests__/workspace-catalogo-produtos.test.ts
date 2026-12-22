import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Workspace Catálogo Produtos — UX, KPIs, honest errors & cover sorting", () => {
  const src = readFileSync(
    resolve(process.cwd(), "src/routes/workspace.catalogo.produtos.index.tsx"),
    "utf-8",
  );

  it("não engole erro de listLocationProductOverridesFn e exibe role=alert", () => {
    expect(src).toContain("setUnitOverridesError");
    expect(src).toContain('role="alert"');
    expect(src).not.toMatch(/listLocationProductOverridesFn[\s\S]{0,600}\.catch\(\(\) => \{\}\)/);
  });

  it("exibe KPIs memoizados, empty state acionável, importação e atalho para Serviços Agendáveis", () => {
    expect(src).toContain("catalogMetrics");
    expect(src).toContain("Importar Planilha");
    expect(src).toContain("Limpar Filtros");
    expect(src).toContain("/workspace/agenda/servicos");
    expect(src).toContain("sort_order");
  });

  it("mantém normalizeStoreUnitsList e tipografia anti-zoom iOS no campo de busca", () => {
    expect(src).toContain("normalizeStoreUnitsList");
    expect(src).toContain("text-base sm:text-sm");
  });
});
