import { describe, expect, it } from "vitest";
import {
  CANONICAL_SUPERMODULE_IDS,
  getMasterSidebarPillars,
  getSidebarConfig,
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
  "automotive",
  "accounting",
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

const PLAN_PATHS = [
  "/workspace/configuracoes/planos",
  "/workspace/configuracoes/planos/escolher",
  "/workspace/configuracoes/planos/modulos",
  "/workspace/financeiro/faturas",
];

describe("Centralização canônica do módulo Meu Plano", () => {
  for (const niche of ALL_NICHES) {
    it(`centraliza todas as 4 rotas de assinatura/faturas exclusivamente em "my-plan" para ${niche}`, () => {
      const storeCtx = { niche, segment: niche, settings: { onboarding_completed: true } };
      const groups = resolveWorkspaceNavigation(storeCtx);
      const sidebar = getSidebarConfig(storeCtx);
      const pillars = getMasterSidebarPillars(sidebar, storeCtx);

      expect(pillars.map((p) => p.id)).toEqual([...CANONICAL_SUPERMODULE_IDS]);

      for (const targetPath of PLAN_PATHS) {
        const hitGroups = groups.flatMap((g) =>
          g.items.filter((i) => i.path === targetPath).map(() => g.id),
        );
        expect(
          hitGroups,
          `Rota "${targetPath}" em "${niche}" deveria aparecer apenas em "my-plan", achado em: ${hitGroups.join(", ")}`,
        ).toEqual(["my-plan"]);
      }

      // Garante que financeiro operacional e configurações não dupliquem itens SaaS
      const fin = groups.find((g) => g.id === "finance");
      expect(fin?.items.find((i) => i.path === "/workspace/financeiro/faturas")).toBeUndefined();
      expect(fin?.items.find((i) => i.path === "/workspace/configuracoes/planos")).toBeUndefined();

      const settings = groups.find((g) => g.id === "settings");
      for (const targetPath of PLAN_PATHS) {
        expect(settings?.items.find((i) => i.path === targetPath)).toBeUndefined();
      }
    });
  }

  it("contábil aponta Honorários a Receber para /workspace/financeiro/recebiveis e não para faturas SaaS", () => {
    const groups = resolveWorkspaceNavigation({ niche: "accounting", segment: "accounting" });
    const accounting = groups.find((g) => g.id === "accounting");
    expect(accounting?.items.find((i) => i.path === "/workspace/financeiro/faturas")).toBeUndefined();
    expect(accounting?.items.find((i) => i.path === "/workspace/financeiro/recebiveis")).toBeDefined();
  });

  it("expõe Meu Plano sem duplicatas no modo Master e preserva defaultPath de Configurações", () => {
    const masterGroups = resolveWorkspaceNavigation({ niche: "tourism" }, { isMasterMode: true });
    for (const targetPath of PLAN_PATHS) {
      const hits = masterGroups.flatMap((g) =>
        g.items.filter((i) => i.path === targetPath).map(() => g.id),
      );
      expect(hits).toEqual(["my-plan"]);
    }
    const pillars = getMasterSidebarPillars(masterGroups, { isMasterMode: true, niche: "tourism" });
    const cfgPillar = pillars.find((p) => p.id === "configuracoes");
    expect(cfgPillar?.defaultPath).toBe("/workspace/configuracoes");
  });
});
