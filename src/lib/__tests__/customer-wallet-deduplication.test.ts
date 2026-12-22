import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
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

describe("Desduplicação canônica da Carteira de Clientes (/workspace/clientes)", () => {
  for (const niche of ALL_NICHES) {
    it(`exibe /workspace/clientes exatamente 1 vez na navegação de ${niche}`, () => {
      const resolved = resolveWorkspaceNavigation({ niche, segment: niche });
      const resolvedOccurrences = resolved.flatMap((g) =>
        g.items.filter((i) => i.path === "/workspace/clientes").map(() => g.id),
      );
      expect(
        resolvedOccurrences,
        `Nicho "${niche}" duplicou /workspace/clientes nos grupos: ${resolvedOccurrences.join(", ")}`,
      ).toHaveLength(1);

      const sidebar = getSidebarConfig(niche);
      const sidebarOccurrences = sidebar.flatMap((g) =>
        g.items.filter((i) => i.path === "/workspace/clientes").map(() => g.id),
      );
      expect(
        sidebarOccurrences,
        `Sidebar de "${niche}" duplicou /workspace/clientes: ${sidebarOccurrences.join(", ")}`,
      ).toHaveLength(1);

      const pillars = getMasterSidebarPillars(sidebar, { niche, segment: niche });
      const pillarOccurrences = pillars.flatMap((p) =>
        p.items.filter((i) => i.path === "/workspace/clientes").map(() => p.id),
      );
      expect(
        pillarOccurrences,
        `Pilares de "${niche}" duplicaram /workspace/clientes: ${pillarOccurrences.join(", ")}`,
      ).toHaveLength(1);
    });
  }

  it("não duplica /workspace/clientes no modo Master", () => {
    const masterGroups = resolveWorkspaceNavigation({ niche: "tourism" }, { isMasterMode: true });
    const hits = masterGroups.flatMap((g) =>
      g.items.filter((i) => i.path === "/workspace/clientes").map(() => g.id),
    );
    expect(hits).toHaveLength(1);
  });

  it("valida conexões entre NavigationRail, CRM, Dashboard CRM e Carteira de Clientes", () => {
    const root = process.cwd();
    const read = (p: string) => readFileSync(resolve(root, p), "utf8");

    const rail = read("src/design-system/layouts/navigation-rail.tsx");
    const crmRoute = read("src/routes/workspace.crm.tsx");
    const crmDashboard = read("src/components/workspace/crm/crm-dashboard-view.tsx");
    const clientesRoute = read("src/routes/workspace.clientes.index.tsx");
    const leadsInbox = read("src/components/workspace/crm/whatsapp-leads-inbox.tsx");

    expect(rail).toContain('{ id: "crm", label: "Clientes", icon: Users, href: "/workspace/clientes" }');
    expect(crmRoute).toContain('return "funil";');
    expect(crmRoute).toContain("customer.fullName || customer.name || customer.full_name");
    expect(crmRoute).toContain("customer.ltvCents ?? customer.total_spent_cents");
    expect(crmDashboard).toContain("c?.ltvCents ?? c?.total_spent_cents");
    expect(crmDashboard).toContain("customer.fullName || customer.name || customer.full_name");
    expect(clientesRoute).toContain("validateSearch:");
    expect(clientesRoute).toContain("listCustomers({ data: {} })");
    expect(leadsInbox).toContain('to="/workspace/clientes"');
  });
});
