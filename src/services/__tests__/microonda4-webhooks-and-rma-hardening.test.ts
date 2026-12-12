import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: (schema: any) => ({
      handler: (fn: any) => async (args: any) => {
        const raw = args && typeof args === "object" && "data" in args ? args.data : args;
        const validated = schema && typeof schema.parse === "function" ? schema.parse(raw) : raw;
        return fn({ data: validated });
      },
    }),
    handler: (fn: any) => async (args: any) => fn(args || {}),
  }),
}));

vi.mock("@tanstack/start-server-core", () => ({
  getRequest: () => null,
}));

vi.mock("@/lib/logger", () => ({
  logSystemError: vi.fn(),
}));

vi.mock("@/services/corporate-email.functions", () => ({
  ingestInboundCorporateEmail: vi.fn(async () => ({ messageId: "msg-1", threadId: "thr-1" })),
}));

const STORE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STORE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";
const ID_1 = "44444444-4444-4444-8444-444444444444";
const ID_2 = "55555555-5555-4555-8555-555555555555";

const mockGetServerIdentity = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    from: (...args: unknown[]) => mockFrom(...args),
    rpc: (...args: unknown[]) => mockRpc(...args),
  }),
  getAnonServerClient: () => ({
    from: (...args: unknown[]) => mockFrom(...args),
  }),
  SupabaseUnconfiguredError: class extends Error {},
}));

vi.mock("@/lib/server-access", async () => {
  const actual = await vi.importActual<typeof import("@/lib/server-access")>("@/lib/server-access");
  return {
    ...actual,
    getServerIdentity: (...args: unknown[]) => mockGetServerIdentity(...args),
  };
});

function chainWithResult(result: { data?: any; error?: any }, onOp?: (op: string, payload?: any) => void) {
  const filters: Array<[string, any]> = [];
  const obj: any = {
    filters,
    select: vi.fn(() => obj),
    insert: vi.fn((p: any) => {
      onOp?.("insert", p);
      return obj;
    }),
    update: vi.fn((p: any) => {
      onOp?.("update", { payload: p, filters });
      return obj;
    }),
    delete: vi.fn(() => obj),
    eq: vi.fn((col: string, val: any) => {
      filters.push([col, val]);
      return obj;
    }),
    in: vi.fn(() => obj),
    order: vi.fn(() => obj),
    limit: vi.fn(() => obj),
    single: vi.fn().mockResolvedValue(result),
    maybeSingle: vi.fn().mockResolvedValue(result),
    then: (resolve: (v: any) => void) => resolve(result),
  };
  return obj;
}

import { handleInboundEmailWebhook } from "@/routes/api.webhooks.email-inbound";
import { verifyUnofficialWebhookAuth } from "@/services/whatsapp-provider-webhook.server";
import { updateExchangeStatus, listExchanges } from "@/services/exchanges.functions";
import * as rmaService from "@/services/rma.functions";
import { listAdminTickets } from "@/services/support-tickets.functions";

describe("Micro-Onda 4 — Webhooks Fail-Closed, Multi-Tenant RMA & Orphan RPC Wiring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.EMAIL_INBOUND_WEBHOOK_SECRET;
    delete process.env.RESEND_WEBHOOK_SECRET;
    delete process.env.WAESY_WORKER_TOKEN;
    delete process.env.CRON_SECRET;
    mockGetServerIdentity.mockResolvedValue({
      id: USER_B,
      role: "owner",
      store_id: STORE_B,
      memberships: [{ store_id: STORE_B, role: "owner" }],
      isPlatformAdmin: false,
      isMaster: false,
    });
    mockFrom.mockImplementation(() => chainWithResult({ data: [], error: null }));
    mockRpc.mockResolvedValue({ data: { ok: true }, error: null });
  });

  describe("1. External Webhooks Fail-Closed", () => {
    it("api.webhooks.email-inbound rejeita requisição sem secret nem worker token mesmo quando env secrets não estão definidas", async () => {
      const req = new Request("https://waesy.test/api/webhooks/email-inbound", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from: "attacker@evil.test",
          to: ["contato@loja.com"],
          subject: "Spoofed email",
          text: "Fake invoice",
          storeId: STORE_A,
        }),
      });

      const res = await handleInboundEmailWebhook(req);
      expect([401, 503]).toContain(res.status);
    });

    it("api.webhooks.email-inbound autoriza quando EMAIL_INBOUND_WEBHOOK_SECRET confere no header", async () => {
      process.env.EMAIL_INBOUND_WEBHOOK_SECRET = "email-sec-123";
      const req = new Request("https://waesy.test/api/webhooks/email-inbound", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-waesy-email-secret": "email-sec-123",
        },
        body: JSON.stringify({
          from: "cliente@exemplo.com",
          to: ["contato@loja.com"],
          subject: "Dúvida pedido",
          text: "Olá",
          storeId: STORE_A,
        }),
      });

      const res = await handleInboundEmailWebhook(req);
      expect(res.status).toBe(200);
    });

    it("verifyUnofficialWebhookAuth (Evolution) falha fechado quando secret e masterApiKey estão ausentes e allowUnsigned não é true", () => {
      const result = verifyUnofficialWebhookAuth({
        provider: "evolution_api",
        rawBody: JSON.stringify({ event: "messages.upsert" }),
        headers: new Headers(),
        secret: null,
        masterApiKey: null,
        allowUnsigned: false,
      });
      expect(result).toBe(false);
    });

    it("verifyUnofficialWebhookAuth permite apenas quando allowUnsigned === true ou segredo confere", () => {
      expect(
        verifyUnofficialWebhookAuth({
          provider: "evolution_api",
          rawBody: JSON.stringify({ event: "messages.upsert" }),
          headers: new Headers(),
          secret: null,
          masterApiKey: null,
          allowUnsigned: true,
        }),
      ).toBe(true);
    });
  });

  describe("2. Exchanges & RMA Multi-Tenant IDOR + Fail-Loud + inspectRmaItem", () => {
    it("bloqueia STORE_B de concluir troca/RMA pertencente à STORE_A via updateExchangeStatus", async () => {
      // Simula que o registro existe apenas para STORE_A, não STORE_B
      mockFrom.mockImplementation((table: string) => {
        const filtersSeen: Array<[string, any]> = [];
        const obj: any = {
          select: vi.fn(() => obj),
          update: vi.fn(() => obj),
          eq: vi.fn((col: string, val: any) => {
            filtersSeen.push([col, val]);
            return obj;
          }),
          maybeSingle: vi.fn(async () => {
            const hasStoreBFilter = filtersSeen.some(([c, v]) => c === "store_id" && v === STORE_B);
            if (table === "exchanges" && !hasStoreBFilter) {
              return {
                data: {
                  id: ID_1,
                  store_id: STORE_A,
                  original_order_id: ID_2,
                  reason: "Troca STORE_A",
                  total_value_cents: 5000,
                },
                error: null,
              };
            }
            return { data: null, error: null };
          }),
        };
        return obj;
      });

      await expect(
        updateExchangeStatus({
          data: {
            exchangeId: ID_1,
            status: "completed",
            resolutionType: "refund",
            refundCents: 5000,
          },
        }),
      ).rejects.toThrow(/não encontrada|negado|permiss/i);

      expect(mockRpc).not.toHaveBeenCalled();
    });

    it("listExchanges propaga erro quando consulta falha no Postgres em vez de mascarar como []", async () => {
      mockFrom.mockImplementation(() => chainWithResult({ data: null, error: { message: "db error" } }));
      await expect(listExchanges()).rejects.toThrow();
    });

    it("resolveAfterSalesWithCredit NÃO marca RMA como resolved se grant_customer_credit RPC falhar", async () => {
      const rmaUpdates: any[] = [];
      mockFrom.mockImplementation((table: string) => {
        if (table === "rma_requests") {
          return chainWithResult(
            {
              data: {
                id: ID_1,
                customer_id: USER_A,
                store_id: STORE_B,
                rma_items: [{ qty: 1, order_items: { unit_price_cents: 3500 } }],
              },
              error: null,
            },
            (op, p) => {
              if (op === "update") rmaUpdates.push(p);
            },
          );
        }
        return chainWithResult({ data: null, error: null });
      });
      mockRpc.mockResolvedValueOnce({ data: null, error: { message: "credit ledger failure" } });

      await expect(rmaService.resolveAfterSalesWithCredit({ data: { requestId: ID_1 } })).rejects.toThrow();
      expect(rmaUpdates.length).toBe(0);
    });

    it("inspectRmaItem está conectada à RPC inspect_rma_item com isolamento estrito por store_id", async () => {
      const inspectFn = (rmaService as any).inspectRmaItem;
      expect(typeof inspectFn).toBe("function");

      // Negativo: item pertence à STORE_A enquanto chamador pertence à STORE_B
      mockFrom.mockImplementation(() =>
        chainWithResult({
          data: { id: ID_1, qty: 2, qty_received: 0, rma_requests: { id: ID_2, store_id: STORE_A } },
          error: null,
        }),
      );
      await expect(
        inspectFn({
          data: {
            rmaItemId: ID_1,
            qty: 1,
            condition: "perfect",
            destination: "restock",
            notes: "Tentativa cross-tenant",
          },
        }),
      ).rejects.toThrow(/negado|encontrado|tenant/i);
      expect(mockRpc).not.toHaveBeenCalled();

      // Positivo: item pertence à STORE_B do staff autenticado
      mockFrom.mockImplementation(() =>
        chainWithResult({
          data: { id: ID_1, qty: 2, qty_received: 0, rma_requests: { id: ID_2, store_id: STORE_B } },
          error: null,
        }),
      );
      mockRpc.mockResolvedValueOnce({ data: null, error: null });
      const ok = await inspectFn({
        data: {
          rmaItemId: ID_1,
          qty: 1,
          condition: "perfect",
          destination: "restock",
          notes: "Conferido na doca",
        },
      });
      expect(ok.success).toBe(true);
      expect(mockRpc).toHaveBeenCalledWith(
        "inspect_rma_item",
        expect.objectContaining({
          p_rma_item_id: ID_1,
          p_inspector_id: USER_B,
          p_qty: 1,
          p_condition: "perfect",
          p_destination: "restock",
        }),
      );
    });
  });

  describe("3. Support Tickets Fail-Loud", () => {
    it("listAdminTickets falha explicitamente quando consulta no banco retorna erro", async () => {
      mockFrom.mockImplementation(() => chainWithResult({ data: null, error: { message: "relation error" } }));
      await expect(listAdminTickets()).rejects.toThrow();
    });
  });
});
