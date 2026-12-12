import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { assertStoreAccess as mockedAssertStoreAccess } from "@/lib/server-access";
import { assertStoreAccess as realAssertStoreAccess } from "@/lib/identity-core";
import {
  _getAttendanceBusinessIntelligence,
  formatOperationalWorkerStatusLabel,
  resolveOperationalWorkerStatus,
} from "./whatsapp-operations-metrics.functions";

function createMockDb(tables: Record<string, any[]>, rpcData: any = null) {
  return {
    rpc: async () => ({ data: rpcData, error: null }),
    from: (table: string) => {
      let rows = [...(tables[table] || [])];
      const chain: any = {
        select: () => chain,
        eq: (col: string, val: any) => {
          rows = rows.filter((r) => r[col] === val);
          return chain;
        },
        neq: (col: string, val: any) => {
          rows = rows.filter((r) => r[col] !== val);
          return chain;
        },
        in: (col: string, vals: any[]) => {
          rows = rows.filter((r) => vals.includes(r[col]));
          return chain;
        },
        gte: (col: string, val: any) => {
          rows = rows.filter((r) => String(r[col] || "") >= String(val));
          return chain;
        },
        order: () => chain,
        limit: (n: number) => {
          rows = rows.slice(0, n);
          return chain;
        },
        maybeSingle: async () => ({ data: rows[0] || null, error: null }),
        then: (resolve: any, reject?: any) => Promise.resolve({ data: rows, error: null }).then(resolve, reject),
      };
      return chain;
    },
  };
}

describe("Atendimento — Worker Status Real (Zero unknown), BI Multi-Tenant & Contratos Chat Standalone", () => {
  it("resolveOperationalWorkerStatus jamais retorna unknown e classifica Ativo, Requer Atenção e Aguardando Primeiro Canal corretamente", () => {
    expect(
      resolveOperationalWorkerStatus({
        rawStatus: "unknown",
        connectedChannels: 1,
        outboxPending: 0,
        outboxFailed: 0,
        outboxDeadLetter: 0,
      }),
    ).toBe("healthy");
    expect(formatOperationalWorkerStatusLabel("healthy")).toBe("Ativo");

    expect(
      resolveOperationalWorkerStatus({
        rawStatus: "running",
        connectedChannels: 1,
        outboxPending: 2,
        outboxFailed: 1,
        outboxDeadLetter: 0,
      }),
    ).toBe("degraded");
    expect(formatOperationalWorkerStatusLabel("degraded")).toBe("Requer Atenção");

    expect(
      resolveOperationalWorkerStatus({
        rawStatus: "unknown",
        connectedChannels: 0,
        outboxPending: 3,
        outboxFailed: 0,
        outboxDeadLetter: 0,
        workerCount: 0,
      }),
    ).toBe("degraded");

    expect(
      resolveOperationalWorkerStatus({
        rawStatus: "unknown",
        connectedChannels: 0,
        outboxPending: 0,
        outboxFailed: 0,
        outboxDeadLetter: 0,
        workerCount: 0,
      }),
    ).toBe("inactive");
    expect(formatOperationalWorkerStatusLabel("inactive")).toBe("Aguardando Primeiro Canal");
    expect(formatOperationalWorkerStatusLabel("unknown")).toBe("Aguardando Primeiro Canal");
  });

  it("calcula contagem real de whatsapp_outbox por store_id quando RPC retorna nulo e isola tenant", async () => {
    vi.mocked(mockedAssertStoreAccess).mockImplementation(realAssertStoreAccess as any);
    const storeA = "11111111-1111-4111-8111-111111111111";
    const storeB = "22222222-2222-4222-8222-222222222222";
    const db = createMockDb(
      {
        chat_threads: [],
        whatsapp_channel_instances: [
          { id: "ch-a", store_id: storeA, display_name: "Principal", status: "connected", is_active: true },
        ],
        chat_departments: [{ id: "d-1", store_id: storeA, name: "Comercial", slug: "comercial", sla_minutes: 15 }],
        workspace_members: [],
        chat_thread_transfers: [],
        whatsapp_outbox: [
          { store_id: storeA, status: "pending" },
          { store_id: storeA, status: "failed" },
          { store_id: storeB, status: "dead_letter" },
        ],
      },
      null,
    );

    const bi = await _getAttendanceBusinessIntelligence(
      { storeId: storeA, rangeDays: 7 },
      {
        db,
        identity: { id: "u-1", store_id: storeA, role: "owner", memberships: [{ store_id: storeA, role: "owner" }] },
      },
    );

    expect(bi.summary.outboxPending).toBe(1);
    expect(bi.summary.outboxFailed).toBe(1);
    expect(bi.summary.outboxDeadLetter).toBe(0);
    expect(bi.summary.workerStatus).toBe("degraded");

    await expect(
      _getAttendanceBusinessIntelligence(
        { storeId: storeB, rangeDays: 7 },
        {
          db,
          identity: { id: "u-2", store_id: storeA, role: "seller", memberships: [{ store_id: storeA, role: "seller" }] },
        },
      ),
    ).rejects.toThrow();
  });

  it("garante nomenclatura Chat (zero Chat Ao Vivo), nova aba target=_blank, Full-Page sem sidebar e header sem duplicação desktop", () => {
    const nav = fs.readFileSync(path.resolve(process.cwd(), "src/lib/workspace-navigation.ts"), "utf8");
    const header = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/atendimento/AtendimentoSubmoduleHeader.tsx"),
      "utf8",
    );
    const chatRoute = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.atendimento.chat.tsx"),
      "utf8",
    );
    const wsRoute = fs.readFileSync(path.resolve(process.cwd(), "src/routes/workspace.tsx"), "utf8");
    const overview = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/atendimento/AtendimentoOverviewView.tsx"),
      "utf8",
    );
    const chatWs = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/atendimento/AtendimentoChatWorkspace.tsx"),
      "utf8",
    );

    expect(nav).not.toContain("Chat Ao Vivo");
    expect(nav).toContain('{ path: "/workspace/atendimento/chat", label: "Chat", icon: MessageSquare, externalNewTab: true }');
    expect(header).toContain('target="_blank"');
    expect(header).toContain('rel="noopener noreferrer"');
    expect(header).toContain("Abrir Chat");
    expect(header).toContain("md:hidden");
    expect(chatRoute).not.toMatch(/chat ao vivo/i);
    expect(wsRoute).toContain('pathname === "/workspace/atendimento/chat"');
    expect(wsRoute).toContain("isStandaloneVerticalApp");
    expect(chatWs).not.toContain('aria-label="Voltar ao Workspace"');
    expect(chatWs).not.toContain('href="/workspace"');
    expect(chatWs).not.toContain('href="/workspace/atendimento"');
    expect(overview).not.toContain('"unknown"');

    // Isolamento Copilot Full-Page e zero 404 em links corrigidos
    const aiShell = fs.readFileSync(path.resolve(process.cwd(), "src/components/chat/ai-chat-shell.tsx"), "utf8");
    const wsShell = fs.readFileSync(path.resolve(process.cwd(), "src/components/workspace/workspace-shell.tsx"), "utf8");
    const commModal = fs.readFileSync(path.resolve(process.cwd(), "src/components/community/CreateCommunityModal.tsx"), "utf8");
    const commRoute = fs.readFileSync(path.resolve(process.cwd(), "src/routes/_store.comunidades.index.tsx"), "utf8");
    expect(aiShell).not.toContain("Voltar ao Workspace");
    expect(wsShell).not.toContain("/workspace/inteligencia/ia");
    expect(commModal).not.toContain("/_store/c/");
    expect(commRoute).not.toContain("/_store/c/");

    // Bidirecionalidade real: Chat carrega chat_departments e escuta Realtime de Filas, Canais, Macros e Automações
    expect(chatRoute).toContain("listChatDepartments");
    expect(chatWs).toContain('table: "chat_departments"');
    expect(chatWs).toMatch(/table: "whatsapp_channel_(live_state|instances)"/);
    expect(chatWs).toContain('table: "store_quick_answers"');
    expect(chatWs).toContain('table: "store_workflows"');
  });

  it("garante isolamento total de links internos em Chat/Copilot, abertura em nova aba de todos os pontos do Workspace, zero jargão técnico e zero 404 estendido", () => {
    const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

    // 1. Zero 404 estendido
    expect(read("src/services/notifications.functions.ts")).not.toContain('"/conta/cursos"');
    expect(read("src/services/notifications.functions.ts")).toContain('"/conta/criadores"');
    expect(read("src/services/builder.functions.ts")).not.toContain('button_link: "/catalog"');
    expect(read("src/lib/builder/section-templates.ts")).not.toContain('linkUrl: "/produtos"');
    expect(read("src/routes/workspace.empregos.candidatos.tsx")).toContain('to="/u/$username"');

    // 2. Zero fugas same-tab dentro de Chat e Copilot standalone
    const dossier = read("src/components/atendimento/copilot-dossier-panel.tsx");
    expect(dossier).toContain('to="/workspace/turismo/propostas/novo"');
    expect(dossier).toContain('to="/workspace/contratos"');
    expect((dossier.match(/target="_blank"/g) || []).length).toBeGreaterThanOrEqual(2);

    const wsCopilot = read("src/routes/workspace.copilot.tsx");
    expect(wsCopilot).not.toContain('view", "embedded"');
    expect(wsCopilot).not.toContain('mobileFallbackHref="/workspace"');
    expect(wsCopilot).toContain('window.open(qs ? `${target}?${qs}` : target, "_blank", "noopener,noreferrer")');

    const aiShell = read("src/components/chat/ai-chat-shell.tsx");
    expect(aiShell).toContain('showBack={mode !== "workspace"}');
    expect(aiShell).toContain('openInternalLinksInNewTab={mode === "workspace"}');

    // 3. Abertura em nova aba a partir dos entry points do Workspace
    expect(read("src/routes/workspace.atendimento.whatsapp.tsx")).toContain('to="/workspace/atendimento/chat"');
    expect(read("src/routes/workspace.atendimento.whatsapp.tsx")).toContain('target="_blank"');
    expect(read("src/components/workspace/workspace-quick-chat-dock.tsx")).toContain('target="_blank"');
    expect(read("src/components/workspace/workspace-all-tools-dialog.tsx")).toContain('tool.path === "/workspace/atendimento/chat"');
    expect(read("src/components/workspace/workspace-all-tools-dialog.tsx")).toContain('target="_blank"');
    expect(read("src/routes/workspace.configuracoes.integracoes.tsx")).toContain('to="/workspace/atendimento/chat" target="_blank"');
    expect(read("src/routes/workspace.crm.tsx")).toContain('window.open(`/workspace/atendimento/chat');
    expect(read("src/routes/workspace.clientes.index.tsx")).toContain('window.open(`/workspace/atendimento/chat');
    expect(read("src/routes/workspace.comercial.tsx")).toContain('window.open(`/workspace/atendimento/chat');
    expect(read("src/components/support/HelpdeskTriPaneWorkspace.tsx")).toContain('target="_blank"');
    expect(read("src/components/support/CustomerSuccessOnboardingSheet.tsx")).toContain('target="_blank"');
    expect(read("src/components/shell/global-menu-hub.tsx")).toContain('window.open("/workspace/copilot", "_blank", "noopener,noreferrer")');

    // 4. Zero jargão técnico em Atendimento/WhatsApp
    const metricsPanel = read("src/components/chat/whatsapp-operations-metrics-panel.tsx");
    expect(metricsPanel).not.toContain("Dead-letter");
    expect(metricsPanel).not.toContain("Último heartbeat");
    expect(metricsPanel).not.toContain(">Worker<");
    expect(metricsPanel).toContain("Processamento");
    expect(metricsPanel).toContain("Última verificação");

    const overview = read("src/components/atendimento/AtendimentoOverviewView.tsx");
    expect(overview).not.toContain("Pendentes Outbox");
    expect(overview).not.toContain("Dead-Letter");
    expect(overview).toContain("Envios Pendentes");

    const waRoute = read("src/routes/workspace.atendimento.whatsapp.tsx");
    expect(waRoute).not.toContain("QR Code VPS");
    expect(waRoute).not.toContain("Evolution API");
  });
});
