/**
 * notifications.functions.test.ts — Testes Unitários de Notificações do Workspace (F16)
 *
 * Valida a listagem, filtragem e marcação de leitura atômica de notificações reais.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock do createServerFn do @tanstack/react-start
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: (schema: any) => ({
      handler: (fn: any) => async (args: any) => {
        const validated = schema ? schema.parse(args?.data) : args?.data;
        return fn({ data: validated });
      },
    }),
    handler: (fn: any) => async (args: any) => fn(args || {}),
  }),
}));

const mockUserId = "usr-123-uuid";
const mockStoreA = "11111111-1111-4111-8111-111111111111";
const mockStoreB = "22222222-2222-4222-8222-222222222222";

vi.mock("@/lib/server-access", () => ({
  getServerIdentity: vi.fn(async () => ({
    id: mockUserId,
    customer_id: mockUserId,
    store_id: mockStoreA,
    role: "owner",
  })),
}));

const mockNotificationsData = [
  {
    id: "notif-1",
    user_id: mockUserId,
    store_id: mockStoreA,
    type: "order",
    title: "Novo Pedido Recebido",
    message: "Pedido 1029 no valor de R$ 250,00 foi confirmado.",
    link_url: "/workspace/pedidos/ord-1",
    is_read: false,
    created_at: "2026-10-02T15:00:00Z",
  },
  {
    id: "notif-2",
    user_id: mockUserId,
    store_id: mockStoreA,
    type: "interaction",
    title: "Nova Mensagem de Atendimento",
    message: "Cliente enviou dúvida sobre o produto.",
    link_url: "/workspace/atendimento",
    is_read: true,
    created_at: "2026-10-02T14:00:00Z",
  },
  {
    id: "notif-other-store",
    user_id: mockUserId,
    store_id: mockStoreB,
    type: "new_lead",
    title: "Nova Cotação Turismo",
    message: "Maragogi 2 adultos",
    link_url: "/workspace/turismo/cotacoes",
    is_read: false,
    created_at: "2026-10-02T16:00:00Z",
  },
  {
    id: "notif-null-store",
    user_id: mockUserId,
    store_id: null,
    type: "system",
    title: "Alerta legado sem loja",
    message: "Sem store_id",
    link_url: "/conta",
    is_read: false,
    created_at: "2026-10-02T13:00:00Z",
  },
];

function createFluentBuilder(dataToReturn: any) {
  const filters: Array<(row: any) => boolean> = [];
  const run = () => dataToReturn.filter((r: any) => filters.every((f) => f(r)));
  const builder: any = {
    select: vi.fn(() => builder),
    eq: vi.fn((col: string, val: any) => {
      filters.push((r: any) => r[col] === val);
      return builder;
    }),
    in: vi.fn((col: string, vals: any[]) => {
      filters.push((r: any) => vals.includes(r[col]));
      return builder;
    }),
    order: vi.fn(() => builder),
    limit: vi.fn(() => builder),
    update: vi.fn(() => builder),
    then: (resolve: any) => resolve({ data: run(), error: null }),
  };
  return builder;
}

const mockFrom = vi.fn((table: string) => {
  if (table === "notifications") return createFluentBuilder(mockNotificationsData);
  return createFluentBuilder([]);
});

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    from: mockFrom,
  }),
  getBrowserClient: () => ({
    channel: vi.fn(() => ({
      on: vi.fn(() => ({
        subscribe: vi.fn(),
      })),
    })),
    removeChannel: vi.fn(),
  }),
}));

import {
  listNotificationsFn,
  markNotificationReadFn,
  markAllNotificationsAsRead,
} from "./notifications.functions";

describe("F16: notifications.functions — Notificações em Tempo Real", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("1. listNotificationsFn em escopo workspace isola estritamente por store_id (zero vazamento entre lojas)", async () => {
    const res = await listNotificationsFn({
      data: { limit: 10, scope: "workspace", storeId: mockStoreA },
    });

    expect(res).toHaveLength(2);
    expect(res.every((n: any) => n.storeId === mockStoreA)).toBe(true);
    expect(res.find((n: any) => n.id === "notif-other-store")).toBeUndefined();
    expect(res.find((n: any) => n.id === "notif-null-store")).toBeUndefined();
  });

  it("1b. listNotificationsFn para loja B retorna somente alertas da loja B", async () => {
    const res = await listNotificationsFn({
      data: { limit: 10, scope: "workspace", storeId: mockStoreB },
    });
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe("notif-other-store");
  });

  it("2. markNotificationReadFn deve atualizar status da notificação para lida", async () => {
    const res = await markNotificationReadFn({
      data: { notificationId: "notif-1" },
    });

    expect(res).toBeDefined();
    expect(res.success).toBe(true);
  });

  it("3. markAllNotificationsAsRead deve marcar todas notificações pendentes como lidas", async () => {
    const res = await markAllNotificationsAsRead();

    expect(res).toBeDefined();
    expect(res.success).toBe(true);
  });
});
