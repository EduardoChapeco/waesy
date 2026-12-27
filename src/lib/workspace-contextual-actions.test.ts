import { describe, expect, it } from "vitest";
import {
  formatWorkspaceRoleLabel,
  resolveContextualQuickActions,
} from "./workspace-contextual-actions";

describe("resolveContextualQuickActions", () => {
  it("prioriza ações de turismo sem vazar estoque/varejo", () => {
    const res = resolveContextualQuickActions(
      { primary_niche_id: "tourism", name: "Agência Sul" },
      "/workspace/turismo/cotacoes",
    );
    expect(res.primary.path).toBe("/workspace/turismo/propostas/novo");
    expect(res.items.some((i) => i.path === "/workspace/catalogo/produtos/novo")).toBe(false);
    expect(res.items.some((i) => i.path === "/workspace/pdv")).toBe(false);
  });

  it("adapta clínica para consulta/paciente sem vazamento de produto", () => {
    const res = resolveContextualQuickActions(
      { primary_niche_id: "healthcare", name: "Clínica Vida" },
      "/workspace",
    );
    expect(res.primary.label).toBe("Nova Consulta");
    expect(res.items.some((i) => i.label === "Novo Paciente")).toBe(true);
    expect(res.items.some((i) => i.path === "/workspace/catalogo/produtos/novo")).toBe(false);
  });

  it("promove ação do módulo ativo quando usuário entra em contratos, notícias ou empregos", () => {
    expect(
      resolveContextualQuickActions({ primary_niche_id: "retail" }, "/workspace/contratos").primary
        .path,
    ).toBe("/workspace/contratos/novo");
    expect(
      resolveContextualQuickActions({ primary_niche_id: "retail" }, "/workspace/noticias").primary
        .path,
    ).toBe("/workspace/noticias/novo");
    expect(
      resolveContextualQuickActions({ primary_niche_id: "retail" }, "/workspace/empregos").primary
        .path,
    ).toBe("/workspace/empregos/novo");
  });

  it("formata labels de papéis corretamente", () => {
    expect(formatWorkspaceRoleLabel("owner")).toBe("Proprietário");
    expect(formatWorkspaceRoleLabel("manager")).toBe("Gerente");
    expect(formatWorkspaceRoleLabel("seller")).toBe("Vendedor");
    expect(formatWorkspaceRoleLabel(undefined)).toBe("Operador");
  });
});
