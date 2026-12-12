import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  getMasterSidebarPillars,
  resolveWorkspaceNavigation,
} from "@/lib/workspace-navigation";
import { checkStoreVerticalAccess } from "@/lib/architecture/vertical-entitlement";
import { getWhatsAppNicheCatalog } from "@/lib/niches/niche-ssot";
import { getWhatsAppAutomationPresetForNiche } from "@/routes/workspace.whatsapp.automacoes";

describe("Onda 2 — Supermódulos, Auto-Ocultar Ativação, Zero 404/as never, Isolamento Chat/Copilot, WhatsApp Nichado e Editorial Honesto", () => {
  it("auto-oculta Ativação após 100%, unifica Turismo em supermódulos e marca Chat e Copilot com externalNewTab", () => {
    const groups = resolveWorkspaceNavigation(
      {
        segment: "tourism",
        settings: { segment: "tourism", onboarding_completed: false },
      },
      { userRole: "owner" },
    );

    const beforeComplete = getMasterSidebarPillars(groups, {
      segment: "tourism",
      settings: { segment: "tourism", onboarding_completed: false, onboarding_progress: 60 },
    });
    const activationPillar = beforeComplete.find((p) => p.id === "ativacao");
    expect(activationPillar).toBeDefined();
    expect(activationPillar?.badge).toBe("60%");
    expect(activationPillar?.items.some((i) => i.path === "/workspace/onboarding")).toBe(true);

    // Supermódulos coesos de Turismo: Comercial + Viagens & Embarques (12 canônicos + Ativação temporária = 13)
    expect(beforeComplete.length).toBe(13);
    const comercialPillar = beforeComplete.find((p) => p.id === "comercial");
    const operacaoPillar = beforeComplete.find((p) => p.id === "operacao");
    expect(comercialPillar).toBeDefined();
    expect(operacaoPillar?.label).toBe("Viagens & Embarques");
    expect(operacaoPillar?.items.some((i) => i.path.includes("/workspace/turismo/"))).toBe(true);

    // Chat e Copilot abrem em nova aba isolada
    const allItems = beforeComplete.flatMap((p) => p.items);
    const chatItem = allItems.find((i) => i.path === "/workspace/atendimento/chat");
    const copilotItem = allItems.find((i) => i.path === "/workspace/copilot");
    expect(chatItem?.externalNewTab).toBe(true);
    expect(copilotItem?.externalNewTab).toBe(true);

    // Após 100% de ativação, supermódulo Ativação some da rail principal (12 supermódulos), mantendo acesso discreto em Configurações
    const afterComplete = getMasterSidebarPillars(groups, {
      segment: "tourism",
      settings: { segment: "tourism", onboarding_completed: true },
    });
    expect(afterComplete.some((p) => p.id === "ativacao")).toBe(false);
    expect(afterComplete.length).toBe(12);
    expect(
      afterComplete.find((p) => p.id === "configuracoes")?.items.some((i) => i.path === "/workspace/onboarding"),
    ).toBe(true);
    expect(afterComplete.flatMap((p) => p.items.map((i) => i.path))).not.toContain("/workspace/onboarding/revisao");
  });

  it("garante 0 rotas quebradas em workspace-navigation.ts e 0 casts to={... as never} em src/components e src/routes", () => {
    const rt = fs.readFileSync(path.resolve(process.cwd(), "src/routeTree.gen.ts"), "utf8");
    const validPaths = new Set(
      [...rt.matchAll(/fullPath:\s*'([^']+)'/g)].map((m) =>
        m[1].length > 1 && m[1].endsWith("/") ? m[1].slice(0, -1) : m[1],
      ),
    );

    const navSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/workspace-navigation.ts"),
      "utf8",
    );
    const navPaths = [...new Set([...navSrc.matchAll(/path:\s*["'](\/workspace[^"'?]*)/g)].map((m) => m[1]))];
    for (const p of navPaths) {
      const normalized = p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p;
      expect(validPaths.has(normalized), `Rota inexistente em workspace-navigation.ts: ${p}`).toBe(true);
    }

    const scanDirs = ["src/components", "src/routes"];
    const offending: string[] = [];
    const walk = (dir: string) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(ent.name) && !ent.name.includes(".test.")) {
          const s = fs.readFileSync(full, "utf8");
          if (/to=\{[^}]*as never|navigate\(\{\s*to:[^}]*as never/.test(s)) {
            offending.push(full);
          }
        }
      }
    };
    scanDirs.forEach((d) => walk(path.resolve(process.cwd(), d)));
    expect(offending).toEqual([]);
  }, 15_000);

  it("libera Copilot sem bloqueio para Admin Master e plano Enterprise", () => {
    const masterRes = checkStoreVerticalAccess(
      { subscription_tier: "free", brand_origin: "turis" },
      { pathname: "/workspace/copilot", isPlatformAdmin: true },
    );
    expect(masterRes.allowed).toBe(true);

    const enterpriseRes = checkStoreVerticalAccess(
      { subscription_tier: "enterprise", brand_origin: "turis" },
      { pathname: "/workspace/copilot", isPlatformAdmin: false },
    );
    expect(enterpriseRes.allowed).toBe(true);
  });

  it("nicha automações WhatsApp para Turismo sem vazar Mobilidade/Motoboy ou Estoque de Varejo", () => {
    const tourismPreset = getWhatsAppAutomationPresetForNiche("tourism");
    const tourismCatalog = getWhatsAppNicheCatalog("tourism");
    expect(tourismPreset.defaultTemplate.shortcut).toBe("cadastro_cliente_boas_vindas");
    expect(tourismCatalog.templates.some((t) => t.shortcut === "boas_vindas_viagem")).toBe(true);
    expect(tourismPreset.variables).toContain("{{destino}}");
    expect(tourismPreset.variables).toContain("{{link_proposta}}");
    const cardsText = tourismPreset.conciergeCards
      .map((c) => `${c.title} ${c.description} ${c.steps.join(" ")}`)
      .join(" ")
      .toLowerCase();
    expect(cardsText).not.toContain("motoboy");
    expect(cardsText).not.toContain("mobilidade");
    expect(cardsText).not.toContain("regras de estoque");
    expect(cardsText).toContain("vouchers");
  });

  it("editorial.functions.ts não injeta posts fake hardcoded quando o banco está vazio", () => {
    const editorialSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/editorial.functions.ts"),
      "utf8",
    );
    expect(editorialSrc).not.toContain("Sunset Sessions");
    expect(editorialSrc).not.toContain("Drop Limitado");
    expect(editorialSrc).not.toContain("rave_noir");
  });
});
