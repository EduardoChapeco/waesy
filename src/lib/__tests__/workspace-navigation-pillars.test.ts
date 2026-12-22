import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ADMIN_MASTER_ISOLATED_ROUTES,
  CANONICAL_SUPERMODULE_IDS,
  WORKSPACE_REDIRECT_COMPAT_ROUTES,
  getMasterSidebarPillars,
  getSidebarConfig,
  resolveWorkspaceNavigation,
} from "../workspace-navigation";

const ALL_NICHES = [
  "tourism",
  "gastronomy",
  "services",
  "legal",
  "jobs",
  "pharmacy",
  "wholesale",
  "rental",
  "tech_repair",
  "pet",
  "supermarket",
  "events",
  "vehicles",
  "real_estate",
  "education",
  "news",
  "retail",
];

const REQUIRED_MASTER_PILLAR_IDS = [...CANONICAL_SUPERMODULE_IDS];

describe("Workspace Master Sidebar Pillars & Multi-Niche Completeness", () => {
  it("provides all 12 cohesive Supermodules across every business niche without duplicates", () => {
    for (const niche of ALL_NICHES) {
      const storeCtx = { niche, category: niche, settings: { onboarding_completed: true } };
      const groups = resolveWorkspaceNavigation(storeCtx);
      expect(groups.length).toBeGreaterThan(0);

      const pillars = getMasterSidebarPillars(groups, storeCtx);
      const pillarIds = pillars.map((p) => p.id);

      for (const requiredId of REQUIRED_MASTER_PILLAR_IDS) {
        expect(
          pillarIds,
          `Niche "${niche}" is missing Master Pillar "${requiredId}"`,
        ).toContain(requiredId);
      }

      // Verify every pillar has at least one group and one valid route item
      for (const pillar of pillars) {
        expect(pillar.groups.length).toBeGreaterThan(0);
        const totalItems = pillar.groups.reduce(
          (acc, g) => acc + g.items.length,
          0,
        );
        expect(totalItems).toBeGreaterThan(0);
      }

      // Verify all route paths are non-empty strings starting with /
      for (const pillar of pillars) {
        const paths = pillar.groups.flatMap((g) => g.items.map((i) => i.path));
        expect(paths.every((p) => p.startsWith("/"))).toBe(true);
      }
    }
  });

  it("dynamically adapts Supermodule titles and ordering without compound jargon", () => {
    const gastroPillars = getMasterSidebarPillars(
      resolveWorkspaceNavigation({ niche: "gastronomy" }),
    );
    expect(gastroPillars.find((p) => p.id === "comercial")?.label).toBe("Pedidos & PDV");
    expect(gastroPillars.find((p) => p.id === "operacao")?.label).toBe("Cardápio & Entregas");

    const servicesPillars = getMasterSidebarPillars(
      resolveWorkspaceNavigation({ niche: "services" }),
    );
    expect(servicesPillars.find((p) => p.id === "operacao")?.label).toBe("Agenda & Serviços");

    const tourismPillars = getMasterSidebarPillars(
      resolveWorkspaceNavigation({ niche: "tourism" }),
    );
    expect(tourismPillars.find((p) => p.id === "comercial")?.label).toBe("Comercial");
    expect(tourismPillars.find((p) => p.id === "operacao")?.label).toBe("Viagens & Embarques");
    expect(tourismPillars.find((p) => p.id === "financeiro")?.label).toBe("Financeiro & Docs");

    const legalPillars = getMasterSidebarPillars(
      resolveWorkspaceNavigation({ niche: "legal" }),
    );
    expect(legalPillars.find((p) => p.id === "operacao")?.label).toBe("Processos & Prazos");
    expect(legalPillars.find((p) => p.id === "financeiro")?.label).toBe("Honorários & Contratos");

    const realEstatePillars = getMasterSidebarPillars(
      resolveWorkspaceNavigation({ niche: "real_estate" }),
    );
    expect(realEstatePillars.find((p) => p.id === "operacao")?.label).toBe("Imóveis & Vistorias");

    const retailPillars = getMasterSidebarPillars(
      resolveWorkspaceNavigation({ niche: "retail" }),
    );
    expect(retailPillars.find((p) => p.id === "comercial")?.label).toBe("Vendas");
    expect(retailPillars.find((p) => p.id === "operacao")?.label).toBe("Catálogo & Logística");
  });

  it("preserves essential operational submodules in getSidebarConfig across all 17 niches", () => {
    for (const niche of ALL_NICHES) {
      const sidebarGroups = getSidebarConfig(niche);
      const allPaths = sidebarGroups.flatMap((g) => g.items.map((i) => i.path));
      expect(allPaths, `Niche "${niche}" missing /workspace/tarefas`).toContain("/workspace/tarefas");
      expect(allPaths, `Niche "${niche}" missing /workspace/atendimento`).toContain("/workspace/atendimento");
      expect(allPaths, `Niche "${niche}" missing /workspace/financeiro/caixa`).toContain("/workspace/financeiro/caixa");
    }

    const tourismPaths = getSidebarConfig("tourism").flatMap((g) => g.items.map((i) => i.path));
    expect(tourismPaths).toContain("/workspace/turismo/cotacoes");
    expect(tourismPaths).toContain("/workspace/turismo/propostas");
    expect(tourismPaths).toContain("/workspace/turismo/embarques");
    expect(tourismPaths).toContain("/workspace/turismo/contratos");

    const gastroPaths = getSidebarConfig("gastronomy").flatMap((g) => g.items.map((i) => i.path));
    expect(gastroPaths).toContain("/workspace/pedidos");
    expect(gastroPaths).not.toContain("/workspace/pedidos/gestor");
    expect(gastroPaths).toContain("/workspace/estoque");
    expect(gastroPaths).toContain("/workspace/pedidos/entregadores");
  });

  it("ensures zero orphaned static workspace routes and 100% routeTree validity", () => {
    const routesDir = path.resolve(process.cwd(), "src/routes");
    const routeFiles = fs
      .readdirSync(routesDir)
      .filter((f) => f.startsWith("workspace.") && f.endsWith(".tsx"));

    const isolatedPaths = new Set<string>([
      ...ADMIN_MASTER_ISOLATED_ROUTES.map((r) => r.path),
      ...WORKSPACE_REDIRECT_COMPAT_ROUTES.map((r) => r.path),
    ]);

    const staticWorkspaceRoutes = Array.from(
      new Set(
        routeFiles
          .map(
            (f) =>
              "/" +
              f
                .replace(/\.tsx$/, "")
                .replace(/\.index$/, "")
                .replace(/\./g, "/"),
          )
          .filter(
            (r) =>
              !r.includes("$") &&
              !r.endsWith("/novo") &&
              r !== "/workspace" &&
              r !== "/workspace/catalogo" &&
              !isolatedPaths.has(r),
          ),
      ),
    );

    const masterGroups = resolveWorkspaceNavigation(
      {},
      { isMasterMode: true },
    );
    const masterPillars = getMasterSidebarPillars(masterGroups);
    const allSidebarPaths = new Set(
      masterPillars.flatMap((p) => p.items.map((i) => i.path)),
    );

    const allToolsSource = fs.readFileSync(
      path.resolve(
        process.cwd(),
        "src/components/workspace/workspace-all-tools-dialog.tsx",
      ),
      "utf8",
    );

    const routeTreeSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/routeTree.gen.ts"),
      "utf8",
    );

    const orphanedInSidebar = staticWorkspaceRoutes.filter(
      (route) => !allSidebarPaths.has(route),
    );
    const orphanedInAllTools = staticWorkspaceRoutes.filter(
      (route) => route !== "/workspace/lojas" && !allToolsSource.includes(`"${route}"`),
    );

    expect(orphanedInSidebar).toEqual([]);
    expect(orphanedInAllTools).toEqual([]);

    // Verify every sidebar route path exists in routeTree.gen.ts (ignoring query params)
    for (const navPath of allSidebarPaths) {
      const basePath = navPath.split("?")[0];
      expect(
        routeTreeSource.includes(`'${basePath}'`) ||
          routeTreeSource.includes(`'${basePath}/'`),
        `Sidebar path "${navPath}" (base "${basePath}") does not exist in src/routeTree.gen.ts`,
      ).toBe(true);
    }
  });

  it("isolates vertical logistics modules and removes technical WMS/PUDO/CT-e jargon", () => {
    const ecommerceOnlyPaths = [
      "/workspace/pedidos/expedicao",
      "/workspace/logistica/trocas",
      "/workspace/logistica/pudo",
      "/workspace/logistica/cte",
      "/workspace/logistica/cotacoes",
    ];

    for (const nonEcommerceNiche of [
      "gastronomy",
      "services",
      "legal",
      "real_estate",
      "education",
      "news",
    ]) {
      const paths = getSidebarConfig(nonEcommerceNiche).flatMap((g) =>
        g.items.map((i) => i.path),
      );
      for (const forbidden of ecommerceOnlyPaths) {
        expect(
          paths,
          `Niche "${nonEcommerceNiche}" should not expose e-commerce logistics route "${forbidden}"`,
        ).not.toContain(forbidden);
      }
    }

    const gastroGroups = resolveWorkspaceNavigation({ niche: "gastronomy" });
    const gastroItems = gastroGroups.flatMap((g) => g.items);
    expect(gastroItems.some((i) => i.path === "/workspace/pedidos/frota")).toBe(
      true,
    );
    expect(gastroItems.some((i) => i.path === "/workspace/logistica/tabelas")).toBe(
      true,
    );
    expect(
      gastroItems.some((i) => i.path === "/workspace/integracoes/marketplaces"),
    ).toBe(true);

    for (const niche of ALL_NICHES) {
      const groups = resolveWorkspaceNavigation({ niche });
      const labelsAndTitles = groups.flatMap((g) => [
        g.label || "",
        ...g.items.map((i) => `${i.label || ""} ${i.badge || ""}`),
      ]);
      for (const text of labelsAndTitles) {
        expect(text).not.toMatch(/\b(WMS|PUDO|CT-e|picking)\b/i);
      }
    }
  });

  it("handles empty or unknown niche inputs gracefully", () => {
    const emptyPillars = getMasterSidebarPillars([]);
    expect(emptyPillars).toEqual([]);

    const fallbackGroups = resolveWorkspaceNavigation(undefined);
    const fallbackPillars = getMasterSidebarPillars(fallbackGroups, {
      settings: { onboarding_completed: true },
    });
    expect(fallbackPillars.map((p) => p.id).sort()).toEqual(
      [...REQUIRED_MASTER_PILLAR_IDS].sort(),
    );
  });

  it("isolates Contratos, Vitrine, Equipe, IA, Turismo and Licitações into their exact supermodules across all niches", () => {
    for (const niche of ALL_NICHES) {
      const storeCtx = { niche, category: niche, settings: { onboarding_completed: true } };
      const groups = resolveWorkspaceNavigation(storeCtx);
      const pillars = getMasterSidebarPillars(groups, storeCtx);

      const financePillar = pillars.find((p) => p.id === "financeiro");
      expect(financePillar, `Niche "${niche}" missing Financeiro & Docs supermodule`).toBeDefined();
      const financePillarPaths = financePillar?.items.map((i) => i.path) ?? [];
      expect(financePillarPaths).toContain("/workspace/contratos");
      expect(financePillarPaths).toContain("/workspace/contratos/novo");
      expect(financePillarPaths).toContain("/workspace/captacao/ndas");

      const fiscalGroup = groups.find((g) => g.id === "fiscal-accounting");
      const fiscalPaths = fiscalGroup?.items.map((i) => i.path) ?? [];
      expect(fiscalPaths).not.toContain("/workspace/contratos");
      expect(fiscalPaths).not.toContain("/workspace/licitacoes");

      const financeGroup = groups.find((g) => g.id === "finance");
      const financePaths = financeGroup?.items.map((i) => i.path) ?? [];
      expect(financePaths).not.toContain("/workspace/tokens");
      expect(financePaths).not.toContain("/workspace/rh/folha");
      expect(financePaths).not.toContain("/workspace/financeiro/funcionarios");

      const teamGroup = groups.find((g) => g.id === "team-rh");
      const teamPaths = teamGroup?.items.map((i) => i.path) ?? [];
      expect(teamPaths).toContain("/workspace/configuracoes/equipe");
      expect(teamPaths).toContain("/workspace/rh/folha");
      expect(teamPaths).toContain("/workspace/financeiro/funcionarios");

      const rhPillar = pillars.find((p) => p.id === "rh");
      expect(rhPillar, `Niche "${niche}" missing Gente & RH supermodule`).toBeDefined();
      const rhPillarPaths = rhPillar?.items.map((i) => i.path) ?? [];
      expect(rhPillarPaths).toContain("/workspace/rh");
      expect(rhPillarPaths).toContain("/workspace/rh/ponto");
      expect(rhPillarPaths).toContain("/workspace/rh/folha");
      expect(rhPillarPaths).toContain("/workspace/rh/compliance");
      expect(rhPillarPaths).toContain("/workspace/configuracoes/equipe");

      const settingsPillar = pillars.find((p) => p.id === "configuracoes");
      const settingsPillarPaths = settingsPillar?.items.map((i) => i.path) ?? [];
      expect(settingsPillarPaths).not.toContain("/workspace/rh");
      expect(settingsPillarPaths).not.toContain("/workspace/rh/ponto");
      expect(settingsPillarPaths).not.toContain("/workspace/rh/folha");
      expect(settingsPillarPaths).not.toContain("/workspace/rh/compliance");
      expect(settingsPillarPaths).not.toContain("/workspace/configuracoes/equipe");
      expect(settingsPillarPaths).toContain("/workspace/configuracoes/sessoes");

      const intelGroup = groups.find((g) => g.id === "intelligence-squads");
      const intelPaths = intelGroup?.items.map((i) => i.path) ?? [];
      expect(intelPaths).toContain("/workspace/tokens");
      expect(intelPaths).not.toContain("/workspace/conteudo/receitas");
      expect(intelPaths).not.toContain("/workspace/marketing/brand-kit");
      expect(intelPaths).not.toContain("/workspace/marketing/canvas-bmc");
      expect(intelPaths).not.toContain("/workspace/marketing/canvas-pecados");
      expect(intelPaths).not.toContain("/workspace/marketing/swot");

      const attendancePillar = pillars.find((p) => p.id === "atendimento");
      expect(attendancePillar?.items.map((i) => i.path)).toContain("/workspace/whatsapp/automacoes");

      const vitrinePillar = pillars.find((p) => p.id === "vitrine");
      expect(vitrinePillar, `Niche "${niche}" missing Vitrine & Marca supermodule`).toBeDefined();
      expect(vitrinePillar?.items.map((i) => i.path)).toContain("/workspace/marketing/vitrine");
      expect(vitrinePillar?.items.map((i) => i.path)).toContain("/workspace/marketing/brand-kit");
      expect(vitrinePillar?.defaultPath).toBe("/workspace/marketing/vitrine");
    }

    const gastroCatalog = resolveWorkspaceNavigation({ niche: "gastronomy" }).find(
      (g) => g.id === "gastro-catalog",
    );
    expect(gastroCatalog?.items.map((i) => i.path)).toContain("/workspace/conteudo/receitas");
    const gastroComercial = getMasterSidebarPillars(
      resolveWorkspaceNavigation({ niche: "gastronomy" }),
      "gastronomy",
    ).find((p) => p.id === "comercial");
    expect(gastroComercial?.items.map((i) => i.path)).not.toContain("/workspace/licitacoes");

    const tourismPillars = getMasterSidebarPillars(
      resolveWorkspaceNavigation({ niche: "tourism" }),
      "tourism",
    );
    expect(
      tourismPillars.find((p) => p.id === "financeiro")?.items.map((i) => i.path),
    ).toContain("/workspace/turismo/contratos");
    expect(
      tourismPillars.find((p) => p.id === "financeiro")?.items.map((i) => i.path),
    ).toContain("/workspace/turismo/comissoes");
    expect(
      tourismPillars.find((p) => p.id === "operacao")?.items.map((i) => i.path),
    ).not.toContain("/workspace/turismo/contratos");
    expect(
      tourismPillars.find((p) => p.id === "operacao")?.items.map((i) => i.path),
    ).not.toContain("/workspace/turismo/comissoes");

    const rentalGroup = resolveWorkspaceNavigation({ niche: "rental" }).find(
      (g) => g.id === "rental-events",
    );
    const rentalQuotesItem = rentalGroup?.items.find((i) => i.path === "/workspace/orcamentos");
    expect(rentalQuotesItem?.label).toBe("Orçamentos");

    const legalComercial = getMasterSidebarPillars(
      resolveWorkspaceNavigation({ niche: "legal" }),
      "legal",
    ).find((p) => p.id === "comercial");
    expect(legalComercial?.items.map((i) => i.path)).toContain("/workspace/licitacoes");
  });

  it("routes beauty_salon and specialized service/health/pet/legal/market niches to their own verticals instead of retail logistics", () => {
    const salonStore = {
      name: "Rafaella Beauty Studio",
      segment: "beauty_salon",
      primary_niche_id: "beauty_salon",
      subscription_tier: "free",
      settings: { onboarding_completed: true },
    };

    const salonSidebar = getSidebarConfig(salonStore);
    const salonPillars = getMasterSidebarPillars(salonSidebar, salonStore);
    const operacaoPillar = salonPillars.find((p) => p.id === "operacao");
    const operacaoPaths = operacaoPillar?.items.map((i) => i.path) ?? [];
    const allSalonPaths = salonPillars.flatMap((p) => p.items.map((i) => i.path));

    expect(operacaoPillar?.label).toBe("Agenda & Serviços");
    expect(operacaoPaths).toContain("/workspace/agenda");
    expect(operacaoPaths).toContain("/workspace/agenda/recursos");
    expect(operacaoPaths).toContain("/workspace/agenda/servicos");
    expect(operacaoPaths).toContain("/workspace/pacotes");

    expect(allSalonPaths).not.toContain("/workspace/logistica/pudo");
    expect(allSalonPaths).not.toContain("/workspace/logistica/tabelas");
    expect(allSalonPaths).not.toContain("/workspace/logistica/faturas");
    expect(allSalonPaths).not.toContain("/workspace/configuracoes/fretes/cotacoes");
    expect(allSalonPaths).not.toContain("/workspace/b2b");
    expect(allSalonPaths).not.toContain("/workspace/licitacoes");
    expect(allSalonPaths).not.toContain("/workspace/empresa/viagens");
    expect(allSalonPaths).not.toContain("/workspace/marketing/patrocinadores");
    expect(allSalonPaths).not.toContain("/workspace/integracoes/marketplaces");
    expect(allSalonPaths.filter((p) => p === "/workspace/pdv")).toHaveLength(1);

    for (const serviceNiche of [
      "beauty_salon",
      "barbershop",
      "aesthetics_clinic",
      "healthcare",
      "dental",
      "psychology",
      "organizations",
    ]) {
      const paths = getSidebarConfig(serviceNiche).flatMap((g) => g.items.map((i) => i.path));
      expect(paths, `Niche "${serviceNiche}" missing /workspace/agenda`).toContain("/workspace/agenda");
      expect(paths, `Niche "${serviceNiche}" leaked /workspace/logistica/pudo`).not.toContain("/workspace/logistica/pudo");
      if (serviceNiche !== "organizations") {
        expect(paths, `Niche "${serviceNiche}" leaked /workspace/licitacoes`).not.toContain("/workspace/licitacoes");
        expect(paths, `Niche "${serviceNiche}" leaked /workspace/b2b`).not.toContain("/workspace/b2b");
      }
    }

    const lawFirmPaths = getSidebarConfig("law_firm").flatMap((g) => g.items.map((i) => i.path));
    expect(lawFirmPaths).toContain("/workspace/advocacia");
    expect(lawFirmPaths).not.toContain("/workspace/logistica/pudo");

    const vetPaths = getSidebarConfig("vet_petshop").flatMap((g) => g.items.map((i) => i.path));
    expect(vetPaths).toContain("/workspace/agenda");
    expect(vetPaths).not.toContain("/workspace/logistica/pudo");

    const marketPaths = getSidebarConfig("market_perishables").flatMap((g) => g.items.map((i) => i.path));
    expect(marketPaths).toContain("/workspace/catalogo/produtos");
    expect(marketPaths).not.toContain("/workspace/logistica/pudo");

    for (const highValueOrProNiche of ["real_estate", "vehicles", "law_firm", "accounting", "wholesale", "rental"]) {
      const paths = getSidebarConfig(highValueOrProNiche).flatMap((g) => g.items.map((i) => i.path));
      expect(paths, `Niche "${highValueOrProNiche}" should not expose /workspace/pdv`).not.toContain("/workspace/pdv");
      if (highValueOrProNiche === "real_estate" || highValueOrProNiche === "vehicles") {
        expect(paths, `Niche "${highValueOrProNiche}" leaked /workspace/licitacoes`).not.toContain("/workspace/licitacoes");
        expect(paths, `Niche "${highValueOrProNiche}" leaked /workspace/b2b`).not.toContain("/workspace/b2b");
      }
    }

    for (const nonTourismNiche of ["beauty_salon", "gastronomy", "retail", "real_estate", "vehicles", "automotive", "law_firm", "accounting"]) {
      const groups = resolveWorkspaceNavigation({ niche: nonTourismNiche });
      expect(groups.some((g) => g.id === "tourism-strategy"), `Niche "${nonTourismNiche}" leaked tourism-strategy`).toBe(false);
    }
  });
});


