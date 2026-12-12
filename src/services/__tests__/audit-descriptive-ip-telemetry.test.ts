import { describe, it, expect, vi, beforeEach } from "vitest";

const insertedRows: any[] = [];

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    from: (table: string) => {
      if (table === "audit_logs") {
        return {
          insert: async (payload: any) => {
            insertedRows.push(payload);
            return { error: null };
          },
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: async () => ({
                  data: insertedRows.map((r, i) => ({
                    id: `audit-${i + 1}`,
                    created_at: "2026-11-30T15:00:00.000Z",
                    ...r,
                  })),
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          in: async () => ({ data: [], error: null }),
        }),
      };
    },
  }),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      validator: () => chain,
      inputValidator: () => chain,
      handler: (fn: any) => (input: any) => fn({ data: input?.data }),
    };
    return chain;
  },
}));

vi.mock("@tanstack/start-server-core", () => {
  const map: Record<string, string> = {
    "cf-connecting-ip": "177.136.240.42",
    "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0",
    "cf-ipcity": "São Miguel do Oeste",
    "cf-region": "SC",
    "cf-ipcountry": "BR",
  };
  return {
    getRequestHeader: (key: string) => map[key.toLowerCase()] || undefined,
  };
});

vi.mock("@/lib/server-access", () => ({
  getServerIdentity: async () => ({
    id: "user-1",
    store_id: "store-1",
    role: "manager",
    full_name: "Gestor Teste",
    memberships: [{ store_id: "store-1", role: "manager" }],
  }),
  assertStoreAccess: () => {},
}));

import { logAuditAction } from "@/services/audit.functions";
import { getStoreAuditLogs } from "@/services/admin-logs.functions";

describe("Audit Logs Descritivos com IP, Usuário, Dispositivo e Data/Hora", () => {
  beforeEach(() => {
    insertedRows.length = 0;
  });

  it("persiste descrição legível, IP real, user-agent, dispositivo, cidade, ator e rota em audit_logs", async () => {
    await logAuditAction(
      {
        id: "user-1",
        store_id: "store-1",
        role: "manager",
        full_name: "Gestor Teste",
      } as any,
      "PUBLISH_BUILDER_VERSION",
      "experience_version",
      "ver-123",
      { title: "Landing Turismo", nodes_count: 12 },
      {
        description: 'Publicou versão v3 no OmniBuilder ("Landing Turismo")',
        route: "builder.publishBuilderVersion",
      },
    );

    expect(insertedRows).toHaveLength(1);
    const row = insertedRows[0];
    expect(row.store_id).toBe("store-1");
    expect(row.user_id).toBe("user-1");
    expect(row.actor_name).toBe("Gestor Teste");
    expect(row.actor_role).toBe("manager");
    expect(row.ip_address).toBe("177.136.240.42");
    expect(row.user_agent).toContain("Chrome/131");
    expect(row.device_name).toBeTruthy();
    expect(row.description).toBe('Publicou versão v3 no OmniBuilder ("Landing Turismo")');
    expect(row.route).toBe("builder.publishBuilderVersion");

    const logs = await getStoreAuditLogs({ data: { limit: 10 } });
    expect(logs).toHaveLength(1);
    expect(logs[0].ip_address).toBe("177.136.240.42");
    expect(logs[0].description).toContain("Publicou versão v3");
    expect(logs[0].user_name).toBe("Gestor Teste");
    expect(logs[0].actor_role).toBe("manager");
  });

  it("gera descrição automática quando options.description não é informada", async () => {
    await logAuditAction(
      { id: "user-1", store_id: "store-1", role: "admin" } as any,
      "CREATE_CLASSIFIED",
      "classified",
      "cls-999",
      { title: "Pacote Gramado 2027" },
    );

    expect(insertedRows).toHaveLength(1);
    expect(insertedRows[0].description).toContain('Criou classified "Pacote Gramado 2027"');
  });
});
