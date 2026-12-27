import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

describe("Vertical Subsystem Isolation Guardrails", () => {
  it("keeps workspace profile/account menus strictly inside /workspace/*", () => {
    const profileMenu = read("src/components/workspace/workspace-profile-menu.tsx");

    expect(profileMenu).not.toContain('"/conta/');
    expect(profileMenu).toContain('to="/workspace/perfil"');
    expect(profileMenu).toContain('to="/workspace/notificacoes"');
  });

  it("isolates Copilot/Talk order links to /workspace/pedidos/$id inside workspace", () => {
    const card = read("src/components/chat/chat-commerce-card.tsx");
    expect(card).toContain('startsWith("/workspace")');
    expect(card).toContain('to="/workspace/pedidos/$id"');
  });

  it("isolates portal selector on vertical subdomains away from Waesy main storefront", () => {
    const portal = read("src/routes/auth.portal-selector.tsx");
    expect(portal).toContain("resolveSubsystemFromHost");
    expect(portal).toContain("isIsolatedVerticalHost");
    expect(portal).not.toContain("bg-emerald-500");
    expect(portal).not.toContain("text-emerald-600");
  });

  it("prevents AdminShell logout and AdminMaster error fallback from leaking to /", () => {
    const adminShell = read("src/components/admin/admin-shell.tsx");
    const adminMaster = read("src/routes/admin-master.tsx");
    const tenantSwitcher = read("src/components/admin/tenant-switcher.tsx");

    expect(adminShell).toContain('window.location.href = "/painel"');
    expect(adminMaster).toContain('<Link to="/admin-master">Início</Link>');
    expect(tenantSwitcher).not.toContain('"/conta"');
  });

  it("keeps candidate hunter profile inspection inside workspace modal", () => {
    const candidates = read("src/routes/workspace.empregos.candidatos.tsx");
    expect(candidates).toContain("setHunterDetailCandidate(candidate)");
    expect(candidates).toContain("hunterDetailCandidate");
  });

  it("neutralizes Waesy branding inside standalone Copilot route", () => {
    const copilot = read("src/routes/workspace.copilot.tsx");
    expect(copilot).not.toContain("Workspace Waesy");
    expect(copilot).not.toContain("Painel Waesy");
    expect(copilot).not.toContain("no Waesy");
  });
});
