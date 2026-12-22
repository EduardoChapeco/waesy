import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("RH Conformidade Trabalhista — Honestidade, Anti-AI e Paridade de Rótulos", () => {
  const root = process.cwd();
  const read = (p: string) => readFileSync(resolve(root, p), "utf8");

  const compliancePage = read("src/routes/workspace.rh.compliance.tsx");
  const hrNav = read("src/components/hr/HrSubmoduleNavigation.tsx");
  const workspaceNav = read("src/lib/workspace-navigation.ts");
  const hrBff = read("src/services/hr.functions.ts");

  it("remove alegação falsa de IA, CTA duplicado, fallback 100% fake e jargão de DP/civil", () => {
    expect(compliancePage).not.toContain("Re-auditar com IA");
    expect(compliancePage).not.toContain("?? 100");
    expect(compliancePage).not.toContain("colaborador civil");
    expect(compliancePage).not.toContain("AUDITORIA RESTRITA AO DP");
    expect(compliancePage).not.toContain("Compliance Trabalhista & DP");
    expect(compliancePage).toContain('title="Conformidade Trabalhista"');
    expect(compliancePage).toContain("Atualizar Auditoria");
    expect(compliancePage).toContain("Nenhum colaborador para avaliar");
  });

  it("hr.functions.ts retorna complianceScore: null quando não há registros avaliados", () => {
    expect(hrBff).toContain("complianceScore: number | null;");
    expect(hrBff).toContain("employeesCount: employees.length");
    expect(hrBff).toContain("hasEvaluatedData ? Math.max(0, 100 - criticalCount * 25 - warningCount * 10) : null");
  });

  it("mantém paridade exata de rótulos entre sidebar e abas internas de RH", () => {
    for (const label of ["Colaboradores", "Ponto Eletrônico", "Folha & Benefícios", "Conformidade", "Acessos & Permissões"]) {
      expect(hrNav).toContain(`label: "${label}"`);
      expect(workspaceNav).toContain(`label: "${label}"`);
    }
    expect(hrNav).not.toContain("Compliance & ASO");
    expect(workspaceNav).not.toContain("Compliance & Documentos");
  });
});
