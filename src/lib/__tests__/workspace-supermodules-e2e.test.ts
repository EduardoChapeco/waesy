import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CANONICAL_SUPERMODULE_IDS,
  getMasterSidebarPillars,
  getSidebarConfig,
  isStoreOnboardingHidden,
  resolveWorkspaceNavigation,
} from "../workspace-navigation";

const ALL_NICHES = [
  "tourism",
  "gastronomy",
  "services",
  "beauty_salon",
  "barbershop",
  "aesthetics_clinic",
  "healthcare",
  "dental",
  "psychology",
  "legal",
  "accounting",
  "jobs",
  "pharmacy",
  "wholesale",
  "rental",
  "tech_repair",
  "automotive",
  "pet",
  "supermarket",
  "events",
  "vehicles",
  "real_estate",
  "education",
  "news",
  "retail",
];

function readWorkspaceFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

describe("DEC-577 — Workspace Supermodules, Auto-Hiding Activation & Zero-404 Audit", () => {
  it("exibe o supermódulo temporário Ativação enquanto incompleto e oculta automaticamente ao atingir 100% ou ser arquivado", () => {
    const incompleteStore = {
      primary_niche_id: "tourism",
      settings: { onboarding_progress: 60, onboarding_completed: false, onboarding_dismissed: false },
    };
    expect(isStoreOnboardingHidden(incompleteStore)).toBe(false);

    const incompletePillars = getMasterSidebarPillars(
      resolveWorkspaceNavigation(incompleteStore),
      incompleteStore,
    );
    const activationPillar = incompletePillars.find((p) => p.id === "ativacao");
    expect(activationPillar).toBeDefined();
    expect(activationPillar?.badge).toBe("60%");
    expect(incompletePillars.length).toBe(CANONICAL_SUPERMODULE_IDS.length + 1); // 12 supermódulos + Ativação temporária

    // 1. Oculta ao atingir 100% (onboarding_progress >= 100)
    const progress100Store = {
      primary_niche_id: "tourism",
      settings: { onboarding_progress: 100 },
    };
    expect(isStoreOnboardingHidden(progress100Store)).toBe(true);
    const completedPillars = getMasterSidebarPillars(
      resolveWorkspaceNavigation(progress100Store),
      progress100Store,
    );
    expect(completedPillars.some((p) => p.id === "ativacao")).toBe(false);
    expect(completedPillars.length).toBe(CANONICAL_SUPERMODULE_IDS.length);

    // 2. Oculta quando marcado onboarding_completed = true
    const flagCompletedStore = {
      primary_niche_id: "tourism",
      settings: { onboarding_completed: true },
    };
    expect(isStoreOnboardingHidden(flagCompletedStore)).toBe(true);
    expect(
      getMasterSidebarPillars(
        resolveWorkspaceNavigation(flagCompletedStore),
        flagCompletedStore,
      ).some((p) => p.id === "ativacao"),
    ).toBe(false);

    // 3. Oculta quando dispensado/arquivado manualmente (onboarding_dismissed = true)
    const dismissedStore = {
      primary_niche_id: "tourism",
      settings: { onboarding_progress: 40, onboarding_dismissed: true },
    };
    expect(isStoreOnboardingHidden(dismissedStore)).toBe(true);
    const dismissedPillars = getMasterSidebarPillars(
      resolveWorkspaceNavigation(dismissedStore),
      dismissedStore,
    );
    expect(dismissedPillars.some((p) => p.id === "ativacao")).toBe(false);
    expect(dismissedPillars.length).toBe(CANONICAL_SUPERMODULE_IDS.length);

    // 4. Preserva acesso discreto a /workspace/onboarding dentro de Configurações
    const settingsPillar = dismissedPillars.find((p) => p.id === "configuracoes");
    expect(settingsPillar).toBeDefined();
    expect(settingsPillar?.items.some((i) => i.path === "/workspace/onboarding")).toBe(true);
  });

  it("concentra Turismo em 9 supermódulos coesos (Comercial + Viagens & Embarques) com zero vazamento de outros nichos", () => {
    const tourismStore = {
      primary_niche_id: "tourism",
      settings: { onboarding_completed: true },
    };
    const groups = getSidebarConfig(tourismStore);
    const pillars = getMasterSidebarPillars(groups, tourismStore);

    expect(pillars.map((p) => p.id)).toEqual([...CANONICAL_SUPERMODULE_IDS]);

    // Comercial do Turismo
    const comercial = pillars.find((p) => p.id === "comercial");
    expect(comercial?.label).toBe("Comercial");
    const comercialPaths = comercial?.items.map((i) => i.path) ?? [];
    expect(comercialPaths).toContain("/workspace/turismo");
    expect(comercialPaths).toContain("/workspace/turismo/cotacoes");
    expect(comercialPaths).toContain("/workspace/turismo/propostas");
    expect(comercialPaths).toContain("/workspace/orcamentos");
    expect(comercialPaths).toContain("/workspace/relatorios/metas");

    const financeiro = pillars.find((p) => p.id === "financeiro");
    expect(financeiro?.items.map((i) => i.path)).toContain("/workspace/turismo/comissoes");

    // Início (overview) permanece limpo sem módulos de Estratégia & Planejamento
    const overview = pillars.find((p) => p.id === "overview");
    const overviewPaths = overview?.items.map((i) => i.path) ?? [];
    expect(overviewPaths).not.toContain("/workspace/marketing/canvas-bmc");
    expect(overviewPaths).not.toContain("/workspace/marketing/canvas-pecados");
    expect(overviewPaths).not.toContain("/workspace/marketing/swot");

    // Marketing agrupa os 4 subgrupos semânticos ordenados
    const marketing = pillars.find((p) => p.id === "marketing");
    expect(marketing?.groups.map((g) => g.label)).toEqual([
      "Estratégia & Planejamento",
      "Campanhas & Aquisição",
      "Estúdio & Criativos",
      "Promoções & Fidelidade",
    ]);

    // Operação do Turismo: Viagens & Embarques
    const operacao = pillars.find((p) => p.id === "operacao");
    expect(operacao?.label).toBe("Viagens & Embarques");
    const operacaoPaths = operacao?.items.map((i) => i.path) ?? [];
    for (const expectedPath of [
      "/workspace/turismo/viagens",
      "/workspace/turismo/grupos",
      "/workspace/turismo/embarques",
      "/workspace/turismo/vouchers",
      "/workspace/turismo/aereos",
      "/workspace/turismo/frota",
      "/workspace/turismo/reacomodacao",
      "/workspace/turismo/corporativo",
      "/workspace/turismo/fornecedores",
      "/workspace/turismo/destinos",
      "/workspace/turismo/hoteis",
      "/workspace/turismo/vistos",
      "/workspace/turismo/documentos-ocr",
    ]) {
      expect(operacaoPaths).toContain(expectedPath);
    }

    // Zero vazamento de varejo, gastronomia, beleza, jurídico, oficina ou imóveis
    const allTourismPaths = pillars.flatMap((p) => p.items.map((i) => i.path));
    for (const forbidden of [
      "/workspace/pdv/cozinha",
      "/workspace/pdv/comandas",
      "/workspace/pedidos/frota",
      "/workspace/pedidos/entregadores",
      "/workspace/pedidos/expedicao",
      "/workspace/pedidos/trocas",
      "/workspace/configuracoes/fretes/cotacoes",
      "/workspace/marketing/carrinhos",
      "/workspace/integracoes/marketplaces",
      "/workspace/ordens-servico",
      "/workspace/advocacia",
      "/workspace/imoveis/manutencoes",
      "/workspace/conteudo/receitas",
    ]) {
      expect(allTourismPaths, `Turismo não pode expor "${forbidden}"`).not.toContain(forbidden);
    }
  });

  it("valida que 100% das rotas de navegação em todos os 25 nichos e isMasterMode existem em src/routeTree.gen.ts (zero 404)", () => {
    const routeTreeSource = readWorkspaceFile("src/routeTree.gen.ts");

    const allDiscoveredPaths = new Set<string>();

    for (const niche of ALL_NICHES) {
      const store = {
        primary_niche_id: niche,
        segment: niche,
        settings: { onboarding_completed: true },
      };
      const pillars = getMasterSidebarPillars(getSidebarConfig(store), store);

      // Máximo de 12 supermódulos principais quando Ativação concluída
      expect(pillars.length, `Nicho "${niche}" excedeu ${CANONICAL_SUPERMODULE_IDS.length} supermódulos`).toBeLessThanOrEqual(CANONICAL_SUPERMODULE_IDS.length);
      expect(pillars.map((p) => p.id)).toEqual([...CANONICAL_SUPERMODULE_IDS]);

      for (const pillar of pillars) {
        for (const item of pillar.items) {
          allDiscoveredPaths.add(item.path);
        }
      }
    }

    const masterPillars = getMasterSidebarPillars(
      resolveWorkspaceNavigation({}, { isMasterMode: true }),
      { isMasterMode: true },
    );
    for (const pillar of masterPillars) {
      for (const item of pillar.items) {
        allDiscoveredPaths.add(item.path);
      }
    }

    expect(allDiscoveredPaths.size).toBeGreaterThan(80);
    for (const navPath of allDiscoveredPaths) {
      const basePath = navPath.split("?")[0];
      const exists =
        routeTreeSource.includes(`'${basePath}'`) ||
        routeTreeSource.includes(`'${basePath}/'`);
      expect(exists, `Rota "${navPath}" não existe em src/routeTree.gen.ts (404)`).toBe(true);
    }
  });

  it("garante abertura em nova aba (externalNewTab / target='_blank') para Chat e Copilot sem bloquear a navegação da rail", () => {
    const pillars = getMasterSidebarPillars(
      resolveWorkspaceNavigation({ primary_niche_id: "tourism", settings: { onboarding_completed: true } }),
      { primary_niche_id: "tourism", settings: { onboarding_completed: true } },
    );

    const atendimento = pillars.find((p) => p.id === "atendimento");
    const chatItem = atendimento?.items.find((i) => i.path === "/workspace/atendimento/chat");
    expect(chatItem?.externalNewTab).toBe(true);
    expect(atendimento?.defaultPath).toBe("/workspace/atendimento");

    const inteligencia = pillars.find((p) => p.id === "inteligencia");
    const copilotItem = inteligencia?.items.find((i) => i.path === "/workspace/copilot");
    expect(copilotItem?.label).toBe("Copilot");
    expect(copilotItem?.externalNewTab).toBe(true);
    // defaultPath aponta para rota interna para não disparar popup blocker ao clicar no ícone da rail
    expect(inteligencia?.defaultPath).not.toBe("/workspace/copilot");

    const shellSource = readWorkspaceFile("src/components/workspace/workspace-shell.tsx");
    expect(shellSource).toContain("item.externalNewTab");
    expect(shellSource).toContain('target="_blank"');
    expect(shellSource).toContain('rel="noopener noreferrer"');
  });

  it("elimina textos genéricos de varejo em workspace.index.tsx e protege banner de plano para contas isentas", () => {
    const dashboardSource = readWorkspaceFile("src/routes/workspace.index.tsx");
    expect(dashboardSource).not.toContain("Loja reaberta");
    expect(dashboardSource).not.toContain("Loja pausada");
    expect(dashboardSource).not.toContain("status operacional da loja");
    expect(dashboardSource).toContain("isStorePlanExempt");
    expect(dashboardSource).toContain("!isExemptFromBillingBanner");
    expect(dashboardSource).toContain("/workspace/configuracoes/planos");
    expect(dashboardSource).not.toContain('"/workspace/pedidos/gestor"');
    expect(dashboardSource).not.toContain('"/workspace/reservas"');

    const onboardingSource = readWorkspaceFile("src/routes/workspace.onboarding.index.tsx");
    expect(onboardingSource).toContain("setOnboardingDismissed");
    expect(onboardingSource).toContain("waesy:store-onboarding-updated");

    const workspaceLayoutSource = readWorkspaceFile("src/routes/workspace.tsx");
    expect(workspaceLayoutSource).toContain("waesy:store-onboarding-updated");

    const configSource = readWorkspaceFile("src/routes/workspace.configuracoes.index.tsx");
    expect(configSource).toContain('to="/workspace/onboarding"');
    expect(configSource).not.toContain("Nome Comercial da Loja");
  });
});
