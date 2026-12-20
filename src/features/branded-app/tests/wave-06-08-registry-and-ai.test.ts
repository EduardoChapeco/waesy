import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BRANDED_APP_SECTION_TYPE_LIST } from "@/lib/branded-app-sections-registry";
import {
  CANONICAL_SECTION_CONTRACTS,
  listAllCanonicalSectionContracts,
} from "../model/registry-contracts";
import { materializeCanonicalStarter } from "../templates/canonical-starters";
import { createEditorStore } from "../editor/state/editor-store";
import {
  buildUndoableAiApplyCommand,
  validateAndDiffAiBlueprint,
} from "../editor/ai/blueprint-diff";

describe("Ondas 6, 8 & 9 — Registry Exaustivo (88 Tipos), Validador/Diff IA e Fronteira Runtime ≠ Editor", () => {
  it("Onda 6: 100% dos 88 tipos do registry possuem contrato tipado com comportamento semântico e módulo explícito", () => {
    const contracts = listAllCanonicalSectionContracts();
    expect(contracts).toHaveLength(BRANDED_APP_SECTION_TYPE_LIST.length);
    expect(contracts.length).toBe(106);

    for (const type of BRANDED_APP_SECTION_TYPE_LIST) {
      const c = CANONICAL_SECTION_CONTRACTS[type];
      expect(c).toBeDefined();
      expect(c.type).toBe(type);
      expect(c.interactiveBehavior.length).toBeGreaterThan(10);
      expect(c.rendererModule).toBeTruthy();
    }
  });

  it("Onda 8: Validador IA aceita blueprint válido, calcula diff, aplica parcialmente com undo e rejeita cross-tenant/inválido", () => {
    const current = materializeCanonicalStarter("tourism_discovery_cvc", {
      appId: "tenant-alpha",
      appName: "Excelência Tour",
      primaryColor: "#0055FF",
    });

    // Proposta válida da IA mudando tema + chrome
    const aiProposal = materializeCanonicalStarter("wix_profile_community", {
      appId: "tenant-alpha",
      appName: "Excelência Tour",
      primaryColor: "#0EA5E9",
    });

    const okRes = validateAndDiffAiBlueprint({
      expectedAppId: "tenant-alpha",
      currentDocument: current,
      candidateRaw: aiProposal,
    });
    expect(okRes.accepted).toBe(true);
    expect(okRes.diff.some((d) => d.scope === "theme")).toBe(true);
    expect(okRes.diff.some((d) => d.scope === "chrome")).toBe(true);

    // Aplicação parcial (somente tema, preservando telas/chrome) em transação única undoable
    const store = createEditorStore(current, 1);
    const partialCmd = buildUndoableAiApplyCommand({
      currentDocument: current,
      approvedBlueprint: okRes.document!,
      applyScopes: { theme: true, chrome: false, navigation: false, screensAndNodes: false },
    });
    store.dispatch(partialCmd);
    expect(store.getSnapshot().document.theme.primaryColor).toBe("#0EA5E9");
    expect(store.getSnapshot().document.chrome.variant).toBe("discovery_greeting");

    // Undo restaura estado anterior integralmente
    expect(store.undo()).toBe(true);
    expect(store.getSnapshot().document.theme.primaryColor).toBe("#0055FF");

    // Rejeita blueprint cross-tenant
    const crossTenant = materializeCanonicalStarter("tourism_discovery_cvc", {
      appId: "tenant-hacker-b",
      appName: "Outra Agência",
    });
    const blocked = validateAndDiffAiBlueprint({
      expectedAppId: "tenant-alpha",
      currentDocument: current,
      candidateRaw: crossTenant,
    });
    expect(blocked.accepted).toBe(false);
    expect(blocked.crossTenantRejected).toBe(true);

    // Rejeita blueprint com payload malformado
    const invalid = validateAndDiffAiBlueprint({
      expectedAppId: "tenant-alpha",
      currentDocument: current,
      candidateRaw: { schemaVersion: 999, broken: true },
    });
    expect(invalid.accepted).toBe(false);
  });

  it("Onda 9 (Consolidação SSR): runtime/, model/ e theme/ NUNCA importam de editor/", () => {
    const checkDirs = [
      "src/features/branded-app/model",
      "src/features/branded-app/theme",
      "src/features/branded-app/runtime",
      "src/features/branded-app/bridge",
      "src/features/branded-app/templates",
    ];
    for (const relDir of checkDirs) {
      const absDir = path.resolve(process.cwd(), relDir);
      if (!fs.existsSync(absDir)) continue;
      const walk = (d: string): string[] =>
        fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
          const p = path.join(d, e.name);
          return e.isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(e.name) ? [p] : [];
        });
      for (const file of walk(absDir)) {
        const content = fs.readFileSync(file, "utf8");
        expect(content).not.toMatch(/from\s+["'][^"']*\/editor\//);
      }
    }
  });
});
