import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildCanonicalUserSessionFromIdentity } from "../auth.functions";
import {
  assertStoreAccess,
  isPlatformAdminIdentity,
  isPlatformAdminSession,
  type ServerIdentity,
} from "@/lib/identity-core";
import {
  checkSessionVerticalAccess,
  checkStoreVerticalAccess,
} from "@/lib/architecture/vertical-entitlement";
import { canAccessWorkspaceGroup } from "@/lib/multi-brand-engine";
import {
  getMasterSidebarPillars,
  resolveWorkspaceNavigation,
} from "@/lib/workspace-navigation";

const AI_ROUTES = [
  "/workspace/copilot",
  "/workspace/squads",
  "/workspace/skills",
  "/workspace/inteligencia/radar",
  "/workspace/viabilidade",
  "/workspace/simulacao",
  "/workspace/simlab/focus-group",
  "/workspace/mining",
  "/workspace/tokens",
] as const;

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

describe("DEC-582 — Copilot Independent Navigation, Admin Master Preservation & Paid/Master Entitlements", () => {
  it("preserva isPlatformAdmin/isMaster no contexto de loja (role: owner) e libera /workspace/copilot e rotas irmãs sem bloqueio", () => {
    const freeStoreId = "11111111-1111-4111-8111-111111111111";

    // Caso 1: Admin Master com profile.role='platform_admin' operando loja free onde membership.role='owner'
    const adminInStoreIdentity: ServerIdentity = {
      id: "admin-user-01",
      role: "owner", // simula cenário onde papel da loja tentaria sobrescrever
      store_id: freeStoreId,
      isPlatformAdmin: true,
      isMaster: true,
      email: "master@waesy.com.br",
      profile: {
        id: "admin-user-01",
        full_name: "Admin Master",
        role: "platform_admin",
      },
      user: {
        id: "admin-user-01",
        email: "master@waesy.com.br",
        app_metadata: { role: "platform_admin", is_master: true },
        user_metadata: { full_name: "Admin Master" },
      },
      memberships: [
        {
          store_id: freeStoreId,
          role: "owner",
          name: "Loja Teste Free",
          slug: "loja-teste-free",
          subscription_tier: "free",
          plan_tier: "free",
          enabled_modules: [],
        },
      ],
    };

    const session = buildCanonicalUserSessionFromIdentity(adminInStoreIdentity);
    expect(session).not.toBeNull();
    expect(session?.isPlatformAdmin).toBe(true);
    expect(session?.isMaster).toBe(true);
    expect(session?.role).toBe("platform_admin");
    expect(session?.user?.role).toBe("platform_admin");
    expect(session?.store_id).toBe(freeStoreId);
    expect(session?.storeRole).toBe("owner");
    expect(isPlatformAdminSession(session)).toBe(true);
    expect(isPlatformAdminIdentity(adminInStoreIdentity)).toBe(true);

    // assertStoreAccess nunca rebaixa role de Admin Master nem bloqueia troca de loja
    const mutableIdentity: ServerIdentity = {
      ...adminInStoreIdentity,
      role: "platform_admin",
    };
    assertStoreAccess(mutableIdentity, ["owner"], "22222222-2222-4222-8222-222222222222");
    expect(mutableIdentity.role).toBe("platform_admin");
    expect(mutableIdentity.store_id).toBe("22222222-2222-4222-8222-222222222222");

    // Bypass legítimo imediato em /workspace/copilot e todas as rotas irmãs mesmo em loja free
    for (const pathname of AI_ROUTES) {
      const access = checkSessionVerticalAccess(session, { pathname });
      expect(access.allowed, `Admin Master bloqueado em ${pathname}`).toBe(true);
      expect(access.requiresProUpgrade).toBe(false);
    }

    // Caso 2: Mesmo se isPlatformAdmin não veio predefinido, profile.role='master' preserva privilégio contra role='owner'
    const adminViaProfileOnly = buildCanonicalUserSessionFromIdentity({
      id: "admin-user-02",
      role: "owner",
      store_id: freeStoreId,
      profile: { id: "admin-user-02", role: "master" },
      memberships: [
        {
          store_id: freeStoreId,
          role: "owner",
          subscription_tier: "free",
          plan_tier: "free",
        },
      ],
    });
    expect(adminViaProfileOnly?.isPlatformAdmin).toBe(true);
    expect(adminViaProfileOnly?.isMaster).toBe(true);
    expect(adminViaProfileOnly?.role).toBe("platform_admin");
    expect(
      checkSessionVerticalAccess(adminViaProfileOnly, { pathname: "/workspace/copilot" }).allowed,
    ).toBe(true);

    // Caso Negativo Zero-Trust: owner/admin comum de loja NÃO recebe privilégio de Admin Master
    const regularOwnerSession = buildCanonicalUserSessionFromIdentity({
      id: "regular-owner-01",
      role: "owner",
      store_id: freeStoreId,
      profile: { id: "regular-owner-01", role: "customer" },
      user: {
        id: "regular-owner-01",
        email: "lojista@exemplo.com",
        app_metadata: {},
        user_metadata: { role: "platform_admin" }, // user_metadata editável pelo cliente não eleva privilégio
      },
      memberships: [
        {
          store_id: freeStoreId,
          role: "owner",
          subscription_tier: "free",
          plan_tier: "free",
          enabled_modules: [],
        },
      ],
    });
    expect(regularOwnerSession?.isPlatformAdmin).toBe(false);
    expect(regularOwnerSession?.isMaster).toBe(false);
    expect(regularOwnerSession?.role).toBe("owner");
    expect(isPlatformAdminSession(regularOwnerSession)).toBe(false);
  });

  it("libera /workspace/copilot e rotas irmãs para lojas enterprise, professional e Licença Master sem enabled_modules; bloqueia loja free com barreira clara", () => {
    const allowedStores = [
      {
        label: "enterprise sem enabled_modules",
        store: {
          id: "store-ent",
          subscription_tier: "enterprise",
          brand_origin: "turis",
          enabled_modules: [],
        },
      },
      {
        label: "professional em vertical dedicada sem enabled_modules",
        store: {
          id: "store-pro",
          subscription_tier: "professional",
          brand_origin: "turis",
          enabled_modules: [],
        },
      },
      {
        label: "pro sem enabled_modules",
        store: {
          id: "store-pro-short",
          subscription_tier: "pro",
          brand_origin: "wider",
          enabled_modules: [],
        },
      },
      {
        label: "plan_tier enterprise com subscription_tier legado starter",
        store: {
          id: "store-legacy-ent",
          plan_tier: "enterprise",
          subscription_tier: "starter",
          brand_origin: "turis",
          enabled_modules: [],
        },
      },
      {
        label: "objeto aninhado membership.store enterprise",
        store: {
          store_id: "store-nested-ent",
          role: "owner",
          store: {
            id: "store-nested-ent",
            subscription_tier: "enterprise",
            enabled_modules: [],
          },
        },
      },
      {
        label: "is_platform_root (Licença Master)",
        store: {
          id: "store-root",
          is_platform_root: true,
          subscription_tier: "free",
          enabled_modules: [],
        },
      },
      {
        label: "subscription_status exempt (Licença Master Ativa)",
        store: {
          id: "store-exempt",
          subscription_status: "exempt",
          subscription_tier: "free",
          enabled_modules: [],
        },
      },
      {
        label: "settings.master_license true",
        store: {
          id: "store-master-flag",
          subscription_tier: "free",
          settings: { master_license: true },
          enabled_modules: [],
        },
      },
    ];

    for (const { label, store } of allowedStores) {
      for (const pathname of AI_ROUTES) {
        const res = checkStoreVerticalAccess(store, { pathname, isPlatformAdmin: false });
        expect(res.allowed, `Falhou para "${label}" em ${pathname}`).toBe(true);
        expect(res.requiresProUpgrade, `requiresProUpgrade indevido para "${label}" em ${pathname}`).toBe(
          false,
        );
      }
      const flatStore = (store as any).store || store;
      expect(
        canAccessWorkspaceGroup(flatStore, "intelligence-squads"),
        `canAccessWorkspaceGroup(intelligence-squads) falhou para "${label}"`,
      ).toBe(true);
      expect(
        canAccessWorkspaceGroup(flatStore, "tourism-intelligence"),
        `canAccessWorkspaceGroup(tourism-intelligence) falhou para "${label}"`,
      ).toBe(true);
    }

    // Lojas FREE recebem barreira clara de upgrade em todas as rotas de Copilot / IA
    const freeStores = [
      {
        id: "store-free-retail",
        subscription_tier: "free",
        plan_tier: "free",
        niche: "retail",
        enabled_modules: [],
      },
      {
        id: "store-free-tourism",
        subscription_tier: "free",
        plan_tier: "free",
        brand_origin: "turis",
        niche: "tourism",
        enabled_modules: [],
      },
      {
        id: "store-free-copilot-origin",
        subscription_tier: "free",
        plan_tier: "free",
        brand_origin: "waesy_copilot",
        enabled_modules: [],
      },
    ];

    for (const freeStore of freeStores) {
      for (const pathname of AI_ROUTES) {
        const res = checkStoreVerticalAccess(freeStore, { pathname, isPlatformAdmin: false });
        expect(res.allowed, `Loja free (${freeStore.id}) não deveria acessar ${pathname}`).toBe(false);
        expect(res.requiresProUpgrade).toBe(true);
        expect(res.reason).toBeTruthy();
        expect(res.reason).toMatch(/upgrade|Professional|Enterprise/i);
      }
      expect(canAccessWorkspaceGroup(freeStore, "intelligence-squads")).toBe(false);
    }
  });

  it("não renomeia o supermódulo inteligencia para 'Radar' em tourism ou qualquer outro nicho e abre Copilot em nova aba independente", () => {
    const niches = [
      "tourism",
      "gastronomy",
      "retail",
      "services",
      "beauty_salon",
      "barbershop",
      "healthcare",
      "legal",
      "real_estate",
      "events",
      "automotive",
      "education",
      "news",
      "jobs",
      "pharmacy",
      "supermarket",
    ];

    for (const niche of niches) {
      const storeCtx = { primary_niche_id: niche, niche, settings: { onboarding_completed: true } };
      const pillars = getMasterSidebarPillars(resolveWorkspaceNavigation(storeCtx), storeCtx);
      const intelPillar = pillars.find((p) => p.id === "inteligencia");

      expect(intelPillar, `Supermódulo inteligencia ausente no nicho "${niche}"`).toBeDefined();
      expect(intelPillar?.label).toBe("IA & Copilot");
      expect(intelPillar?.shortLabel).toBe("Copilot");
      expect(intelPillar?.label.toLowerCase()).not.toBe("radar");
      expect(intelPillar?.shortLabel.toLowerCase()).not.toBe("radar");

      // Copilot deve abrir em nova aba independente
      const copilotItem = intelPillar?.items.find((i) => i.path === "/workspace/copilot");
      expect(copilotItem?.label).toBe("Copilot");
      expect(copilotItem?.externalNewTab).toBe(true);

      // Radar permanece apenas como submódulo dentro de Inteligência
      const radarItem = intelPillar?.items.find((i) => i.path === "/workspace/inteligencia/radar");
      expect(radarItem?.label).toBe("Radar");
    }

    // Turismo mantém Radar Turístico como submódulo, jamais como rótulo do supermódulo
    const tourismPillars = getMasterSidebarPillars(
      resolveWorkspaceNavigation({ primary_niche_id: "tourism", settings: { onboarding_completed: true } }),
      { primary_niche_id: "tourism", settings: { onboarding_completed: true } },
    );
    const tourismIntel = tourismPillars.find((p) => p.id === "inteligencia");
    expect(tourismIntel?.label).toBe("IA & Copilot");
    expect(tourismIntel?.shortLabel).toBe("Copilot");
    expect(tourismIntel?.items.some((i) => i.path === "/workspace/turismo/radar")).toBe(true);

    // Independência estrutural Full-Page e nova aba em todos os pontos de entrada e na rail interna do Copilot
    const workspaceLayoutSource = readRepoFile("src/routes/workspace.tsx");
    expect(workspaceLayoutSource).toContain('pathname.startsWith("/workspace/copilot")');
    expect(workspaceLayoutSource).toContain("isPlatformAdminSession");

    const workspaceShellSource = readRepoFile("src/components/workspace/workspace-shell.tsx");
    expect(workspaceShellSource).toContain("isPlatformAdminSession(session)");
    expect(workspaceShellSource).toContain("item.externalNewTab");
    expect(workspaceShellSource).toContain('target="_blank"');
    expect(workspaceShellSource).toContain('rel="noopener noreferrer"');

    const allToolsSource = readRepoFile("src/components/workspace/workspace-all-tools-dialog.tsx");
    expect(allToolsSource).toContain('tool.path === "/workspace/copilot"');
    expect(allToolsSource).toContain('target="_blank"');

    const aiChatShellSource = readRepoFile("src/components/chat/ai-chat-shell.tsx");
    expect(aiChatShellSource).toContain('showBack={mode !== "workspace"}');
    expect(aiChatShellSource).toContain('openInternalLinksInNewTab={mode === "workspace"}');

    const navRailSource = readRepoFile("src/design-system/layouts/navigation-rail.tsx");
    expect(navRailSource).toContain('externalNewTab: true');
    expect(navRailSource).toContain('target="_blank"');

    // Todas as rotas irmãs de IA aplicam a mesma regra canônica
    for (const relRoute of [
      "src/routes/workspace.copilot.tsx",
      "src/routes/workspace.squads.tsx",
      "src/routes/workspace.squads.index.tsx",
      "src/routes/workspace.skills.tsx",
      "src/routes/workspace.inteligencia.radar.tsx",
      "src/routes/workspace.viabilidade.tsx",
      "src/routes/workspace.simulacao.tsx",
      "src/routes/workspace.simlab.focus-group.tsx",
      "src/routes/workspace.mining.tsx",
      "src/routes/workspace.tokens.tsx",
    ]) {
      expect(readRepoFile(relRoute)).toContain("checkSessionVerticalAccess");
    }
  });
});
