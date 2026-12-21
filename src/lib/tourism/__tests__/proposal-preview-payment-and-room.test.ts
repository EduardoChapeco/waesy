import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const BFF_FILE = path.resolve(
  process.cwd(),
  "src/services/travel-proposal.functions.ts",
);
const WORKSPACE_FILE = path.resolve(
  process.cwd(),
  "src/components/tourism/unified-proposal-workspace.tsx",
);

describe("Preview da Proposta — Sem pagamento inventado e sem quarto casal/café inventados", () => {
  const bffSource = fs.readFileSync(BFF_FILE, "utf8");
  const workspaceSource = fs.readFileSync(WORKSPACE_FILE, "utf8");

  it("respeita installments_options: [] explícito no BFF sem inventar Pix nem cartão 10x", () => {
    expect(bffSource).toContain("Array.isArray(rawPricing.installments_options)");
    expect(bffSource).not.toContain(
      "rawPricing.installments_options && rawPricing.installments_options.length > 0",
    );
  });

  it("não inventa 'Quarto 1 — Casal' para 5 adultos nem 'Café da Manhã' sem hospedagem", () => {
    expect(workspaceSource).not.toContain('mealPlan: rm.boardBasis || "Café da Manhã"');
    expect(workspaceSource).not.toContain('roomLabel: "Quarto 1 — Casal",');
    expect(workspaceSource).toContain("Grupo / Participantes");
  });

  it("documenta a divergência exata de arredondamento de 10x sobre R$ 11.965,75", () => {
    const totalCents = 1196575;
    const roundedInstallment = Math.round(totalCents / 10);
    expect(roundedInstallment).toBe(119658);
    expect(roundedInstallment * 10).toBe(1196580);
    expect(roundedInstallment * 10 - totalCents).toBe(5);
  });
});
