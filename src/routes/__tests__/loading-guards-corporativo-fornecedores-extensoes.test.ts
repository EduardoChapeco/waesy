import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const CORPORATIVO_FILE = path.resolve(
  process.cwd(),
  "src/routes/workspace.turismo.corporativo.tsx",
);
const FORNECEDORES_FILE = path.resolve(
  process.cwd(),
  "src/routes/workspace.turismo.fornecedores.tsx",
);
const EXTENSOES_FILE = path.resolve(
  process.cwd(),
  "src/routes/workspace.extensoes.tsx",
);

describe("Guards e estados de carregamento honestos — Corporativo, Fornecedores e Extensões", () => {
  const corporativoSource = fs.readFileSync(CORPORATIVO_FILE, "utf8");
  const fornecedoresSource = fs.readFileSync(FORNECEDORES_FILE, "utf8");
  const extensoesSource = fs.readFileSync(EXTENSOES_FILE, "utf8");

  it("corporativo não renderiza painel B2B protegido antes da confirmação da capability", () => {
    expect(corporativoSource).toContain("if (!agencyId || isCapPending || isCapLoading)");
    expect(corporativoSource).toContain("Verificando habilitação corporativa...");
    expect(corporativoSource).toContain('if (isCapError || !capability || capability.status !== "approved")');
  });

  it("fornecedores não exibe 0% enquanto política padrão de markups está carregando", () => {
    expect(fornecedoresSource).toContain("isDefaultPolicyLoading");
    expect(fornecedoresSource).toContain("isPolicyLoading");
    expect(fornecedoresSource).toContain("isPolicyLoading ? '—' : `${agencyDefaultPolicy?.app_markup_percent ?? 0}%`");
    expect(fornecedoresSource).toContain("isPolicyLoading ? '—' : `${agencyDefaultPolicy?.agency_markup_percent ?? 0}%`");
    expect(fornecedoresSource).toContain("isPolicyLoading ? '—' : `${agencyDefaultPolicy?.corporate_markup_percent ?? 0}%`");
    expect(fornecedoresSource).toContain("const effApp = appVal ?? (isPolicyLoading ? null : 0);");
  });

  it("central de extensões não exibe ausência de token enquanto status carrega", () => {
    expect(extensoesSource).toContain("Verificando tokens...");
    expect(extensoesSource).not.toContain('"Nenhum token gerado nesta sessão"');
  });
});
